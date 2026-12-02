// Mini-simulador MIPS usado só nos testes automáticos: executa o assembly
// gerado pelo simulador (subconjunto de instruções que ele emite).
export function runMIPS(text, input = '', maxSteps = 5e6) {
  const mem = new DataView(new ArrayBuffer(1 << 22));
  const R = new Int32Array(32);
  const names = ['zero', 'at', 'v0', 'v1', 'a0', 'a1', 'a2', 'a3', 't0', 't1', 't2', 't3', 't4', 't5', 't6', 't7',
    's0', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 't8', 't9', 'k0', 'k1', 'gp', 'sp', 'fp', 'ra'];
  const reg = (s) => { const i = names.indexOf(s.replace('$', '')); if (i < 0) throw new Error('reg ' + s); return i; };
  const labels = new Map();
  const code = [];
  let dataPtr = 0x1000, seg = 'text';
  const strip = (l) => { let q = false; for (let i = 0; i < l.length; i++) { if (l[i] === '"' && l[i - 1] !== '\\') q = !q; if (l[i] === '#' && !q) return l.slice(0, i); } return l; };
  for (let raw of text.split('\n')) {
    let l = strip(raw).trim();
    if (!l) continue;
    const m = l.match(/^([A-Za-z_][\w]*):\s*(.*)$/);
    if (m) { labels.set(m[1], seg === 'data' ? dataPtr : code.length); l = m[2].trim(); if (!l) continue; }
    if (l === '.data') { seg = 'data'; continue; }
    if (l === '.text') { seg = 'text'; continue; }
    if (l.startsWith('.globl')) continue;
    if (l.startsWith('.word')) { mem.setInt32(dataPtr, parseInt(l.slice(5), 10)); dataPtr += 4; continue; }
    if (l.startsWith('.asciiz')) {
      const s = JSON.parse(l.slice(7).trim());
      for (const b of new TextEncoder().encode(s)) mem.setUint8(dataPtr++, b);
      mem.setUint8(dataPtr++, 0); dataPtr = (dataPtr + 3) & ~3; continue;
    }
    const sp = l.indexOf(' ');
    const op = sp < 0 ? l : l.slice(0, sp);
    const args = sp < 0 ? [] : l.slice(sp + 1).split(',').map((x) => x.trim());
    code.push([op, args]);
  }
  const ins = input.split(/\s+/).filter(Boolean); let ip = 0;
  const bytes = [];
  R[29] = (1 << 22) - 16; R[30] = R[29];
  let pc = labels.get('main'), steps = 0;
  const memArg = (a) => { const m = a.match(/^(-?\d+)\((\$\w+)\)$/); if (m) return R[reg(m[2])] + parseInt(m[1], 10); if (labels.has(a)) return labels.get(a); throw new Error('mem ' + a); };
  const val = (a) => (a.startsWith('$') ? R[reg(a)] : parseInt(a, 10));
  let lo = 0, hi = 0;
  for (;;) {
    if (++steps > maxSteps) throw new Error('limite de passos');
    const [op, a] = code[pc++];
    const set = (r, v) => { const i = reg(r); if (i) R[i] = v; };
    switch (op) {
      case 'addiu': set(a[0], R[reg(a[1])] + parseInt(a[2], 10)); break;
      case 'li': set(a[0], parseInt(a[1], 10)); break;
      case 'la': set(a[0], labels.get(a[1])); break;
      case 'move': set(a[0], R[reg(a[1])]); break;
      case 'lw': set(a[0], mem.getInt32(memArg(a[1]))); break;
      case 'sw': mem.setInt32(memArg(a[1]), R[reg(a[0])]); break;
      case 'addu': set(a[0], (val(a[1]) + val(a[2])) | 0); break;
      case 'subu': set(a[0], (val(a[1]) - val(a[2])) | 0); break;
      case 'mul': set(a[0], Math.imul(val(a[1]), val(a[2]))); break;
      case 'div': lo = (val(a[0]) / val(a[1])) | 0; hi = (val(a[0]) % val(a[1])) | 0; break;
      case 'mflo': set(a[0], lo); break;
      case 'mfhi': set(a[0], hi); break;
      case 'slt': set(a[0], +(val(a[1]) < val(a[2]))); break;
      case 'sltu': set(a[0], +((val(a[1]) >>> 0) < (val(a[2]) >>> 0))); break;
      case 'sltiu': set(a[0], +((val(a[1]) >>> 0) < (parseInt(a[2], 10) >>> 0))); break;
      case 'xori': set(a[0], val(a[1]) ^ parseInt(a[2], 10)); break;
      case 'and': set(a[0], val(a[1]) & val(a[2])); break;
      case 'or': set(a[0], val(a[1]) | val(a[2])); break;
      case 'j': pc = labels.get(a[0]); break;
      case 'jal': R[31] = pc; pc = labels.get(a[0]); break;
      case 'jr': pc = R[reg(a[0])]; break;
      case 'beq': if (val(a[0]) === val(a[1])) pc = labels.get(a[2]); break;
      case 'bne': if (val(a[0]) !== val(a[1])) pc = labels.get(a[2]); break;
      case 'syscall':
        switch (R[2]) {
          case 1: bytes.push(...new TextEncoder().encode(String(R[4]))); break;
          case 4: { let p = R[4]; let b; while ((b = mem.getUint8(p++))) bytes.push(b); break; }
          case 5: R[2] = parseInt(ins[ip++], 10) | 0; break;
          case 11: bytes.push(R[4] & 255); break;
          case 10: return new TextDecoder().decode(new Uint8Array(bytes));
          default: throw new Error('syscall ' + R[2]);
        }
        break;
      default: throw new Error('instrução não suportada no teste: ' + op);
    }
    if (pc === undefined) throw new Error('rótulo indefinido');
  }
}
