// =====================================================================
//  GERAÇÃO DE CÓDIGO — x86 (32 bits, cdecl) e x86-64 (System V)
//  Sintaxe Intel / NASM. Mesma estratégia didática do MIPS: operandos
//  são carregados da memória em registradores a cada instrução TAC.
//
//  x86  (32 bits): argumentos empilhados da direita p/ a esquerda;
//                  arg i em [ebp+8+4i]; elo estático em ECX → [ebp-4]
//  x64  (64 bits): argumentos em RDI, RSI, RDX, RCX, R8, R9, copiados
//                  para o frame no prólogo; elo estático em R10 → [rbp-8]
//  (ECX e R10 são os registradores que o GCC usa como "static chain".)
//
//  Montar e ligar (Linux):
//     nasm -f elf32 prog.asm && gcc -m32 -no-pie prog.o -o prog
//     nasm -f elf64 prog.asm && gcc -no-pie prog.o -o prog
// =====================================================================
import { fmtIns } from './ir.js';
import { layoutFrame, globalLabel, markDupes } from './codegen-mips.js';

const nasmStr = (s) => {
  // bytes UTF-8: trechos ASCII imprimíveis entre aspas, o resto em decimal
  const parts = [];
  let buf = '';
  for (const b of new TextEncoder().encode(s)) {
    if (b >= 32 && b <= 126 && b !== 34) buf += String.fromCharCode(b);
    else {
      if (buf) { parts.push(`"${buf}"`); buf = ''; }
      parts.push(String(b));
    }
  }
  if (buf) parts.push(`"${buf}"`);
  parts.push('0');
  return parts.join(', ');
};

