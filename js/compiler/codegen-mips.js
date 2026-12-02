// =====================================================================
//  GERAÇÃO DE CÓDIGO — MIPS32 (sintaxe MARS / SPIM)
// ---------------------------------------------------------------------
//  Estratégia didática ("um operando por vez"): cada variável e cada
//  temporário mora numa posição do registro de ativação; cada instrução
//  TAC carrega os operandos em $t0/$t1, calcula em $t2 e guarda o
//  resultado de volta na memória. Não é o código mais rápido, mas mostra
//  claramente a correspondência TAC → máquina.
//
//  Registro de ativação ($fp aponta para o topo do frame):
//     $fp + 4*(n-1-i)  argumento i (empilhado pelo chamador)
//     $fp - 4          $ra salvo
//     $fp - 8          $fp antigo (elo dinâmico)
//     $fp - 12         elo estático (recebido em $v1)
//     $fp - 16 ...     variáveis locais e temporários
// =====================================================================
import { fmtIns } from './ir.js';

export function layoutFrame(fn, temps, { slSlot, first, step, paramOff }) {
  const off = new Map();
  fn.params.forEach((p, i) => off.set(p.uid, paramOff(i, fn.params.length)));
  let cur = first;
  const localSyms = fn.locals.filter((s) => !off.has(s.uid));
  for (const s of localSyms) { off.set(s.uid, cur); cur -= step; }
  const tempOff = (n) => first - step * (localSyms.length + n - 1);
  const size = -(first - step * (localSyms.length + temps)) - step;
  return { off, tempOff, size, slSlot, localSyms };
}

export function globalLabel(sym) { return `v_${sym.name}${sym.dupe ? '_' + sym.uid : ''}`; }

export function markDupes(globals) {
  const seen = new Map();
  for (const g of globals) {
    const k = g.name.toLowerCase();
    if (seen.has(k)) g.dupe = true; else seen.set(k, g);
  }
}

const asciiz = (s) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t') + '"';

