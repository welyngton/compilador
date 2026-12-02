// =====================================================================
//  FRONT-END Python (subconjunto)
//  Destaque didático: o léxico gera os tokens INDENT/DEDENT — é assim que
//  o Python transforma a indentação em "chaves invisíveis".
// =====================================================================
import { R } from './lexer.js';
import { Parser } from './parser-base.js';

const OPS = ['==', '!=', '<=', '>=', '//', '+=', '-=', '*=', '//=', '%=', '+', '-', '*', '/', '%', '<', '>', '=', '(', ')', ',', ':', '[', ']', '.'];

class PyParser extends Parser {
  program() {
    return this.rule('Programa', 'Programa → { NEWLINE | Comando }', () => {
      const prog = this.node('Program', this.tok, { funcs: [], globals: [], body: [] });
      while (!this.at('EOF')) {
        if (this.accept('NEWLINE')) continue;
        if (this.at('DEF')) prog.funcs.push(this.funcDef());
        else prog.body.push(...this.stmt());
      }
      return prog;
    });
  }

  funcDef() {
    return this.rule('Função', 'Função → def id ( [id {, id}] ) : Suíte', () => {
      this.next();
      const id = this.expect('ID', 'nome da função');
      this.expect('(');
      const params = [];
      if (!this.at(')')) {
        do { const p = this.expect('ID', 'parâmetro'); params.push({ name: p.value, varType: null, byRef: false, line: p.line }); } while (this.accept(','));
      }
      this.expect(')');
      this.expect(':', "':'");
      const body = this.suite();
      return this.node('FuncDecl', id, { name: id.value, params, retType: 'auto', body, funcs: [] });
    });
  }

  suite() {
    return this.rule('Suíte', 'Suíte → NEWLINE INDENT Comando {Comando} DEDENT | ComandoSimples', () => {
      if (!this.accept('NEWLINE')) return this.simpleLine();
      this.expect('INDENT', 'bloco indentado');
      const body = [];
      while (!this.at('DEDENT') && !this.at('EOF')) {
        if (this.accept('NEWLINE')) continue;
        body.push(...this.stmt());
      }
      this.expect('DEDENT');
      return body;
    });
  }

  endLine() {
    if (this.at('EOF') || this.at('DEDENT')) return;
    this.expect('NEWLINE', 'fim de linha');
  }

  simpleLine() { const s = this.simple(); this.endLine(); return s; }

  stmt() {
    const t = this.tok;
    switch (t.type) {
      case 'DEF': { const f = this.funcDef(); return [this.node('NestedFunc', f, { func: f })]; }
      case 'IF': return [this.ifStmt()];
      case 'WHILE': return [this.rule('Enquanto', 'Enquanto → while Expr : Suíte', () => {
        this.next(); const cond = this.expr(); this.expect(':', "':'");
        return this.node('While', t, { cond, body: this.suite() });
      })];
      case 'FOR': return [this.forStmt()];
    }
    return this.simpleLine();
  }

  ifStmt() {
    return this.rule('Se', 'Se → if Expr : Suíte {elif Expr : Suíte} [else : Suíte]', () => {
      const t = this.next();
      const cond = this.expr(); this.expect(':', "':'");
      const then = this.suite();
      let els = null;
      if (this.at('ELIF')) els = [this.ifStmt()];
      else if (this.accept('ELSE')) { this.expect(':', "':'"); els = this.suite(); }
      return this.node('If', t, { cond, then, else: els });
    });
  }

  forStmt() {
    return this.rule('Para', 'Para → for id in range ( Expr [, Expr [, número]] ) : Suíte', () => {
      const t = this.next();
      const id = this.expect('ID', 'variável do laço');
      this.expect('IN', "'in'");
      const r = this.expect('ID', 'range');
      if (r.value !== 'range') this.error('Neste simulador o for só percorre range(...)', r);
      this.expect('(');
      const args = [this.expr()];
      while (this.accept(',')) args.push(this.expr());
      this.expect(')'); this.expect(':', "':'");
      const body = this.suite();
      let from = this.node('Num', t, { value: 0 }), to, step = 1;
      if (args.length === 1) to = args[0]; else { from = args[0]; to = args[1]; }
      if (args.length === 3) {
        if (args[2].type !== 'Num') this.error('O passo do range deve ser uma constante', r);
        step = args[2].value;
        if (step === 0) this.error('range() com passo zero', r);
      }
      const v = () => this.node('Var', id, { name: id.value });
      return this.node('For', t, {
        init: [this.node('Assign', id, { name: id.value, expr: from })],
        cond: this.node('Bin', t, { op: step > 0 ? '<' : '>', left: v(), right: to, src: step > 0 ? '<' : '>' }),
        step: [this.node('Assign', id, { name: id.value, expr: this.node('Bin', t, { op: '+', left: v(), right: this.node('Num', t, { value: step }), src: '+' }) })],
        body,
        rangeFor: true,
      });
    });
  }