export function genX86(ir, bits) {
  const x64 = bits === 64;
  const W = x64 ? 8 : 4;
  const bp = x64 ? 'rbp' : 'ebp', sp = x64 ? 'rsp' : 'esp';
  const ax = 'eax', cx = 'ecx';
  const ptrAx = x64 ? 'rax' : 'eax';
  const sc = x64 ? 'r11' : 'edx';            // registrador para seguir o elo estático
  const slReg = x64 ? 'r10' : 'ecx';
  const argRegs = ['rdi', 'rsi', 'rdx', 'rcx', 'r8', 'r9'];
  const argRegs32 = ['edi', 'esi', 'edx', 'ecx', 'r8d', 'r9d'];
  const SL = -W;
  const lang = ir.lang;
  const globals = ir.sem.globals;
  markDupes(globals);

  const out = [];
  let line = 0;
  const L = (text, cls) => out.push({ text, line, cls });
  const I = (op, args = '', cmt = '') => L(`    ${op.padEnd(7)} ${args}${cmt ? ' '.repeat(Math.max(1, 30 - args.length)) + '; ' + cmt : ''}`);
  const usesRead = ir.funcs.some((f) => f.code.some((i) => i[0] === 'read'));

  L('; ============================================================', 'cmt');
  L(`; Código ${x64 ? 'x86-64 (System V AMD64)' : 'x86 32 bits (cdecl)'} gerado a partir de ${lang.name}`, 'cmt');
  L(`; nasm -f elf${bits} prog.asm && gcc ${x64 ? '' : '-m32 '}-no-pie prog.o -o prog`, 'cmt');
  L('; ============================================================', 'cmt');
  if (x64) L('default rel');
  L('extern printf, putchar' + (usesRead ? ', scanf' : ''));
  L('global main');
  L('');
  L('section .data');
  for (const g of globals) L(`${globalLabel(g).padEnd(14)} dd 0`.padEnd(37) + `; global ${g.name}: ${g.type}`);
  for (const s of ir.strings) L(`${s.label.padEnd(14)} db ${nasmStr(s.value)}`);
  L(`${'str_true'.padEnd(14)} db ${nasmStr(lang.boolNames[1])}`);
  L(`${'str_false'.padEnd(14)} db ${nasmStr(lang.boolNames[0])}`);
  L(`${'fmt_d'.padEnd(14)} db "%d", 0`);
  L(`${'fmt_s'.padEnd(14)} db "%s", 0`);
  if (usesRead) L(`${'tmp_read'.padEnd(14)} dd 0`);
  L('');
  L('section .text');

  const layouts = new Map();
  const layoutOf = (f) => {
    if (!layouts.has(f)) {
      layouts.set(f, x64
        ? layoutFrame(f.fn, f.temps, { slSlot: -8, first: -16, step: 8, paramOff: () => null })
        : layoutFrame(f.fn, f.temps, { slSlot: -4, first: -8, step: 4, paramOff: (i) => 8 + 4 * i }));
      if (x64) {
        // no x64 os parâmetros chegam em registradores e são copiados para o frame
        const fr = layouts.get(f);
        const off = new Map();
        let cur = -16;
        for (const p of f.fn.params) { off.set(p.uid, cur); cur -= 8; }
        for (const s of fr.localSyms) { off.set(s.uid, cur); cur -= 8; }
        const firstTemp = cur;
        fr.off = off;
        fr.tempOff = (n) => firstTemp - 8 * (n - 1);
        fr.size = -(firstTemp - 8 * f.temps) - 8;
      }
    }
    return layouts.get(f);
  };
  const ownerOf = (sym) => ir.funcs.find((g) => g.fn.params.includes(sym) || g.fn.locals.includes(sym));

  const funcs = [...ir.funcs].sort((a, b) => (b.fn.isMain ? 1 : 0) - (a.fn.isMain ? 1 : 0));
  for (const f of funcs) genFunc(f);
  return out;

  function genFunc(f) {
    const fn = f.fn;
    const fr = layoutOf(f);
    const size = x64 ? Math.ceil(fr.size / 16) * 16 : Math.ceil(fr.size / 4) * 4;
    const endL = `${fn.label}_fim`;
    const m = (reg, off) => `[${reg}${off >= 0 ? '+' : '-'}${Math.abs(off)}]`;
    line = fn.node?.line || 0;
    L('');
    L(`; ---- ${fn.isMain && !fn.userMain ? 'programa principal' : (fn.retType ? 'função ' : 'procedimento ') + fn.name} (nível léxico ${fn.level}) ----`, 'cmt');
    for (const p of fn.params) L(`;   parâmetro ${p.byRef ? 'por referência ' : ''}${p.name}: ${m(bp, fr.off.get(p.uid))}`, 'cmt');
    for (const s of fr.localSyms) L(`;   ${s.kind === 'retval' ? 'resultado' : 'local'} ${s.name}: ${m(bp, fr.off.get(s.uid))}`, 'cmt');
    if (f.temps) L(`;   temporários t1..t${f.temps}: ${m(bp, fr.tempOff(1))} ...`, 'cmt');
    L(`${fn.label}:`, 'lbl');
    I('push', bp, 'salva base do frame anterior');
    I('mov', `${bp}, ${sp}`, 'nova base');
    I('sub', `${sp}, ${size}`, 'reserva locais e temporários');
    I('mov', `${x64 ? 'qword ' : 'dword '}${m(bp, SL)}, ${slReg}`, 'guarda o elo estático');
    if (x64) {
      fn.params.forEach((p, k) => {
        if (k < 6) I('mov', `${p.byRef ? 'qword ' : 'dword '}${m(bp, fr.off.get(p.uid))}, ${p.byRef ? argRegs[k] : argRegs32[k]}`, `parâmetro ${p.name}`);
      });
    }

    // ----- endereçamento -----
    function place(sym) {
      if (sym.kind === 'global') return `[${globalLabel(sym)}]`;
      const hops = fn.level - sym.level;
      if (hops === 0) return m(bp, fr.off.get(sym.uid));
      I('mov', `${sc}, ${m(bp, SL)}`, `segue elo estático (nível ${fn.level - 1})`);
      for (let h = 1; h < hops; h++) I('mov', `${sc}, ${m(sc, SL)}`, `segue elo estático (nível ${fn.level - 1 - h})`);
      return m(sc, layoutOf(ownerOf(sym)).off.get(sym.uid));
    }
    function varRef(sym) {
      const p = place(sym);
      if (!sym.byRef) return p;
      I('mov', `${sc}, ${p}`, `endereço de ${sym.name}`);
      return `[${sc}]`;
    }
    function load(reg, o) {
      if (o.k === 'c') return I('mov', `${reg}, ${o.v}`);
      if (o.k === 't') return I('mov', `${reg}, dword ${m(bp, fr.tempOff(o.n))}`, `t${o.n}`);
      return I('mov', `${reg}, dword ${varRef(o.sym)}`, o.sym.name + (o.sym.byRef ? ' (por referência)' : ''));
    }
    function store(reg, o) {
      if (o.k === 't') return I('mov', `dword ${m(bp, fr.tempOff(o.n))}, ${reg}`, `t${o.n}`);
      return I('mov', `dword ${varRef(o.sym)}, ${reg}`, o.sym.name + (o.sym.byRef ? ' (por referência)' : ''));
    }
    function addr(reg, sym) {
      if (sym.byRef) return I('mov', `${reg}, ${x64 ? 'qword ' : ''}${place(sym)}`, `${sym.name} já é um endereço`);
      if (sym.kind === 'global') return x64 ? I('lea', `${reg}, [${globalLabel(sym)}]`, `&${sym.name}`) : I('mov', `${reg}, ${globalLabel(sym)}`, `&${sym.name}`);
      return I('lea', `${reg}, ${place(sym)}`, `&${sym.name}`);
    }
    function callC(fnName, args) {
      // chamada a função da biblioteca C
      if (x64) {
        args.forEach(([kind, v], k) => {
          if (kind === 'addr') I('lea', `${argRegs[k]}, [${v}]`);
          else I('mov', `${argRegs32[k]}, ${v}`);
        });
        I('xor', 'eax, eax', 'nenhum argumento em registrador vetorial');
        I('call', fnName);
      } else {
        [...args].reverse().forEach(([kind, v]) => I('push', kind === 'addr' ? `${v}` : v));
        I('call', fnName);
        I('add', `esp, ${4 * args.length}`, 'remove argumentos');
      }
    }

    const params = [];
    for (const i of f.code) {
      line = i.line || line;
      if (i[0] === 'label') { L(`${i[1]}:`, 'lbl'); continue; }
      L(`                                  ; ${fmtIns(i)}`, 'tac');
      switch (i[0]) {
        case 'goto': I('jmp', i[1]); break;
        case 'iff': load(ax, i[1]); I('test', 'eax, eax'); I('jz', i[2], 'desvia se falso'); break;
        case 'ift': load(ax, i[1]); I('test', 'eax, eax'); I('jnz', i[2], 'desvia se verdadeiro'); break;
        case 'mov': load(ax, i[2]); store(ax, i[1]); break;
        case 'un':
          load(ax, i[3]);
          if (i[2] === '-') I('neg', 'eax');
          else { I('test', 'eax, eax'); I('sete', 'al', 'al = (eax == 0)'); I('movzx', 'eax, al'); }
          store(ax, i[1]);
          break;
        case 'bin': {
          load(ax, i[2]); load(cx, i[4]);
          const op = i[3];
          const cmp = { '<': 'setl', '<=': 'setle', '>': 'setg', '>=': 'setge', '==': 'sete', '!=': 'setne' };
          if (op === '+') I('add', 'eax, ecx');
          else if (op === '-') I('sub', 'eax, ecx');
          else if (op === '*') I('imul', 'eax, ecx');
          else if (op === '/' || op === '%') {
            I('cdq', '', 'estende sinal de eax para edx:eax');
            I('idiv', 'ecx', 'eax = quociente, edx = resto');
            if (op === '%') I('mov', 'eax, edx');
          } else if (cmp[op]) { I('cmp', 'eax, ecx'); I(cmp[op], 'al'); I('movzx', 'eax, al'); }
          else if (op === '&&') I('and', 'eax, ecx');
          else if (op === '||') I('or', 'eax, ecx');
          store(ax, i[1]);
          break;
        }
        case 'param': case 'paramref': params.push(i); break;
        case 'call': {
          const callee = i[2], n = i[3];
          const mine = params.splice(params.length - n, n);
          if (x64) {
            mine.forEach((p, k) => {
              if (k >= 6) { L(`    ; argumento ${k + 1} iria para a pilha (não suportado no simulador)`, 'cmt'); return; }
              if (p[0] === 'param') { load(ax, p[1]); I('mov', `${argRegs32[k]}, eax`, `argumento ${k + 1}`); }
              else { addr('rax', p[1].sym); I('mov', `${argRegs[k]}, rax`, `argumento ${k + 1} (endereço)`); }
            });
          } else {
            [...mine].reverse().forEach((p, k) => {
              if (p[0] === 'param') load(ax, p[1]); else addr('eax', p[1].sym);
              I('push', 'eax', `argumento ${n - k}`);
            });
          }
          slink(callee);
          I('call', callee.label, `chama ${callee.name}`);
          if (!x64 && n) I('add', `esp, ${4 * n}`, 'desempilha argumentos');
          if (i[1]) store(ax, i[1]);
          break;
        }
        case 'ret':
          if (i[1]) load(ax, i[1]);
          I('jmp', endL);
          break;
        case 'print':
          load(ax, i[1]);
          if (i[2] === 'bool') {
            I('test', 'eax, eax');
            if (x64) {
              I('lea', 'rsi, [str_false]'); I('lea', 'rdx, [str_true]'); I('cmovnz', 'rsi, rdx', 'escolhe o texto');
              I('lea', 'rdi, [fmt_s]'); I('xor', 'eax, eax'); I('call', 'printf');
            } else {
              I('mov', 'eax, str_false'); I('mov', 'edx, str_true'); I('cmovnz', 'eax, edx', 'escolhe o texto');
              I('push', 'eax'); I('push', 'fmt_s'); I('call', 'printf'); I('add', 'esp, 8');
            }
          } else callC('printf', [['addr', 'fmt_d'], ['val', 'eax']]);
          break;
        case 'prints': callC('printf', [['addr', 'fmt_s'], ['addr', i[1]]]); break;
        case 'printnl': callC('putchar', [['val', '10']]); break;
        case 'read':
          callC('scanf', [['addr', 'fmt_d'], ['addr', 'tmp_read']]);
          I('mov', 'eax, [tmp_read]');
          store(ax, i[1]);
          break;
      }
    }
    line = 0;
    L(`${endL}:`, 'lbl');
    I('mov', `${sp}, ${bp}`, 'libera o frame');
    I('pop', bp, 'restaura base anterior');
    I('ret', '', fn.isMain ? 'volta ao sistema (eax = código de saída)' : 'retorna (resultado em eax)');

    function slink(callee) {
      const decl = callee.level - 1;
      if (decl === 0) { I('xor', `${slReg}, ${slReg}`, 'elo estático: nível global'); return; }
      const hops = fn.level - decl;
      if (hops === 0) { I('mov', `${slReg}, ${bp}`, 'elo estático = meu frame'); return; }
      I('mov', `${slReg}, ${m(bp, SL)}`, 'elo estático = frame do nível ' + (fn.level - 1));
      for (let h = 1; h < hops; h++) I('mov', `${slReg}, ${m(slReg, SL)}`);
    }
    void ptrAx;
  }
}
