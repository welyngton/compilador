// =====================================================================
//  ANALISADOR SINTÁTICO — base de um parser descendente recursivo
// ---------------------------------------------------------------------
//  O trabalho original usava o Bison (parser LALR ascendente). Aqui, por
//  ser mais fácil de acompanhar, usamos descida recursiva: cada regra da
//  gramática vira uma função. Toda vez que uma regra é aplicada ela é
//  registrada em `trace`, e é isso que a aba "Sintático" mostra como a
//  derivação do programa.
// =====================================================================
import { CompileError } from './lexer.js';

export class Parser {
  constructor(tokens, lang) {
    this.toks = tokens;
    this.p = 0;
    this.lang = lang;
    this.trace = [];
    this.depth = 0;
  }

  peek(k = 0) { return this.toks[Math.min(this.p + k, this.toks.length - 1)]; }
  get tok() { return this.peek(0); }
  next() { const t = this.tok; if (this.p < this.toks.length - 1) this.p++; return t; }
  at(type, k = 0) { return this.peek(k).type === type; }
  atAny(...types) { return types.includes(this.tok.type); }
  accept(type) { if (this.at(type)) return this.next(); return null; }

  expect(type, what) {
    if (this.at(type)) return this.next();
    const t = this.tok;
    const found = t.type === 'EOF' ? 'fim do arquivo' : `'${t.value}'`;
    this.error(`Esperado ${what || `'${type}'`}, encontrado ${found}`, t);
  }

  error(msg, t = this.tok) { throw new CompileError('sintático', msg, t.line, t.col); }

  /** Aplica uma regra de produção, registrando-a na derivação. */
  rule(name, prod, fn) {
    const t = this.tok;
    this.trace.push({ rule: name, prod, depth: this.depth, line: t.line });
    this.depth++;
    try { return fn(); } finally { this.depth--; }
  }

  node(type, t, props) { return { type, line: t.line, col: t.col, start: t.start, ...props }; }

  skipNewlines() { while (this.at('NEWLINE')) this.next(); }

  // ---------------------------------------------------------------
  //  Expressões por "precedence climbing" dirigido por tabela.
  //  this.lang.exprLevels = [ { name, ops: { TOKEN: 'op' }, nonassoc? }, ... ]
  //  do MENOS para o MAIS prioritário; this.lang.unary = { TOKEN: 'op' }
  // ---------------------------------------------------------------
  expr() { return this.exprLevel(0); }

  exprLevel(i) {
    const levels = this.lang.exprLevels;
    if (i >= levels.length) return this.unary();
    const L = levels[i];
    const opsTxt = Object.keys(L.ops).map((k) => this.lang.tokName?.(k) ?? k).join(' ');
    return this.rule(L.name, `${L.name} → ${levels[i + 1]?.name ?? 'Unário'} { (${opsTxt}) ${levels[i + 1]?.name ?? 'Unário'} }`, () => {
      let left = this.exprLevel(i + 1);
      while (L.ops[this.tok.type] !== undefined) {
        const t = this.next();
        const right = this.exprLevel(i + 1);
        left = this.node('Bin', t, { op: L.ops[t.type], left, right, src: t.value });
        if (L.nonassoc) break;
      }
      return left;
    });
  }

  unary() {
    const u = this.lang.unary || {};
    if (u[this.tok.type] !== undefined) {
      return this.rule('Unário', `Unário → ${this.tok.value} Unário`, () => {
        const t = this.next();
        const e = this.unary();
        if (u[t.type] === '-' && e.type === 'Num') return { ...e, value: -e.value };
        if (u[t.type] === '+') return e;
        return this.node('Un', t, { op: u[t.type], expr: e, src: t.value });
      });
    }
    return this.primary();
  }

  /** Fator comum a quase todas as linguagens. */
  primaryCommon() {
    const t = this.tok;
    if (t.type === 'NUM') {
      return this.rule('Fator', 'Fator → número', () => { this.next(); return this.node('Num', t, { value: t.value }); });
    }
    if (t.type === 'STR') {
      return this.rule('Fator', 'Fator → string', () => { this.next(); return this.node('Str', t, { value: t.value }); });
    }
    if (t.type === 'TRUE' || t.type === 'FALSE') {
      return this.rule('Fator', `Fator → ${t.value}`, () => { this.next(); return this.node('Bool', t, { value: t.type === 'TRUE' }); });
    }
    if (t.type === '(') {
      return this.rule('Fator', 'Fator → ( Expr )', () => {
        this.next(); const e = this.expr(); this.expect(')'); return e;
      });
    }
    if (t.type === 'ID') {
      if (this.at('(', 1)) return this.call();
      return this.rule('Fator', 'Fator → id', () => { this.next(); return this.node('Var', t, { name: t.value }); });
    }
    return null;
  }

  primary() {
    const e = this.primaryCommon();
    if (e) return e;
    this.error(`Expressão inválida perto de '${this.tok.value}'`);
  }

  call() {
    return this.rule('Chamada', 'Chamada → id ( [Expr {, Expr}] )', () => {
      const id = this.expect('ID', 'nome de função');
      this.expect('(');
      const args = [];
      if (!this.at(')')) {
        do { args.push(this.expr()); } while (this.accept(','));
      }
      this.expect(')');
      return this.node('Call', id, { name: id.value, args });
    });
  }

  /** Converte uma concatenação "texto" + x + "..." em itens de impressão. */
  flattenPrint(e) {
    const hasStr = (n) => n.type === 'Str' || (n.type === 'Bin' && n.op === '+' && (hasStr(n.left) || hasStr(n.right)));
    if (!hasStr(e)) return [{ expr: e }];
    const out = [];
    const walk = (n) => {
      if (n.type === 'Bin' && n.op === '+' && hasStr(n)) {
        // à esquerda de uma string, a soma numérica ainda acontece antes (como em Java/JS)
        if (hasStr(n.left)) walk(n.left); else out.push({ expr: n.left });
        walk(n.right);
      } else if (n.type === 'Str') out.push({ str: n.value });
      else out.push({ expr: n });
    };
    walk(e);
    return out;
  }
}