  /** Comandos simples (uma linha). Retorna lista. */
  simple() {
    const t = this.tok;
    switch (t.type) {
      case 'PASS': this.next(); return [];
      case 'BREAK': this.next(); return [this.node('Break', t, {})];
      case 'CONTINUE': this.next(); return [this.node('Continue', t, {})];
      case 'RETURN': return [this.rule('Comando', 'Comando → return [Expr]', () => {
        this.next();
        const e = this.atAny('NEWLINE', 'EOF', 'DEDENT') ? null : this.expr();
        return this.node('Return', t, { expr: e });
      })];
      case 'GLOBAL': case 'NONLOCAL': return [this.rule('Comando', `Comando → ${t.value} id {, id}`, () => {
        this.next();
        const names = [];
        do { names.push(this.expect('ID').value); } while (this.accept(','));
        return this.node(t.type === 'GLOBAL' ? 'Global' : 'Nonlocal', t, { names });
      })];
    }
    if (t.type === 'ID' && t.value === 'print' && this.at('(', 1)) return [this.printStmt()];
    if (t.type === 'ID') {
      const n = this.peek(1).type;
      if (n === '=') {
        return [this.rule('Atribuição', 'Atribuição → id = Expr', () => {
          const id = this.next(); this.next();
          return this.node('Assign', id, { name: id.value, expr: this.expr() });
        })];
      }
      if (['+=', '-=', '*=', '//=', '%='].includes(n)) {
        return [this.rule('Atribuição', `Atribuição → id ${n} Expr`, () => {
          const id = this.next(); const op = this.next();
          const opMap = { '+=': '+', '-=': '-', '*=': '*', '//=': '/', '%=': '%' };
          const e = this.expr();
          return this.node('Assign', id, { name: id.value, compound: n,
            expr: this.node('Bin', op, { op: opMap[n], left: this.node('Var', id, { name: id.value }), right: e, src: n.slice(0, -1) }) });
        })];
      }
    }
    return [this.rule('Comando', 'Comando → Chamada', () => {
      const e = this.expr();
      if (e.type !== 'Call' && e.type !== 'ReadInt') this.error('Comando sem efeito: esperado atribuição ou chamada', t);
      return this.node('ExprStmt', t, { expr: e });
    })];
  }

  printStmt() {
    return this.rule('Escrita', 'Escrita → print ( [Expr {, Expr}] [, sep=str] [, end=str] )', () => {
      const t = this.next(); this.expect('(');
      const args = [];
      let sep = ' ', end = '\n';
      if (!this.at(')')) {
        do {
          if (this.at('ID') && this.at('=', 1) && ['sep', 'end'].includes(this.tok.value)) {
            const k = this.next().value; this.next();
            const s = this.expect('STR', 'string');
            if (k === 'sep') sep = s.value; else end = s.value;
          } else args.push(this.expr());
        } while (this.accept(','));
      }
      this.expect(')');
      const items = [];
      args.forEach((a, i) => {
        if (i && sep) items.push({ str: sep });
        items.push(a.type === 'Str' ? { str: a.value } : { expr: a });
      });
      if (end === '\n') return this.node('Print', t, { items, newline: true });
      if (end) items.push({ str: end });
      return this.node('Print', t, { items, newline: false });
    });
  }

  // `not` tem precedência menor que as comparações em Python
  exprLevel(i) {
    if (i === 2 && this.at('NOT')) {
      return this.rule('ExprNão', 'ExprNão → not ExprNão', () => {
        const t = this.next();
        return this.node('Un', t, { op: '!', expr: this.exprLevel(2), src: 'not' });
      });
    }
    return super.exprLevel(i);
  }

  primary() {
    const t = this.tok;
    if (t.type === 'ID' && (t.value === 'int' || t.value === 'input') && this.at('(', 1)) {
      if (t.value === 'input' || this.peek(2).value === 'input') {
        return this.rule('Fator', 'Fator → int ( input ( ) )', () => {
          if (t.value === 'int') { this.next(); this.expect('('); }
          this.next(); this.expect('(');
          if (this.at('STR')) this.next();
          this.expect(')');
          if (t.value === 'int') this.expect(')');
          return this.node('ReadInt', t, {});
        });
      }
    }
    if (t.type === 'NONE') this.error('None não é suportado neste simulador (apenas int e bool)');
    return super.primary();
  }
}

export const Python = {
  id: 'python', name: 'Python', ext: 'py',
  lex: {
    rules: [R.ws, R.hashComment, R.id, R.num, R.dstr, R.sstr, R.op(OPS)],
    keywords: {
      def: 'DEF', if: 'IF', elif: 'ELIF', else: 'ELSE', while: 'WHILE', for: 'FOR', in: 'IN', return: 'RETURN',
      break: 'BREAK', continue: 'CONTINUE', pass: 'PASS', and: 'AND', or: 'OR', not: 'NOT',
      True: 'TRUE', False: 'FALSE', None: 'NONE', global: 'GLOBAL', nonlocal: 'NONLOCAL',
    },
    indent: true,
    lineComment: '#',
  },
  exprLevels: [
    { name: 'ExprOu', ops: { OR: '||' } },
    { name: 'ExprE', ops: { AND: '&&' } },
    { name: 'Comparação', ops: { '==': '==', '!=': '!=', '<': '<', '<=': '<=', '>': '>', '>=': '>=' } },
    { name: 'ExprAditiva', ops: { '+': '+', '-': '-' } },
    { name: 'ExprMultiplicativa', ops: { '*': '*', '//': '/', '/': '/', '%': '%' } },
  ],
  unary: { '-': '-', '+': '+' },
  tokName: (k) => ({ OR: 'or', AND: 'and' }[k] ?? k),
  strictTypes: false, dynamic: true, implicitDecl: true, shortCircuit: true, floorDiv: true,
  boolNames: ['False', 'True'],
  parse(tokens) { const p = new PyParser(tokens, this); return { ast: p.program(), trace: p.trace }; },
};