export function genMIPS(ir) {
  const out = [];
  let line = 0;
  let uniq = 0;
  const L = (text, cls) => out.push({ text, line, cls });
  const I = (op, args = '', cmt = '') => L(`    ${op.padEnd(7)} ${args}${cmt ? ' '.repeat(Math.max(1, 28 - args.length)) + '# ' + cmt : ''}`);
  const lang = ir.lang;
  const globals = ir.sem.globals;
  markDupes(globals);

  L('# ============================================================', 'cmt');
  L(`# Código MIPS32 gerado a partir de ${lang.name}`, 'cmt');
  L('# Execute no MARS ou no SPIM (syscalls: 1=int 4=string 5=ler 11=char 10=sair)', 'cmt');
  L('# Convenção didática: argumentos na pilha, elo estático em $v1', 'cmt');
  L('# ============================================================', 'cmt');
  L('        .data');
  for (const g of globals) L(`${globalLabel(g)}:`.padEnd(16) + '.word 0' + `            # global ${g.name}: ${g.type}`);
  for (const s of ir.strings) L(`${s.label}:`.padEnd(16) + `.asciiz ${asciiz(s.value)}`);
  L('str_true:'.padEnd(16) + `.asciiz ${asciiz(lang.boolNames[1])}`);
  L('str_false:'.padEnd(16) + `.asciiz ${asciiz(lang.boolNames[0])}`);
  L('');
  L('        .text');
  L('        .globl main');

  const funcs = [...ir.funcs].sort((a, b) => (b.fn.isMain ? 1 : 0) - (a.fn.isMain ? 1 : 0));
  for (const f of funcs) genFunc(f);
  return out;

  function genFunc(f) {
    const fn = f.fn;
    const fr = layoutFrame(fn, f.temps, { slSlot: -12, first: -16, step: 4, paramOff: (i, n) => 4 * (n - 1 - i) });
    const size = Math.ceil(fr.size / 8) * 8;
    const endL = `${fn.label}_fim`;
    line = fn.node?.line || 0;
    L('');
    L(`# ---- ${fn.isMain && !fn.userMain ? 'programa principal' : (fn.retType ? 'função ' : 'procedimento ') + fn.name} (nível léxico ${fn.level}) ----`, 'cmt');
    for (const p of fn.params) L(`#   parâmetro ${p.byRef ? 'por referência ' : ''}${p.name}: ${fr.off.get(p.uid)}($fp)`, 'cmt');
    for (const s of fr.localSyms) L(`#   ${s.kind === 'retval' ? 'resultado' : 'local'} ${s.name}: ${fr.off.get(s.uid)}($fp)`, 'cmt');
    if (f.temps) L(`#   temporários t1..t${f.temps}: ${fr.tempOff(1)}($fp) ...`, 'cmt');
    L(`${fn.label}:`, 'lbl');
    I('addiu', `$sp, $sp, -${size}`, 'aloca o registro de ativação');
    I('sw', `$ra, ${size - 4}($sp)`, 'salva endereço de retorno');
    I('sw', `$fp, ${size - 8}($sp)`, 'salva $fp antigo (elo dinâmico)');
    I('addiu', `$fp, $sp, ${size}`, 'novo $fp = topo do frame');
    I('sw', '$v1, -12($fp)', 'salva elo estático');

    // ---------- endereçamento ----------
    function base(sym) {
      // devolve [registrador base, deslocamento] da variável
      if (sym.kind === 'global') return null;
      const hops = fn.level - sym.level;
      if (hops === 0) return ['$fp', fr.off.get(sym.uid)];
      I('lw', '$t8, -12($fp)', `segue elo estático (nível ${fn.level - 1})`);
      for (let h = 1; h < hops; h++) I('lw', '$t8, -12($t8)', `segue elo estático (nível ${fn.level - 1 - h})`);
      return ['$t8', offOf(sym)];
    }
    function offOf(sym) {
      const owner = ir.funcs.find((g) => g.fn.params.includes(sym) || g.fn.locals.includes(sym));
      const ofr = owner === f ? fr : layoutFrame(owner.fn, owner.temps, { slSlot: -12, first: -16, step: 4, paramOff: (i, n) => 4 * (n - 1 - i) });
      return ofr.off.get(sym.uid);
    }
    function load(reg, o) {
      if (o.k === 'c') return I('li', `${reg}, ${o.v}`);
      if (o.k === 't') return I('lw', `${reg}, ${fr.tempOff(o.n)}($fp)`, `t${o.n}`);
      const s = o.sym;
      if (s.kind === 'global') return I('lw', `${reg}, ${globalLabel(s)}`, s.name);
      const [b, d] = base(s);
      if (s.byRef) { I('lw', `$t9, ${d}(${b})`, `endereço de ${s.name}`); return I('lw', `${reg}, 0($t9)`, `${s.name} (por referência)`); }
      return I('lw', `${reg}, ${d}(${b})`, s.name);
    }
    function store(reg, o) {
      if (o.k === 't') return I('sw', `${reg}, ${fr.tempOff(o.n)}($fp)`, `t${o.n}`);
      const s = o.sym;
      if (s.kind === 'global') return I('sw', `${reg}, ${globalLabel(s)}`, s.name);
      const [b, d] = base(s);
      if (s.byRef) { I('lw', `$t9, ${d}(${b})`, `endereço de ${s.name}`); return I('sw', `${reg}, 0($t9)`, `${s.name} (por referência)`); }
      return I('sw', `${reg}, ${d}(${b})`, s.name);
    }
    function addr(reg, s) {
      if (s.kind === 'global') return I('la', `${reg}, ${globalLabel(s)}`, `&${s.name}`);
      const [b, d] = base(s);
      if (s.byRef) return I('lw', `${reg}, ${d}(${b})`, `${s.name} já é um endereço`);
      return I('addiu', `${reg}, ${b}, ${d}`, `&${s.name}`);
    }

    let params = [];
    for (const i of f.code) {
      line = i.line || line;
      if (i[0] === 'label') { L(`${i[1]}:`, 'lbl'); continue; }
      L(`                                # ${fmtIns(i)}`, 'tac');
      switch (i[0]) {
        case 'goto': I('j', i[1]); break;
        case 'iff': load('$t0', i[1]); I('beq', `$t0, $zero, ${i[2]}`, 'desvia se falso'); break;
        case 'ift': load('$t0', i[1]); I('bne', `$t0, $zero, ${i[2]}`, 'desvia se verdadeiro'); break;
        case 'mov': load('$t0', i[2]); store('$t0', i[1]); break;
        case 'un':
          load('$t0', i[3]);
          if (i[2] === '-') I('subu', '$t2, $zero, $t0', 'negação aritmética');
          else I('sltiu', '$t2, $t0, 1', 'não lógico: 1 se $t0 == 0');
          store('$t2', i[1]);
          break;
        case 'bin': {
          load('$t0', i[2]); load('$t1', i[4]);
          const op = i[3];
          const map = {
            '+': [['addu', '$t2, $t0, $t1']], '-': [['subu', '$t2, $t0, $t1']], '*': [['mul', '$t2, $t0, $t1']],
            '/': [['div', '$t0, $t1', 'LO = quociente'], ['mflo', '$t2']], '%': [['div', '$t0, $t1', 'HI = resto'], ['mfhi', '$t2']],
            '<': [['slt', '$t2, $t0, $t1']], '>': [['slt', '$t2, $t1, $t0']],
            '<=': [['slt', '$t2, $t1, $t0', 't0 > t1 ?'], ['xori', '$t2, $t2, 1', 'inverte → t0 <= t1']],
            '>=': [['slt', '$t2, $t0, $t1', 't0 < t1 ?'], ['xori', '$t2, $t2, 1', 'inverte → t0 >= t1']],
            '==': [['subu', '$t2, $t0, $t1'], ['sltiu', '$t2, $t2, 1', '1 se iguais']],
            '!=': [['subu', '$t2, $t0, $t1'], ['sltu', '$t2, $zero, $t2', '1 se diferentes']],
            '&&': [['and', '$t2, $t0, $t1']], '||': [['or', '$t2, $t0, $t1']],
          };
          for (const [o, a, c] of map[op]) I(o, a, c);
          store('$t2', i[1]);
          break;
        }
        case 'param': params.push(i); break;
        case 'paramref': params.push(i); break;
        case 'call': {
          const callee = i[2];
          const n = i[3];
          const mine = params.splice(params.length - n, n);
          mine.forEach((p, k) => {
            if (p[0] === 'param') load('$t0', p[1]); else addr('$t0', p[1].sym);
            I('addiu', '$sp, $sp, -4');
            I('sw', '$t0, 0($sp)', `empilha argumento ${k + 1}`);
          });
          slink(callee);
          I('jal', callee.label, `chama ${callee.name}`);
          if (n) I('addiu', `$sp, $sp, ${4 * n}`, 'desempilha argumentos');
          if (i[1]) store('$v0', i[1]);
          break;
        }
        case 'ret':
          if (i[1]) load('$v0', i[1]);
          I('j', endL);
          break;
        case 'print':
          load('$t0', i[1]);
          if (i[2] === 'bool') {
            const a = `B${++uniq}`, b = `B${++uniq}`;
            I('la', '$a0, str_true');
            I('bne', `$t0, $zero, ${b}`);
            L(`${a}:`, 'lbl'); I('la', '$a0, str_false');
            L(`${b}:`, 'lbl'); I('li', '$v0, 4', 'syscall: imprime string'); I('syscall');
          } else { I('move', '$a0, $t0'); I('li', '$v0, 1', 'syscall: imprime inteiro'); I('syscall'); }
          break;
        case 'prints': I('la', `$a0, ${i[1]}`); I('li', '$v0, 4', 'syscall: imprime string'); I('syscall'); break;
        case 'printnl': I('li', '$a0, 10', "'\\n'"); I('li', '$v0, 11', 'syscall: imprime caractere'); I('syscall'); break;
        case 'read': I('li', '$v0, 5', 'syscall: lê inteiro'); I('syscall'); store('$v0', i[1]); break;
      }
    }
    line = 0;
    L(`${endL}:`, 'lbl');
    if (fn.isMain) {
      I('li', '$v0, 10', 'syscall: encerra o programa');
      I('syscall');
    } else {
      I('lw', '$ra, -4($fp)', 'restaura endereço de retorno');
      I('move', '$t0, $fp');
      I('lw', '$fp, -8($fp)', 'restaura $fp do chamador');
      I('move', '$sp, $t0', 'libera o frame');
      I('jr', '$ra', 'retorna');
    }

    function slink(callee) {
      const decl = callee.level - 1;
      if (decl === 0) { I('move', '$v1, $zero', 'elo estático: declarada no nível global'); return; }
      const hops = fn.level - decl;
      if (hops === 0) { I('move', '$v1, $fp', 'elo estático = meu frame'); return; }
      I('lw', '$v1, -12($fp)', 'elo estático = frame do nível ' + (fn.level - 1));
      for (let h = 1; h < hops; h++) I('lw', '$v1, -12($v1)');
    }
  }
}
