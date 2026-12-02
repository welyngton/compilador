// Testes automáticos: node tests/run.mjs
// 1) todos os exemplos compilam (exceto os que devem falhar) e executam na VM
// 2) o assembly MIPS gerado, executado num mini-simulador, produz a mesma saída
// 3) programas com erro são rejeitados na etapa certa
import { LANGS, makeCustomLanguage, DEFAULT_CUSTOM } from '../js/compiler/languages.js';
import { compile } from '../js/compiler/pipeline.js';
import { run } from '../js/compiler/interp.js';
import { EXAMPLES } from '../js/examples.js';
import { customSample } from '../js/custom-sample.js';
import { runMIPS } from './mips-sim.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FALHOU:', msg); } };
const INPUT = '5 7 3 4';

const EXPECT_FAIL = { 'pascal/8.12.pas': 'semântico' };
const EXPECT_OUT = {
  'c/fatorial.c': '1! = 1\n2! = 2\n3! = 6\n4! = 24\n5! = 120\n6! = 720\n',
  'c/mdc_referencia.c': 'x=90 y=12\nmdc = 6 em 2 passos\n',
  'python/collatz.py': 'até 5 o campeão é 3 com 7 passos\n',
  'pascal/7.3.pas': '17 4\n69 4\n293 4\n29 4\n',
  'pascal/8.9.pas': '120\n',
  'java/Fibonacci.java': '0 1 1 2 3 \nsoma dos pares: 2\n',
  'js/closure.js': 'soma: 3\nn é grande? false\n',
};

for (const [lid, list] of Object.entries(EXAMPLES)) {
  const lang = lid === 'custom' ? makeCustomLanguage(DEFAULT_CUSTOM) : LANGS[lid];
  for (const [name, src] of list) {
    const key = `${lid}/${name}`;
    for (const optimize of [false, true]) {
      const r = compile(src, lang, { optimize });
      if (EXPECT_FAIL[key]) { ok(r.error && r.error.stage === EXPECT_FAIL[key], `${key} deveria falhar em ${EXPECT_FAIL[key]}`); continue; }
      if (r.error) { ok(false, `${key}: ${r.error.stage} L${r.error.line} ${r.error.message}`); continue; }
      const out = run(r.irFinal, INPUT).output;
      if (EXPECT_OUT[key]) ok(out === EXPECT_OUT[key], `${key} saída ${JSON.stringify(out)}`);
      let mips;
      try { mips = runMIPS(r.asm.mips.map((l) => l.text).join('\n'), INPUT); } catch (e) { mips = 'ERRO ' + e.message; }
      ok(mips === out, `${key} (-O=${optimize}) MIPS ${JSON.stringify(mips)} ≠ VM ${JSON.stringify(out)}`);
    }
  }
}

// linguagem configurável em todas as combinações de estilo
for (const blocos of ['fim', 'inicio-fim', 'chaves', 'indentacao']) {
  for (const terminador of ['nova-linha', ';']) {
    if (blocos === 'indentacao' && terminador === ';') continue;
    for (const atribuicao of ['<-', '=', ':=', 'recebe']) {
      const cfg = { ...DEFAULT_CUSTOM, blocos, terminador, atribuicao };
      const r = compile(customSample(cfg), makeCustomLanguage(cfg));
      ok(!r.error, `custom ${blocos}/${terminador}/${atribuicao}: ${r.error?.message}`);
      if (!r.error) ok(run(r.irFinal, '').output.endsWith('parou em 3\n'), `custom ${blocos} saída`);
    }
  }
}

// erros detectados na etapa certa
const ERRS = [
  ['c', 'int main() { int x = 1 return x; }', 'sintático'],
  ['c', 'int main() { y = 2; return 0; }', 'semântico'],
  ['c', 'int main() { int x = 3 @ 4; }', 'léxico'],
  ['java', 'public class M { public static void main(String[] a) { int x = true; } }', 'semântico'],
  ['pascal', 'program p; var x: integer; begin if x then x := 1 end.', 'semântico'],
  ['pascal', 'program p; var x: boolean; begin x := 1 + 2 end.', 'semântico'],
  ['python', 'def f(a):\n    return a\nprint(f(1, 2))\n', 'semântico'],
  ['python', 'if 1:\nprint(2)\n', 'sintático'],
  ['js', 'break;', 'semântico'],
  ['js', 'x = 3;', 'semântico'],
];
for (const [lid, src, stage] of ERRS) {
  const r = compile(src, LANGS[lid]);
  ok(r.error && r.error.stage === stage, `${lid} ${JSON.stringify(src)} deveria dar erro ${stage}, deu ${r.error ? r.error.stage + ': ' + r.error.message : 'nenhum'}`);
}

// recursos específicos
const PROGS = [
  ['python', 'def f():\n    global g\n    g = g + 1\ng = 10\nf()\nf()\nprint(g, True, 7 // 2, -7 % 3 == -1)\n', '', '12 True 3 True\n'],
  ['js', 'let s = 0;\nfor (let i = 0; i < 10; i++) { if (i == 5) continue; if (i == 8) break; s += i; }\nconsole.log(s, s > 10 && s < 30);\n', '', '23 true\n'],
  ['c', 'int main() { int i = 0; do { i += 3; } while (i < 10); printf("%d %d%%\\n", i, 7 / 2); return 0; }', '', '12 3%\n'],
  ['pascal', 'program p; var i, s: integer; begin s := 0; for i := 5 downto 1 do s := s * 10 + i; repeat s := s div 10 until s < 100; writeln(s) end.', '', '54\n'],
  ['java', 'public class M { static int sq(int x) { return x * x; } public static void main(String[] a) { boolean b = sq(3) == 9; System.out.println("b=" + b + " " + (1 + 2)); } }', '', 'b=true 3\n'],
];
for (const [lid, src, input, expected] of PROGS) {
  for (const optimize of [false, true]) {
    const r = compile(src, LANGS[lid], { optimize });
    if (r.error) { ok(false, `${lid}: ${r.error.stage} ${r.error.message}`); continue; }
    const out = run(r.irFinal, input).output;
    ok(out === expected, `${lid} ${JSON.stringify(out)} ≠ ${JSON.stringify(expected)}`);
    ok(runMIPS(r.asm.mips.map((l) => l.text).join('\n'), input) === out, `${lid} MIPS difere`);
  }
}

console.log(`\n${pass} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
