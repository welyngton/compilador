// =====================================================================
//  MÁQUINA VIRTUAL que executa o código de três endereços
//  Usa registros de ativação (frames) com ENCADEAMENTO ESTÁTICO para
//  acessar variáveis de sub-rotinas externas — o mesmo mecanismo que o
//  assembly gerado usa (e que o MEPA implementa com o vetor D[k]).
// =====================================================================
import { evalBin, evalUn } from './optimize.js';

export class RuntimeError extends Error {}

export function run(ir, input = '', opts = {}) {
  const maxSteps = opts.maxSteps ?? 5_000_000;
  const inputs = String(input).split(/\s+/).filter(Boolean);
  let inPos = 0;
  let output = '';
  const lang = ir.lang;
  const funcByFn = new Map(ir.funcs.map((f) => [f.fn, f]));
  const labelsOf = new Map();
  for (const f of ir.funcs) {
    const m = new Map();
    f.code.forEach((i, k) => { if (i[0] === 'label') m.set(i[1], k); });
    labelsOf.set(f, m);
  }
  const globals = new Map();
  const cell = (v = 0) => ({ v });
  let maxDepth = 0;

  const entry = ir.funcs.find((f) => f.fn.isMain);
  let frame = newFrame(entry, null, []);
  const stack = [];
  let pc = 0;
  let cur = entry;
  let pending = [];
  let steps = 0;

  function newFrame(f, sl, args) {
    const fr = { f, sl, cells: new Map(), temps: new Map() };
    f.fn.params.forEach((p, i) => fr.cells.set(p.uid, p.byRef ? args[i] : cell(args[i])));
    return fr;
  }

  function frameAt(level) {
    let fr = frame;
    let hops = frame.f.fn.level - level;
    while (hops-- > 0) fr = fr.sl;
    return fr;
  }

  function cellOf(sym) {
    if (sym.kind === 'global') {
      if (!globals.has(sym.uid)) globals.set(sym.uid, cell(0));
      return globals.get(sym.uid);
    }
    const fr = frameAt(sym.level);
    if (!fr) throw new RuntimeError(`Falha no encadeamento estático ao acessar '${sym.name}'`);
    if (!fr.cells.has(sym.uid)) fr.cells.set(sym.uid, cell(0));
    return fr.cells.get(sym.uid);
  }

  const get = (o) => {
    if (o.k === 'c') return o.v;
    if (o.k === 't') return frame.temps.get(o.n) ?? 0;
    return cellOf(o.sym).v;
  };
  const set = (o, v) => {
    v |= 0;
    if (o.k === 't') frame.temps.set(o.n, v);
    else cellOf(o.sym).v = v;
  };

  const trunc = () => { if (output.length > 200_000) throw new RuntimeError('Saída muito grande (limite de 200 mil caracteres)'); };

  for (;;) {
    if (++steps > maxSteps) throw new RuntimeError(`Limite de ${maxSteps.toLocaleString('pt-BR')} instruções atingido — laço infinito?`);
    const i = cur.code[pc++];
    if (!i) throw new RuntimeError('Fim inesperado do código');
    switch (i[0]) {
      case 'label': break;
      case 'goto': pc = labelsOf.get(cur).get(i[1]); break;
      case 'iff': if (!get(i[1])) pc = labelsOf.get(cur).get(i[2]); break;
      case 'ift': if (get(i[1])) pc = labelsOf.get(cur).get(i[2]); break;
      case 'mov': set(i[1], get(i[2])); break;
      case 'bin': {
        const v = evalBin(i[3], get(i[2]), get(i[4]));
        if (v === null) throw new RuntimeError(`Divisão por zero (linha ${i.line})`);
        set(i[1], v);
        break;
      }
      case 'un': set(i[1], evalUn(i[2], get(i[3]))); break;
      case 'param': pending.push(get(i[1])); break;
      case 'paramref': pending.push(cellOf(i[1].sym)); break;
      case 'call': {
        const callee = funcByFn.get(i[2]);
        const args = pending.splice(pending.length - i[3], i[3]);
        // encadeamento estático: aponta para o frame de quem declarou a função
        const declLevel = callee.fn.level - 1;
        const sl = declLevel === 0 ? null : frameAt(declLevel);
        stack.push({ cur, pc, frame, dst: i[1] });
        if (stack.length > 2000) throw new RuntimeError('Estouro de pilha: recursão profunda demais');
        maxDepth = Math.max(maxDepth, stack.length);
        frame = newFrame(callee, sl, args);
        cur = callee; pc = 0;
        break;
      }
      case 'ret': {
        const v = i[1] ? get(i[1]) : 0;
        if (!stack.length) return { output, steps, exitCode: v, maxDepth };
        const r = stack.pop();
        cur = r.cur; pc = r.pc; frame = r.frame;
        if (r.dst) set(r.dst, v);
        break;
      }
      case 'print': {
        const v = get(i[1]);
        output += i[2] === 'bool' ? lang.boolNames[v ? 1 : 0] : String(v);
        trunc();
        break;
      }
      case 'prints': output += i[2]; trunc(); break;
      case 'printnl': output += '\n'; trunc(); break;
      case 'read': {
        if (inPos >= inputs.length) throw new RuntimeError('O programa pediu uma entrada (read) mas a caixa "Entrada" acabou. Digite os números lá.');
        const n = parseInt(inputs[inPos++], 10);
        if (Number.isNaN(n)) throw new RuntimeError(`Entrada inválida: '${inputs[inPos - 1]}' não é inteiro`);
        set(i[1], n);
        break;
      }
      default: throw new RuntimeError('Instrução desconhecida ' + i[0]);
    }
  }
}
