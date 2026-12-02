// =====================================================================
//  ANÁLISE SEMÂNTICA
// ---------------------------------------------------------------------
//  - monta a TABELA DE SÍMBOLOS (variáveis, parâmetros, funções),
//    com o NÍVEL LÉXICO de cada um, como no MEPA do trabalho original;
//  - liga cada uso de identificador à sua declaração (resolução de nomes);
//  - verifica tipos (int/bool), número de argumentos, retorno,
//    break fora de laço, rótulos de goto etc.
//  O resultado é a AST "decorada": nós ganham .sym (símbolo) e .ty (tipo).
// =====================================================================
import { CompileError } from './lexer.js';

const ARITH = ['+', '-', '*', '/', '%'];
const REL = ['<', '<=', '>', '>='];
const EQ = ['==', '!='];
const LOGIC = ['&&', '||'];

class Scope {
  constructor(parent, fn, kind) { this.parent = parent; this.fn = fn; this.kind = kind; this.map = new Map(); }
}

export function analyze(ast, lang) {
  const errors = [], warnings = [];
  const symbols = [];
  const funcs = [];
  let uid = 0;
  const key = (n) => (lang.caseInsensitive ? n.toLowerCase() : n);
  const err = (msg, node) => errors.push(new CompileError('semântico', msg, node?.line || 0, node?.col || 0));
  const warn = (msg, node) => warnings.push({ msg, line: node?.line || 0 });
  const strict = !!lang.strictTypes;
  let floorWarned = false;

  const global = new Scope(null, null, 'global');

  function newSym(props) {
    const s = { uid: ++uid, ...props };
    symbols.push(s);
    return s;
  }

  function declare(scope, name, props, node) {
    const k = key(name);
    if (scope.map.has(k)) {
      const prev = scope.map.get(k);
      err(`'${name}' já foi declarado${prev.line ? ` na linha ${prev.line}` : ''}`, node);
      return prev;
    }
    const s = newSym({ name, line: node?.line || 0, ...props });
    scope.map.set(k, s);
    return s;
  }

  function lookup(scope, name) {
    const k = key(name);
    for (let s = scope; s; s = s.parent) if (s.map.has(k)) return s.map.get(k);
    return null;
  }

  function makeFunc(node, parent, level) {
    const label = parent && !parent.isMain ? `${parent.label}_${node.name}` : `fn_${node.name}`;
    const fi = {
      uid: ++uid, name: node.name, label, level, parent, node, params: [], locals: [], retType: null,
      labels: new Set((node.labels || []).map(String)), isMain: false,
    };
    funcs.push(fi);
    return fi;
  }

  const looksBool = (e) => e && (e.type === 'Bool' || (e.type === 'Bin' && [...REL, ...EQ, ...LOGIC].includes(e.op)) || (e.type === 'Un' && e.op === '!'));

  function guessRet(body) {
    let ty = null;
    const walk = (list) => {
      for (const s of list || []) {
        if (!s) continue;
        if (s.type === 'Return' && s.expr) ty = ty ?? (looksBool(s.expr) ? 'bool' : 'int');
        if (s.then) walk(s.then);
        if (s.else) walk(s.else);
        if (s.body && Array.isArray(s.body)) walk(s.body);
        else if (s.body) walk([s.body]);
      }
    };
    walk(body);
    return ty;
  }

  /** Declara a assinatura de uma função num escopo. */
  function declareFunc(scope, node, parentFn, level) {
    const fi = makeFunc(node, parentFn, level);
    const sym = declare(scope, node.name, { kind: 'func', type: 'func', fn: fi, level: level - 1 }, node);
    fi.sym = sym;
    node.fn = fi;
    if (node.retType === 'auto') fi.retType = guessRet(node.body);
    else fi.retType = node.retType === 'void' ? null : node.retType;
    fi.paramDecl = node.params;
    return fi;
  }

  // ---------------------------------------------------------------
  //  Expressões
  // ---------------------------------------------------------------
  function coerceOk(want, got) {
    if (!want || !got || want === got) return true;
    if (!strict) return true;
    return false;
  }

  function expr(e, sc) {
    switch (e.type) {
      case 'Num': e.ty = 'int'; return 'int';
      case 'Bool': e.ty = 'bool'; return 'bool';
      case 'Str': err('Strings só podem aparecer diretamente em comandos de escrita', e); e.ty = 'int'; return 'int';
      case 'ReadInt': e.ty = 'int'; sc.fn.hasRead = true; return 'int';
      case 'AddrOf': err(`'&${e.name}' só pode ser usado como argumento por referência`, e); e.ty = 'int'; return 'int';
      case 'Var': {
        const s = lookup(sc, e.name);
        if (!s) { err(`Identificador '${e.name}' não declarado`, e); e.ty = 'int'; return 'int'; }
        if (s.kind === 'func') {
          if (lang.implicitCalls) {               // Pascal: função sem parâmetros chamada pelo nome
            Object.assign(e, { type: 'Call', args: [] });
            return expr(e, sc);
          }
          err(`'${e.name}' é uma função; use ${e.name}(...)`, e); e.ty = 'int'; return 'int';
        }
        e.sym = s;
        if (s.type == null) s.type = 'int';
        e.ty = s.type;
        return s.type;
      }
      case 'Un': {
        const t = expr(e.expr, sc);
        if (e.op === '-') { if (!coerceOk('int', t)) err(`Operador '${e.src}' exige inteiro`, e); e.ty = 'int'; }
        else { if (!coerceOk('bool', t)) err(`Operador '${e.src}' exige booleano`, e); e.ty = 'bool'; }
        return e.ty;
      }
      case 'Bin': {
        const a = expr(e.left, sc), b = expr(e.right, sc);
        if (ARITH.includes(e.op)) {
          if (!coerceOk('int', a) || !coerceOk('int', b)) err(`Operador '${e.src}' exige operandos inteiros (recebeu ${a} e ${b})`, e);
          if (e.op === '/' && e.right.type === 'Num' && e.right.value === 0) err('Divisão por zero constante', e);
          if (lang.floorDiv && (e.src === '//' || e.op === '%') && !floorWarned) {
            floorWarned = true;
            warn(`Em Python, '//' e '%' arredondam para baixo com negativos; o simulador trunca em direção a zero, como C e as CPUs`, e);
          }
          if (e.op === '/' && e.src === '/' && (lang.intDivWarning || lang.id === 'python')) {
            warn(`'/' em ${lang.name} produz número real; o simulador só tem inteiros e usa divisão inteira`, e);
          }
          e.ty = 'int';
        } else if (REL.includes(e.op)) {
          if (!coerceOk('int', a) || !coerceOk('int', b)) err(`Comparação '${e.src}' exige inteiros`, e);
          e.ty = 'bool';
        } else if (EQ.includes(e.op)) {
          if (strict && a !== b) err(`Comparação entre tipos diferentes (${a} e ${b})`, e);
          e.ty = 'bool';
        } else {
          if (!coerceOk('bool', a) || !coerceOk('bool', b)) err(`Operador '${e.src}' exige booleanos`, e);
          e.ty = 'bool';
        }
        if (!strict && lang.id === 'c') e.ty = 'int';
        return e.ty;
      }
      case 'Call': {
        const s = lookup(sc, e.name);
        if (!s) { err(`Função '${e.name}' não declarada`, e); e.ty = 'int'; e.args.forEach((a) => a.type !== 'AddrOf' && expr(a, sc)); return 'int'; }
        if (s.kind !== 'func') { err(`'${e.name}' não é uma função`, e); e.ty = 'int'; return 'int'; }
        const fi = s.fn;
        e.fn = fi;
        if (e.args.length !== fi.paramDecl.length) {
          err(`'${e.name}' espera ${fi.paramDecl.length} argumento(s), recebeu ${e.args.length}`, e);
        }
        e.args.forEach((a, i) => {
          const p = fi.paramDecl[i];
          if (p && p.byRef) {
            const name = a.type === 'AddrOf' ? a.name : a.type === 'Var' ? a.name : null;
            if (!name) { err(`O argumento ${i + 1} de '${e.name}' é por referência e precisa ser uma variável`, a); return; }
            const vs = lookup(sc, name);
            if (!vs || vs.kind === 'func') { err(`Variável '${name}' não declarada`, a); return; }
            if (lang.id === 'c' && a.type !== 'AddrOf' && !vs.byRef) err(`Em C passe o endereço: &${name}`, a);
            a.type = 'Ref'; a.sym = vs; a.ty = vs.type;
            if (strict && p.varType && vs.type !== p.varType) err(`Argumento ${i + 1} de '${e.name}': esperado ${p.varType}, recebeu ${vs.type}`, a);
            return;
          }
          const t = expr(a, sc);
          if (p && p.varType && !coerceOk(p.varType, t)) err(`Argumento ${i + 1} de '${e.name}': esperado ${p.varType}, recebeu ${t}`, a);
        });
        e.ty = fi.retType || 'void';
        return e.ty;
      }
    }
    err(`Expressão desconhecida (${e.type})`, e);
    return 'int';
  }

  function valueExpr(e, sc, what = 'expressão') {
    const t = expr(e, sc);
    if (t === 'void') err(`A ${what} usa uma sub-rotina sem valor de retorno ('${e.name}')`, e);
    return t;
  }

  function cond(e, sc) {
    const t = valueExpr(e, sc, 'condição');
    if (strict && t !== 'bool') err(`A condição deve ser booleana (recebeu ${t})`, e);
  }

  // ---------------------------------------------------------------
  //  Comandos
  // ---------------------------------------------------------------
  function declVar(sc, node, type) {
    const fn = sc.fn;
    const isGlobal = sc.kind === 'global' || (sc.kind === 'mainblock' && !lang.blockScope);
    const s = declare(sc, node.name, {
      kind: isGlobal ? 'global' : 'local', type, level: isGlobal ? 0 : fn.level, byRef: false, isConst: !!node.isConst,
      owner: isGlobal ? 'global' : fn.name,
    }, node);
    if (!isGlobal && !fn.locals.includes(s)) fn.locals.push(s);
    return s;
  }

  function stmts(list, sc, ctx) { for (const s of list || []) stmt(s, sc, ctx); }

  function blockScope(sc) {
    const kind = sc.kind === 'global' || sc.kind === 'mainblock' ? 'mainblock' : 'block';
    const ns = new Scope(sc, sc.fn, kind);
    return ns;
  }

  function stmt(s, sc, ctx) {
    switch (s.type) {
      case 'VarDecl': {
        let t = s.varType || null;
        if (s.init) {
          const it = valueExpr(s.init, sc);
          if (t && !coerceOk(t, it)) err(`Não é possível atribuir ${it} a '${s.name}' do tipo ${t}`, s);
          t = t || it;
        }
        if (t === 'void') { err(`Variável '${s.name}' não pode ser void`, s); t = 'int'; }
        // em escopo de bloco do programa principal (C/JS) a variável vira local do main
        const target = sc.kind === 'mainblock' && lang.blockScope ? sc : sc;
        s.sym = declVar(target, s, t);
        return;
      }
      case 'Assign': {
        let sym = lookup(sc, s.name);
        if (sym && sym.kind === 'func') {
          // Pascal: "f := expr" dentro de f define o valor de retorno
          if (sc.fn && sc.fn.sym === sym && sc.fn.retSym) sym = sc.fn.retSym;
          else { err(`Não é possível atribuir à função '${s.name}'`, s); return; }
        }
        if (!sym) {
          if (lang.implicitDecl && sc.kind === 'global') {
            const t = valueExpr(s.expr, sc);
            s.sym = declVar(sc, { name: s.name, line: s.line }, t);
            return;
          }
          err(`Variável '${s.name}' não declarada${lang.id === 'js' ? ' (use let)' : ''}`, s);
          valueExpr(s.expr, sc);
          return;
        }
        if (sym.isConst) err(`'${s.name}' é constante e não pode ser alterada`, s);
        const t = valueExpr(s.expr, sc);
        if (sym.type == null) sym.type = t;
        else if (!coerceOk(sym.type, t)) err(`Não é possível atribuir ${t} a '${s.name}' do tipo ${sym.type}`, s);
        else if (lang.dynamic && sym.type !== t && t !== 'void') warn(`'${s.name}' muda de ${sym.type} para ${t}; o simulador mantém ${sym.type}`, s);
        s.sym = sym;
        return;
      }
      case 'If':
        cond(s.cond, sc);
        stmts(s.then, lang.blockScope ? blockScope(sc) : sc, ctx);
        if (s.else) stmts(s.else, lang.blockScope ? blockScope(sc) : sc, ctx);
        return;
      case 'While': case 'DoWhile':
        if (s.type === 'While') cond(s.cond, sc);
        stmts(Array.isArray(s.body) ? s.body : [s.body], lang.blockScope ? blockScope(sc) : sc, { ...ctx, loop: true });
        if (s.type === 'DoWhile') cond(s.cond, sc);
        return;
      case 'For': {
        const fs = lang.blockScope ? blockScope(sc) : sc;
        stmts(s.init, fs, ctx);
        if (s.cond) cond(s.cond, fs);
        stmts(Array.isArray(s.body) ? s.body : [s.body], lang.blockScope ? blockScope(fs) : fs, { ...ctx, loop: true });
        stmts(s.step, fs, ctx);
        return;
      }
      case 'Block': stmts(s.body, lang.blockScope ? blockScope(sc) : sc, ctx); return;
      case 'Return': {
        const fn = sc.fn;
        if (fn.isMain && !fn.userMain) { err('return fora de função', s); return; }
        if (s.expr) {
          const t = valueExpr(s.expr, sc);
          if (!fn.retType) {
            if (!fn.isMain) err(`'${fn.name}' não retorna valor (é void/procedimento)`, s);
          } else if (!coerceOk(fn.retType, t)) err(`'${fn.name}' deve retornar ${fn.retType}, recebeu ${t}`, s);
        } else if (fn.retType && !lang.dynamic) err(`'${fn.name}' deve retornar um valor do tipo ${fn.retType}`, s);
        return;
      }
      case 'Print':
        for (const it of s.items) {
          if (it.expr) {
            const t = valueExpr(it.expr, sc);
            it.ty = t;
          }
        }
        return;
      case 'ExprStmt':
        if (s.expr.type === 'Var' && lang.implicitCalls) Object.assign(s.expr, { type: 'Call', args: [] });
        expr(s.expr, sc);
        if (s.expr.type === 'Call' && s.expr.fn && s.expr.fn.retType && !lang.dynamic && lang.id !== 'c' && lang.id !== 'java') {
          warn(`O valor retornado por '${s.expr.name}' é descartado`, s);
        }
        return;
      case 'Break': case 'Continue':
        if (!ctx.loop) err(`'${s.type === 'Break' ? 'break' : 'continue'}' fora de um laço`, s);
        return;
      case 'Goto':
        if (!sc.fn.labels.has(s.label)) {
          const outer = (() => { for (let f = sc.fn.parent; f; f = f.parent) if (f.labels.has(s.label)) return f; return null; })();
          if (outer) err(`goto ${s.label} sai da sub-rotina '${sc.fn.name}' (goto não-local não é suportado no simulador)`, s);
          else err(`Rótulo ${s.label} não declarado (use label ${s.label};)`, s);
        }
        return;
      case 'LabelStmt':
        if (!sc.fn.labels.has(s.label)) err(`Rótulo ${s.label} não declarado na seção label`, s);
        if (sc.fn.definedLabels?.has(s.label)) err(`Rótulo ${s.label} definido duas vezes`, s);
        (sc.fn.definedLabels ||= new Set()).add(s.label);
        return;
      case 'NestedFunc': return; // já tratado na pré-varredura
      case 'Global': case 'Nonlocal': return; // tratado na pré-varredura
    }
    err(`Comando desconhecido (${s.type})`, s);
  }

  // ---------------------------------------------------------------
  //  Funções
  // ---------------------------------------------------------------
  /** Python: nomes atribuídos dentro da função são locais (salvo global/nonlocal). */
  function pyLocals(body) {
    const assigned = new Map(), globals = new Set(), nonlocals = new Set();
    const walk = (list) => {
      for (const s of list || []) {
        if (!s) continue;
        if (s.type === 'Assign' && !assigned.has(s.name)) assigned.set(s.name, s);
        if (s.type === 'For') walk(s.init);
        if (s.type === 'Global') s.names.forEach((n) => globals.add(n));
        if (s.type === 'Nonlocal') s.names.forEach((n) => nonlocals.add(n));
        if (s.then) walk(s.then);
        if (s.else) walk(s.else);
        if (Array.isArray(s.body)) walk(s.body);
      }
    };
    walk(body);
    return { assigned, globals, nonlocals };
  }

  function hoistNested(list, sc, fn) {
    const out = [];
    for (const s of list || []) if (s.type === 'NestedFunc') out.push(declareFunc(sc, s.func, fn, fn.level + 1));
    return out;
  }

  function analyzeFunc(fi, outer) {
    const node = fi.node;
    const sc = new Scope(outer, fi, 'func');
    // parâmetros
    for (const p of node.params) {
      const s = declare(sc, p.name, { kind: 'param', type: p.varType || null, level: fi.level, byRef: !!p.byRef, owner: fi.name }, p);
      if (lang.dynamic && s.type == null) s.type = 'int';
      fi.params.push(s);
    }
    // Pascal: variável implícita com o nome da função guarda o resultado
    if (node.pascalFunc) {
      fi.retSym = newSym({ name: fi.name, kind: 'retval', type: fi.retType, level: fi.level, owner: fi.name, line: node.line });
      fi.locals.push(fi.retSym);
    }
    if (lang.implicitDecl) {
      const { assigned, globals, nonlocals } = pyLocals(node.body);
      for (const g of globals) {
        if (!lookup(global, g)) declVar(global, { name: g, line: node.line }, 'int');
        sc.map.set(key(g), lookup(global, g));
      }
      for (const n of nonlocals) {
        const s = lookup(outer, n);
        if (!s || s.kind === 'global') err(`nonlocal '${n}': variável não encontrada em função externa`, node);
      }
      for (const [n, s] of assigned) {
        if (globals.has(n) || nonlocals.has(n) || sc.map.has(key(n))) continue;
        declVar(sc, { name: n, line: s.line }, null);
      }
    }
    // declarações locais (Pascal: seção var) antes das sub-rotinas aninhadas
    const body = node.body || [];
    let i = 0;
    for (; i < body.length && body[i].type === 'VarDecl' && lang.id === 'pascal'; i++) stmt(body[i], sc, {});
    const nested = (node.funcs || []).map((f) => declareFunc(sc, f, fi, fi.level + 1));
    nested.push(...hoistNested(body, sc, fi));
    stmts(body.slice(i), sc, {});
    for (const n of nested) analyzeFunc(n, sc);
    fi.scope = sc;
  }

  // ---------------------------------------------------------------
  //  Programa
  // ---------------------------------------------------------------
  const mainFn = {
    uid: ++uid, name: ast.entry ? 'main' : '(principal)', label: 'main', level: 1, parent: null, params: [], locals: [],
    retType: null, labels: new Set((ast.labels || []).map(String)), isMain: true, node: { body: ast.body },
  };
  global.fn = mainFn;
  const topFuncs = ast.funcs.map((f) => declareFunc(global, f, null, 1));

  for (const g of ast.globals) stmt(g, global, {});

  let entryFn = null;
  if (ast.entry) {
    entryFn = topFuncs.find((f) => key(f.name) === key(ast.entry));
    if (!entryFn) err(`Função de entrada '${ast.entry}' não encontrada`, ast);
    else {
      entryFn.isMain = true; entryFn.userMain = true; entryFn.label = 'main';
      if (entryFn.params.length) err('main não deve ter parâmetros neste simulador', entryFn.node);
    }
  } else {
    const nested = hoistNested(ast.body, global, mainFn);
    stmts(ast.body, global, {});
    topFuncs.push(...nested);
  }
  for (const f of topFuncs) analyzeFunc(f, global);
  if (!ast.entry) funcs.unshift(mainFn);

  // nomes de rótulo únicos para o assembly
  const seen = new Map();
  for (const f of funcs) {
    let l = f.label.replace(/[^A-Za-z0-9_]/g, '_');
    if (seen.has(l) && f !== seen.get(l)) l = `${l}_${f.uid}`;
    seen.set(l, f); f.label = l;
  }

  for (const f of funcs) {
    if (f.params.length > 6) warn(`'${f.name}' tem mais de 6 parâmetros: no x64 os excedentes iriam para a pilha (não simulado)`, f.node);
  }
  for (const s of symbols) if (s.type == null && s.kind !== 'func') s.type = 'int';

  return {
    ast, errors, warnings, symbols, funcs, mainFn: entryFn || mainFn,
    globals: symbols.filter((s) => s.kind === 'global'),
  };
}
