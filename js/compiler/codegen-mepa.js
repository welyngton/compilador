// =====================================================================
//  GERAÇÃO DE CÓDIGO MEPA (Máquina de Execução para Pascal)
// ---------------------------------------------------------------------
//  Era o código-alvo do trabalho original (rarot05-wepra05, 2011). A MEPA
//  é uma máquina de pilha: as expressões são avaliadas em notação pós-
//  fixa e as variáveis são endereçadas por (nível léxico, deslocamento).
//  Gerado direto da AST decorada, como fazia o tradutor em Bison.
//
//    CRCT k   empilha a constante k        CRVL m,n  empilha variável
//    ARMZ m,n desempilha para variável     CRVI/ARMI acesso indireto (var)
//    CREN m,n empilha o endereço           SOMA SUBT MULT DIVI INVR
//    CMME CMMA CMIG CMDG CMEG CMAG          CONJ DISJ NEGA
//    DSVS r   desvio                       DSVF r    desvio se falso
//    CHPR r,k chama procedimento           ENPR k / RTPR k,n entrada/retorno
//    AMEM n / DMEM n  aloca/libera         LEIT  IMPR  INPP  PARA  NADA
// =====================================================================

const OPS = { '+': 'SOMA', '-': 'SUBT', '*': 'MULT', '/': 'DIVI', '<': 'CMME', '>': 'CMMA', '==': 'CMIG', '!=': 'CMDG', '<=': 'CMEG', '>=': 'CMAG', '&&': 'CONJ', '||': 'DISJ' };

