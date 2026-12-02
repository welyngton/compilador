// =====================================================================
//  GERAÇÃO DE CÓDIGO INTERMEDIÁRIO — Código de Três Endereços (TAC)
// ---------------------------------------------------------------------
//  Cada instrução tem no máximo um operador e três "endereços"
//  (destino, operando1, operando2). Expressões complexas são quebradas
//  em temporários t1, t2, ...; comandos de controle viram rótulos e
//  desvios (goto / ifFalse). Esse código é independente de máquina: os
//  geradores de MIPS, x86 e x64 partem todos dele.
// =====================================================================

export const C = (v) => ({ k: 'c', v: v | 0 });

export function genIR(sem, lang) {
  let labelCount = 0;
  const strings = [];
  const strMap = new Map();
  const newLabel = () => `L${++labelCount}`;
  const strLabel = (s) => {
    if (!strMap.has(s)) { const l = `str${strings.length}`; strings.push({ label: l, value: s }); strMap.set(s, l); }
    return strMap.get(s);
  };

  const out = [];
  for (const fi of sem.funcs) out.push(genFunc(fi));

  function genFunc(fi) {
    const code = [];
    let temps = 0;
    let line = fi.node?.line || 0;
    const emit = (...ins) => { const i = ins; i.line = line; code.push(i); return i; };
    const temp = () => { const t = { k: 't', n: ++temps }; return t; };
    const loops = [];

    function expr(e) {
      line = e.line || line;
      switch (e.type) {
        case 'Num': return C(e.value);
        case 'Bool': return C(e.value ? 1 : 0);
        case 'Var': return { k: 'v', sym: e.sym };
        case 'ReadInt': { const t = temp(); emit('read', t); return t; }
        case 'Un': {
          const a = expr(e.expr);
          const t = temp(); line = e.line; emit('un', t, e.op, a); return t;
        }
        case 'Bin': {
          if ((e.op === '&&' || e.op === '||') && lang.shortCircuit) {
            // avaliação em curto-circuito
            const t = temp(); const end = newLabel();
            const isAnd = e.op === '&&';
            const a = expr(e.left);
            line = e.line;
            emit('mov', t, C(isAnd ? 0 : 1));
            emit(isAnd ? 'iff' : 'ift', a, end);
            const b = expr(e.right);
            line = e.line;
            emit(isAnd ? 'iff' : 'ift', b, end);
            emit('mov', t, C(isAnd ? 1 : 0));
            emit('label', end);
            return t;
          }
          const a = expr(e.left), b = expr(e.right);
          const t = temp(); line = e.line;
          emit('bin', t, a, e.op, b);
          return t;
        }
        case 'Call': {
          const args = e.args.map((a, i) => {
            if (a.type === 'Ref') return { ref: true, sym: a.sym };
            const v = expr(a);
            return { ref: false, v, i };
          });
          line = e.line;
          for (const a of args) a.ref ? emit('paramref', { k: 'v', sym: a.sym }) : emit('param', a.v);
          const t = e.fn.retType ? temp() : null;
          emit('call', t, e.fn, args.length);
          return t || C(0);
        }
      }
      throw new Error('IR: expressão ' + e.type);
    }

    function stmts(list) { for (const s of list || []) stmt(s); }
    const asList = (b) => (Array.isArray(b) ? b : [b]);

    function stmt(s) {
      line = s.line || line;
      switch (s.type) {
        case 'VarDecl':
          if (s.init) { const v = expr(s.init); line = s.line; emit('mov', { k: 'v', sym: s.sym }, v); }
          else if (lang.id !== 'pascal' && lang.id !== 'c') { line = s.line; emit('mov', { k: 'v', sym: s.sym }, C(0)); }
          return;
        case 'Assign': {
          const v = expr(s.expr); line = s.line;
          emit('mov', { k: 'v', sym: s.sym }, v);
          return;
        }
        case 'If': {
          const c = expr(s.cond); line = s.line;
          const lElse = newLabel();
          emit('iff', c, lElse);
          stmts(asList(s.then));
          if (s.else) {
            const lEnd = newLabel();
            emit('goto', lEnd);
            emit('label', lElse);
            stmts(asList(s.else));
            emit('label', lEnd);
          } else emit('label', lElse);
          return;
        }
        case 'While': {
          const lBeg = newLabel(), lEnd = newLabel();
          emit('label', lBeg);
          const c = expr(s.cond); line = s.line;
          emit('iff', c, lEnd);
          loops.push({ brk: lEnd, cont: lBeg });
          stmts(asList(s.body));
          loops.pop();
          emit('goto', lBeg);
          emit('label', lEnd);
          return;
        }
        case 'DoWhile': {
          const lBeg = newLabel(), lCont = newLabel(), lEnd = newLabel();
          emit('label', lBeg);
          loops.push({ brk: lEnd, cont: lCont });
          stmts(asList(s.body));
          loops.pop();
          emit('label', lCont);
          const c = expr(s.cond); line = s.line;
          emit('ift', c, lBeg);
          emit('label', lEnd);
          return;
        }
        case 'For': {
          stmts(s.init);
          const lBeg = newLabel(), lStep = newLabel(), lEnd = newLabel();
          line = s.line;
          emit('label', lBeg);
          if (s.cond) { const c = expr(s.cond); line = s.line; emit('iff', c, lEnd); }
          loops.push({ brk: lEnd, cont: lStep });
          stmts(asList(s.body));
          loops.pop();
          emit('label', lStep);
          stmts(s.step);
          emit('goto', lBeg);
          emit('label', lEnd);
          return;
        }
        case 'Block': stmts(s.body); return;
        case 'Return': {
          const v = s.expr ? expr(s.expr) : (fi.retType || fi.userMain ? C(0) : null);
          line = s.line;
          emit('ret', v);
          return;
        }
        case 'Print':
          for (const it of s.items) {
            if (it.str !== undefined) { if (it.str) emit('prints', strLabel(it.str), it.str); }
            else { const v = expr(it.expr); line = s.line; emit('print', v, it.ty === 'bool' ? 'bool' : 'int'); }
          }
          if (s.newline) emit('printnl');
          return;
        case 'ExprStmt': expr(s.expr); return;
        case 'Break': emit('goto', loops[loops.length - 1].brk); return;
        case 'Continue': emit('goto', loops[loops.length - 1].cont); return;
        case 'Goto': emit('goto', `${fi.label}_r${s.label}`); return;
        case 'LabelStmt': emit('label', `${fi.label}_r${s.label}`); return;
        case 'NestedFunc': case 'Global': case 'Nonlocal': return;
      }
      throw new Error('IR: comando ' + s.type);
    }

    // inicialização das globais acontece no início do programa principal
    if (fi.isMain) {
      for (const g of sem.ast.globals) if (g.init) stmt(g);
    }
    stmts(fi.node.body);
    const last = code[code.length - 1];
    if (!last || last[0] !== 'ret') {
      line = 0;
      if (fi.retSym) emit('ret', { k: 'v', sym: fi.retSym });
      else emit('ret', fi.retType || fi.isMain ? C(0) : null);
    }
    return { fn: fi, code, temps };
  }

  return { funcs: out, strings, sem, lang };
}

