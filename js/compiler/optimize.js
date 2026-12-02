// =====================================================================
//  OTIMIZAÇÃO (opcional, -O) sobre o código de três endereços
//   1. dobramento de constantes:    t1 := 2 * 3      →  t1 := 6
//   2. propagação de constantes em temporários de atribuição única
//   3. simplificações algébricas:   x + 0, x * 1, x * 0
//   4. desvios com condição constante e código inalcançável
//   5. remoção de "goto L" seguido imediatamente de "L:"
// =====================================================================
import { C } from './ir.js';

export function evalBin(op, a, b) {
  switch (op) {
    case '+': return (a + b) | 0;
    case '-': return (a - b) | 0;
    case '*': return Math.imul(a, b);
    case '/': return b === 0 ? null : (a / b) | 0;
    case '%': return b === 0 ? null : (a % b) | 0;
    case '<': return +(a < b);
    case '<=': return +(a <= b);
    case '>': return +(a > b);
    case '>=': return +(a >= b);
    case '==': return +(a === b);
    case '!=': return +(a !== b);
    case '&&': return +(!!a && !!b);
    case '||': return +(!!a || !!b);
  }
  return null;
}
export function evalUn(op, a) { return op === '-' ? (-a) | 0 : +!a; }

const isC = (o) => o && o.k === 'c';
const same = (a, b) => a && b && a.k === b.k && (a.k === 't' ? a.n === b.n : a.k === 'v' ? a.sym === b.sym : a.v === b.v);

export function optimize(ir) {
  let changes = 0;
  const funcs = ir.funcs.map((f) => {
    let code = f.code.map((i) => Object.assign([...i], { line: i.line }));
    for (let pass = 0; pass < 10; pass++) {
      let changed = false;
      // 1 e 3: dobramento e simplificação
      code = code.map((i) => {
        if (i[0] === 'bin') {
          const [, d, a, op, b] = i;
          if (isC(a) && isC(b)) {
            const v = evalBin(op, a.v, b.v);
            if (v !== null) { changed = true; return Object.assign(['mov', d, C(v)], { line: i.line, note: 'dobrado' }); }
          }
          if ((op === '+' && isC(b) && b.v === 0) || (op === '-' && isC(b) && b.v === 0) || ((op === '*' || op === '/') && isC(b) && b.v === 1)) {
            changed = true; return Object.assign(['mov', d, a], { line: i.line });
          }
          if (op === '+' && isC(a) && a.v === 0) { changed = true; return Object.assign(['mov', d, b], { line: i.line }); }
          if (op === '*' && isC(a) && a.v === 1) { changed = true; return Object.assign(['mov', d, b], { line: i.line }); }
        }
        if (i[0] === 'un' && isC(i[3])) { changed = true; return Object.assign(['mov', i[1], C(evalUn(i[2], i[3].v))], { line: i.line }); }
        return i;
      });
      // 2: propagação de temporários definidos uma única vez como constante/cópia
      const defs = new Map();
      for (const i of code) {
        const d = defTemp(i);
        if (d) defs.set(d.n, (defs.get(d.n) || 0) + 1);
      }
      const repl = new Map();
      code = code.filter((i) => {
        if (i[0] === 'mov' && i[1].k === 't' && defs.get(i[1].n) === 1 && isC(i[2])) {
          repl.set(i[1].n, i[2]); changed = true; return false;
        }
        return true;
      });
      if (repl.size) code = code.map((i) => mapUses(i, (o) => (o && o.k === 't' && repl.has(o.n) ? repl.get(o.n) : o)));
      // 4: desvios constantes
      code = code.flatMap((i) => {
        if ((i[0] === 'iff' || i[0] === 'ift') && isC(i[1])) {
          changed = true;
          const jump = i[0] === 'iff' ? i[1].v === 0 : i[1].v !== 0;
          return jump ? [Object.assign(['goto', i[2]], { line: i.line })] : [];
        }
        return [i];
      });
      // código inalcançável depois de goto/return até o próximo rótulo
      const out = [];
      let dead = false;
      for (const i of code) {
        if (i[0] === 'label') dead = false;
        if (dead) { changed = true; continue; }
        out.push(i);
        if (i[0] === 'goto' || i[0] === 'ret') dead = true;
      }
      code = out;
      // 5: goto para o rótulo seguinte
      code = code.filter((i, k) => {
        if (i[0] === 'goto' && code[k + 1] && code[k + 1][0] === 'label' && code[k + 1][1] === i[1]) { changed = true; return false; }
        return true;
      });
      // rótulos não usados (gerados pelo compilador)
      const used = new Set(code.filter((i) => ['goto', 'iff', 'ift'].includes(i[0])).map((i) => i[i[0] === 'goto' ? 1 : 2]));
      code = code.filter((i) => {
        if (i[0] === 'label' && !used.has(i[1])) { changed = true; return false; }
        return true;
      });
      if (!changed) break;
      changes++;
    }
    // não deixa a função sem return final
    if (!code.length || code[code.length - 1][0] !== 'ret') {
      const lastRet = f.code[f.code.length - 1];
      code.push(Object.assign([...lastRet], { line: lastRet.line }));
    }
    return { ...f, code };
  });
  void same;
  const before = ir.funcs.reduce((n, f) => n + f.code.length, 0);
  const after = funcs.reduce((n, f) => n + f.code.length, 0);
  return { ...ir, funcs, optimized: true, stats: { before, after, passes: changes } };
}

function defTemp(i) {
  if (['mov', 'bin', 'un', 'read'].includes(i[0]) && i[1].k === 't') return i[1];
  if (i[0] === 'call' && i[1]) return i[1];
  return null;
}

function mapUses(i, f) {
  const n = Object.assign([...i], { line: i.line });
  switch (i[0]) {
    case 'mov': n[2] = f(i[2]); break;
    case 'bin': n[2] = f(i[2]); n[4] = f(i[4]); break;
    case 'un': n[3] = f(i[3]); break;
    case 'iff': case 'ift': case 'param': case 'print': case 'ret': n[1] = f(i[1]); break;
  }
  return n;
}
