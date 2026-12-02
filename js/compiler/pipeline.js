// =====================================================================
//  PIPELINE: fonte → léxico → sintático → semântico → TAC → (otimização)
//            → assembly MIPS / x86 / x64 e MEPA
// =====================================================================
import { tokenize, CompileError } from './lexer.js';
import { analyze } from './semantic.js';
import { genIR } from './ir.js';
import { optimize } from './optimize.js';
import { genMIPS } from './codegen-mips.js';
import { genX86 } from './codegen-x86.js';
import { genMEPA } from './codegen-mepa.js';

export const STAGES = ['léxico', 'sintático', 'semântico', 'intermediário', 'otimização', 'geração'];

export function compile(src, lang, opts = {}) {
  const res = { lang, stage: null, error: null, warnings: [] };
  const t0 = performance.now();
  try {
    res.stage = 'léxico';
    res.tokens = tokenize(src, lang.lex);

    res.stage = 'sintático';
    const { ast, trace } = lang.parse(res.tokens);
    res.ast = ast; res.trace = trace;

    res.stage = 'semântico';
    // a AST é decorada no lugar; guardamos uma cópia "pura" para exibição
    res.astPure = JSON.parse(JSON.stringify(ast));
    res.sem = analyze(ast, lang);
    res.warnings = res.sem.warnings;
    if (res.sem.errors.length) {
      res.error = res.sem.errors[0];
      res.errors = res.sem.errors;
      return finish();
    }

    res.stage = 'intermediário';
    res.ir = genIR(res.sem, lang);

    res.stage = 'otimização';
    res.irFinal = opts.optimize ? optimize(res.ir) : res.ir;

    res.stage = 'geração';
    res.asm = {
      mips: genMIPS(res.irFinal),
      x86: genX86(res.irFinal, 32),
      x64: genX86(res.irFinal, 64),
    };
    res.mepa = genMEPA(res.sem, lang);
    res.stage = 'ok';
  } catch (e) {
    if (e instanceof CompileError) { res.error = e; res.errors = [e]; }
    else { res.error = new CompileError(res.stage, `Erro interno do simulador: ${e.message}`); res.internal = e; res.errors = [res.error]; }
  }
  return finish();

  function finish() { res.ms = performance.now() - t0; return res; }
}