// ---------------------------------------------------------------------
//  Impressão legível do TAC
// ---------------------------------------------------------------------
export function opnd(o) {
  if (!o) return '';
  if (o.k === 'c') return String(o.v);
  if (o.k === 't') return `t${o.n}`;
  const s = o.sym;
  return s.kind === 'retval' ? `${s.name}$ret` : s.name;
}

export function fmtIns(i) {
  switch (i[0]) {
    case 'label': return `${i[1]}:`;
    case 'goto': return `goto ${i[1]}`;
    case 'iff': return `ifFalse ${opnd(i[1])} goto ${i[2]}`;
    case 'ift': return `if ${opnd(i[1])} goto ${i[2]}`;
    case 'mov': return `${opnd(i[1])} := ${opnd(i[2])}`;
    case 'bin': return `${opnd(i[1])} := ${opnd(i[2])} ${i[3]} ${opnd(i[4])}`;
    case 'un': return `${opnd(i[1])} := ${i[2]}${opnd(i[3])}`;
    case 'param': return `param ${opnd(i[1])}`;
    case 'paramref': return `param &${opnd(i[1])}`;
    case 'call': return `${i[1] ? opnd(i[1]) + ' := ' : ''}call ${i[2].name}, ${i[3]}`;
    case 'ret': return i[1] ? `return ${opnd(i[1])}` : 'return';
    case 'print': return `print ${opnd(i[1])}${i[2] === 'bool' ? '  (bool)' : ''}`;
    case 'prints': return `print ${JSON.stringify(i[2])}`;
    case 'printnl': return 'print "\\n"';
    case 'read': return `${opnd(i[1])} := read()`;
  }
  return i.join(' ');
}

export function fmtIR(ir) {
  const lines = [];
  for (const f of ir.funcs) {
    const ps = f.fn.params.map((p) => (p.byRef ? '&' : '') + p.name).join(', ');
    lines.push({ text: `func ${f.fn.isMain && !f.fn.userMain ? 'main' : f.fn.name}(${ps})   ; nível léxico ${f.fn.level}`, cls: 'fn' });
    for (const i of f.code) lines.push({ text: (i[0] === 'label' ? '' : '    ') + fmtIns(i), line: i.line, cls: i[0] === 'label' ? 'lbl' : '' });
    lines.push({ text: 'endfunc', cls: 'fn' });
    lines.push({ text: '' });
  }
  return lines;
}