export function genMEPA(sem, lang) {
  const out = [];
  let line = 0;
  let nl = 0;
  const newL = () => `R${nl++}`;
  const I = (op, args = '', cmt = '') => out.push({ text: `     ${(op + (args !== '' ? ' ' + args : '')).padEnd(18)}${cmt ? '{ ' + cmt + ' }' : ''}`, line });
  const LB = (l, op = 'NADA', args = '') => out.push({ text: `${(l + ':').padEnd(5)}${op}${args !== '' ? ' ' + args : ''}`, line, cls: 'lbl' });
  const C = (text) => out.push({ text: `{ ${text} }`, line, cls: 'cmt' });

  const synthMain = !sem.mainFn.userMain;
  const mainFn = sem.mainFn;
  // endereços (nível, deslocamento)
  const addr = new Map();
  let gOff = 0;
  for (const g of sem.globals) addr.set(g.uid, [0, gOff++]);
  if (synthMain) for (const l of mainFn.locals) addr.set(l.uid, [0, gOff++]);
  const fnLabel = new Map();
  const userLabels = new Map();
  for (const f of sem.funcs) {
    if (f === mainFn && synthMain) continue;
    fnLabel.set(f, newL());
    const n = f.params.length;
    f.params.forEach((p, i) => addr.set(p.uid, [f.level, -(n + 2) + i]));
    let off = 0;
    for (const l of f.locals) if (l.kind !== 'retval') addr.set(l.uid, [f.level, off++]);
    if (f.retSym) addr.set(f.retSym.uid, [f.level, -(n + 3)]);
    f.mepaLocals = off;
  }
  const lvl = (f) => (f === mainFn && synthMain ? 0 : f.level);

  C(`MEPA gerado a partir de ${lang.name} — como no trabalho original (Pascal → MEPA)`);
  I('INPP', '', 'inicia o programa');
  if (gOff) I('AMEM', gOff, `variáveis globais: ${[...sem.globals, ...(synthMain ? mainFn.locals : [])].map((s) => s.name).join(', ')}`);
  const skip = newL();
  const subs = sem.funcs.filter((f) => !(f === mainFn && synthMain) && !f.userMain);
  const topLevel = subs.filter((f) => f.level === 1);
  if (subs.length) I('DSVS', skip, 'pula o código das sub-rotinas');
  for (const f of topLevel) genSub(f);
  if (sem.mainFn.userMain) genSub(sem.mainFn);
  if (subs.length || sem.mainFn.userMain) LB(skip);
  else nl--; // rótulo não usado
  // programa principal
  const ctx0 = { fn: mainFn, level: 0, loops: [], end: null };
  for (const g of sem.ast.globals) if (g.init) stmt(g, ctx0);
  if (synthMain) stmts(sem.ast.body, ctx0);
  else {
    line = mainFn.node.line;
    if (mainFn.retType) I('AMEM', 1, 'espaço para o valor de retorno de main');
    I('CHPR', `${fnLabel.get(mainFn)},0`, 'chama main');
    if (mainFn.retType) I('DMEM', 1);
  }
  line = 0;
  if (gOff) I('DMEM', gOff);
  I('PARA', '', 'fim do programa');
  return out;

  function genSub(f) {
    const k = f.level;
    line = f.node.line;
    C(`${f.retType ? 'função' : 'procedimento'} ${f.name} — nível léxico ${k}`);
    LB(fnLabel.get(f), 'ENPR', k);
    if (f.mepaLocals) I('AMEM', f.mepaLocals, 'variáveis locais');
    const nested = sem.funcs.filter((g) => g.parent === f);
    let skipN = null;
    if (nested.length) { skipN = newL(); I('DSVS', skipN, 'pula sub-rotinas internas'); for (const g of nested) genSub(g); LB(skipN); }
    const end = newL();
    stmts(f.node.body, { fn: f, level: k, loops: [], end });
    line = 0;
    LB(end);
    if (f.mepaLocals) I('DMEM', f.mepaLocals);
    I('RTPR', `${k},${f.params.length}`, `retorna de ${f.name}`);
  }

  function where(sym) { return addr.get(sym.uid) || [0, 0]; }

  function loadVar(sym) {
    const [m, n] = where(sym);
    if (sym.byRef) I('CRVI', `${m},${n}`, `${sym.name} (por referência)`);
    else I('CRVL', `${m},${n}`, sym.name);
  }
  function storeVar(sym) {
    const [m, n] = where(sym);
    if (sym.byRef) I('ARMI', `${m},${n}`, `${sym.name} (por referência)`);
    else I('ARMZ', `${m},${n}`, sym.name);
  }


  function expr(e, ctx) {
    switch (e.type) {
      case 'Num': I('CRCT', e.value); return;
      case 'Bool': I('CRCT', e.value ? 1 : 0, e.value ? 'true' : 'false'); return;
      case 'Var': loadVar(e.sym); return;
      case 'ReadInt': I('LEIT'); return;
      case 'Un': expr(e.expr, ctx); I(e.op === '-' ? 'INVR' : 'NEGA'); return;
      case 'Bin':
        if (e.op === '%') {
          // MEPA não tem resto: a - (a div b) * b
          expr(e.left, ctx); expr(e.left, ctx); expr(e.right, ctx); I('DIVI'); expr(e.right, ctx); I('MULT'); I('SUBT', '', 'resto = a - (a div b)*b');
          return;
        }
        expr(e.left, ctx); expr(e.right, ctx); I(OPS[e.op]);
        return;
      case 'Call': call(e, ctx); return;
    }
  }

  function call(e, ctx) {
    const f = e.fn;
    if (f.retType) I('AMEM', 1, `espaço para o resultado de ${f.name}`);
    e.args.forEach((a, i) => {
      if (a.type === 'Ref') {
        const [m, n] = where(a.sym);
        if (a.sym.byRef) I('CRVL', `${m},${n}`, `repassa o endereço de ${a.sym.name}`);
        else I('CREN', `${m},${n}`, `endereço de ${a.sym.name}`);
      } else expr(a, ctx);
      void i;
    });
    I('CHPR', `${fnLabel.get(f)},${ctx.level}`, `chama ${f.name}`);
  }

  function stmts(list, ctx) { for (const s of list || []) stmt(s, ctx); }
  function asList(b) { return Array.isArray(b) ? b : [b]; }

  function stmt(s, ctx) {
    line = s.line || line;
    switch (s.type) {
      case 'VarDecl':
        if (s.init) { expr(s.init, ctx); storeVar(s.sym); }
        else if (lang.id !== 'pascal' && lang.id !== 'c') { I('CRCT', 0); storeVar(s.sym); }
        return;
      case 'Assign': expr(s.expr, ctx); storeVar(s.sym); return;
      case 'If': {
        const lElse = newL();
        expr(s.cond, ctx); I('DSVF', lElse);
        stmts(asList(s.then), ctx);
        if (s.else) { const lEnd = newL(); I('DSVS', lEnd); LB(lElse); stmts(asList(s.else), ctx); LB(lEnd); } else LB(lElse);
        return;
      }
      case 'While': {
        const a = newL(), b = newL();
        LB(a); expr(s.cond, ctx); I('DSVF', b);
        ctx.loops.push({ brk: b, cont: a }); stmts(asList(s.body), ctx); ctx.loops.pop();
        I('DSVS', a); LB(b);
        return;
      }
      case 'DoWhile': {
        const a = newL(), c = newL(), b = newL();
        LB(a);
        ctx.loops.push({ brk: b, cont: c }); stmts(asList(s.body), ctx); ctx.loops.pop();
        LB(c); expr(s.cond, ctx); I('NEGA'); I('DSVF', a); LB(b);
        return;
      }
      case 'For': {
        stmts(s.init, ctx);
        const a = newL(), st = newL(), b = newL();
        LB(a);
        if (s.cond) { expr(s.cond, ctx); I('DSVF', b); }
        ctx.loops.push({ brk: b, cont: st }); stmts(asList(s.body), ctx); ctx.loops.pop();
        LB(st); stmts(s.step, ctx); I('DSVS', a); LB(b);
        return;
      }
      case 'Block': stmts(s.body, ctx); return;
      case 'Return': {
        const f = ctx.fn;
        if (s.expr && f.retType) {
          expr(s.expr, ctx);
          I('ARMZ', `${f.level},${-(f.params.length + 3)}`, `resultado de ${f.name}`);
        }
        if (ctx.end) I('DSVS', ctx.end, 'return');
        return;
      }
      case 'Print':
        for (const it of s.items) {
          if (it.expr) { expr(it.expr, ctx); I('IMPR'); }
          else if (it.str.trim()) C(`texto ${JSON.stringify(it.str)} — a MEPA só imprime inteiros`);
        }
        return;
      case 'ExprStmt':
        expr(s.expr, ctx);
        if (s.expr.type === 'Call' && s.expr.fn?.retType) I('DMEM', 1, 'descarta o resultado');
        if (s.expr.type === 'ReadInt') I('DMEM', 1);
        return;
      case 'Break': I('DSVS', ctx.loops[ctx.loops.length - 1].brk, 'break'); return;
      case 'Continue': I('DSVS', ctx.loops[ctx.loops.length - 1].cont, 'continue'); return;
      case 'Goto': I('DSVS', userLabel(ctx.fn, s.label), `goto ${s.label}`); return;
      case 'LabelStmt': LB(userLabel(ctx.fn, s.label), 'ENRT', `${ctx.level},${ctx.level === 0 ? gOff : ctx.fn.mepaLocals}`); return;
      default: return;
    }
  }

  function userLabel(fn, l) {
    const k = fn.uid + ':' + l;
    if (!userLabels.has(k)) userLabels.set(k, newL());
    return userLabels.get(k);
  }
}
