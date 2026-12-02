// =====================================================================
//  FRONT-ENDS da família C: C, Java e JavaScript
//  As três compartilham a sintaxe de comandos (if/while/for/blocos com
//  chaves) e diferem em declarações, entrada/saída e estrutura geral.
// =====================================================================
import { R } from './lexer.js';
import { Parser } from './parser-base.js';

const C_OPS = ['==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=',
  '+', '-', '*', '/', '%', '<', '>', '=', '!', '(', ')', '{', '}', '[', ']', ';', ',', '.', '&', ':', '?'];

const cExprLevels = [
  { name: 'ExprOu', ops: { '||': '||' } },
  { name: 'ExprE', ops: { '&&': '&&' } },
  { name: 'ExprIgualdade', ops: { '==': '==', '!=': '!=', '===': '==', '!==': '!=' } },
  { name: 'ExprRelacional', ops: { '<': '<', '<=': '<=', '>': '>', '>=': '>=' } },
  { name: 'ExprAditiva', ops: { '+': '+', '-': '-' } },
  { name: 'ExprMultiplicativa', ops: { '*': '*', '/': '/', '%': '%' } },
];
const cUnary = { '-': '-', '!': '!', '+': '+' };

function lexSpec(extra, keywords, ops = C_OPS) {
  return {
    rules: [R.ws, ...extra, R.slComment, R.mlComment, R.id, R.num, R.dstr, R.sstr, R.op(ops)],
    keywords,
  };
}

// ---------------------------------------------------------------------
class CFamilyParser extends Parser {
  // ---- comandos compartilhados ----
  block() {
    return this.rule('Bloco', 'Bloco → { {Comando} }', () => {
      this.expect('{');
      const body = [];
      while (!this.at('}') && !this.at('EOF')) body.push(...this.stmt());
      this.expect('}', "'}'");
      return body;
    });
  }

  /** Um comando pode virar vários nós (ex.: int a, b;), por isso retorna lista. */
  stmt() {
    const t = this.tok;
    switch (t.type) {
      case '{': return [this.node('Block', t, { body: this.block() })];
      case 'IF': return [this.ifStmt()];
      case 'WHILE': return [this.whileStmt()];
      case 'DO': return [this.doStmt()];
      case 'FOR': return [this.forStmt()];
      case 'RETURN': return [this.rule('Comando', 'Comando → return [Expr] ;', () => {
        this.next();
        const e = this.at(';') || this.at('}') ? null : this.expr();
        this.semi();
        return this.node('Return', t, { expr: e });
      })];
      case 'BREAK': case 'CONTINUE': return [this.rule('Comando', `Comando → ${t.value} ;`, () => {
        this.next(); this.semi(); return this.node(t.type === 'BREAK' ? 'Break' : 'Continue', t, {});
      })];
      case ';': this.next(); return [];
    }
    const special = this.specialStmt();
    if (special) return special;
    if (this.isDeclStart()) return this.rule('Comando', 'Comando → Declaração', () => { const d = this.varDecl(); this.semi(); return d; });
    const s = this.rule('Comando', 'Comando → ExprComando ;', () => this.simpleStmt());
    this.semi();
    return [s];
  }

  semi() { this.expect(';', "';'"); }

  ifStmt() {
    return this.rule('Se', 'Se → if ( Expr ) Comando [else Comando]', () => {
      const t = this.next();
      this.expect('('); const cond = this.expr(); this.expect(')');
      const then = this.stmt();
      let els = null;
      if (this.accept('ELSE')) els = this.stmt();
      return this.node('If', t, { cond, then, else: els });
    });
  }

  whileStmt() {
    return this.rule('Enquanto', 'Enquanto → while ( Expr ) Comando', () => {
      const t = this.next();
      this.expect('('); const cond = this.expr(); this.expect(')');
      return this.node('While', t, { cond, body: this.stmt() });
    });
  }

  doStmt() {
    return this.rule('Repita', 'Repita → do Comando while ( Expr ) ;', () => {
      const t = this.next();
      const body = this.stmt();
      this.expect('WHILE', "'while'"); this.expect('('); const cond = this.expr(); this.expect(')');
      this.semi();
      return this.node('DoWhile', t, { cond, body });
    });
  }

  forStmt() {
    return this.rule('Para', 'Para → for ( [Inicial] ; [Expr] ; [Passo] ) Comando', () => {
      const t = this.next();
      this.expect('(');
      let init = [];
      if (!this.at(';')) init = this.isDeclStart() ? this.varDecl() : [this.simpleStmt()];
      this.expect(';');
      const cond = this.at(';') ? null : this.expr();
      this.expect(';');
      const step = this.at(')') ? [] : [this.simpleStmt()];
      this.expect(')');
      const body = this.stmt();
      return this.node('For', t, { init, cond, step, body });
    });
  }

  /** atribuição, x++, x += e, chamada de função */
  simpleStmt() {
    const t = this.tok;
    if (this.at('++') || this.at('--')) {
      return this.rule('ExprComando', `ExprComando → ${t.value} id`, () => {
        this.next(); const id = this.expect('ID', 'variável');
        return this.incr(id, t.value[0]);
      });
    }
    if (this.at('ID')) {
      const n = this.peek(1).type;
      if (n === '=') {
        return this.rule('Atribuição', 'Atribuição → id = Expr', () => {
          const id = this.next(); this.next();
          return this.node('Assign', id, { name: id.value, expr: this.expr() });
        });
      }
      if (['+=', '-=', '*=', '/=', '%='].includes(n)) {
        return this.rule('Atribuição', `Atribuição → id ${n} Expr`, () => {
          const id = this.next(); const op = this.next();
          const e = this.expr();
          return this.node('Assign', id, {
            name: id.value, compound: n,
            expr: this.node('Bin', op, { op: n[0], left: this.node('Var', id, { name: id.value }), right: e, src: n[0] }),
          });
        });
      }
      if (n === '++' || n === '--') {
        return this.rule('ExprComando', `ExprComando → id ${n}`, () => {
          const id = this.next(); this.next(); return this.incr(id, n[0]);
        });
      }
    }
    const e = this.expr();
    if (e.type !== 'Call' && e.type !== 'ReadInt') this.error('Comando sem efeito: esperado atribuição ou chamada de função', t);
    return this.node('ExprStmt', t, { expr: e });
  }

  incr(id, op) {
    return this.node('Assign', id, {
      name: id.value, compound: op + op,
      expr: this.node('Bin', id, { op, left: this.node('Var', id, { name: id.value }), right: this.node('Num', id, { value: 1 }), src: op }),
    });
  }

  typeName() {
    const t = this.tok;
    const map = this.lang.types;
    if (map[t.type] === undefined && !(t.type === 'ID' && map[t.value] !== undefined)) this.error(`Tipo esperado, encontrado '${t.value}'`);
    this.next();
    return map[t.type] ?? map[t.value];
  }

  /** C/Java: tipo id [= Expr] {, id [= Expr]} — JS: let/const/var id [= Expr] ... */
  varDecl() {
    return this.rule('Declaração', this.lang.declProd, () => {
      const t = this.tok;
      let varType = null, isConst = false;
      while (this.atAny('FINAL', 'STATIC')) this.next();
      if (this.lang.id === 'c' && this.at('CONST')) this.next();
      if (this.atAny('LET', 'VAR', 'CONST')) { isConst = this.at('CONST'); this.next(); } else varType = this.typeName();
      const out = [];
      do {
        const id = this.expect('ID', 'nome da variável');
        let init = null;
        if (this.accept('=')) init = this.expr();
        out.push(this.node('VarDecl', id, { name: id.value, varType, init, isConst }));
      } while (this.accept(','));
      void t;
      return out;
    });
  }

  params() {
    return this.rule('Parâmetros', this.lang.paramProd, () => {
      const ps = [];
      this.expect('(');
      if (this.at('VOID') && this.at(')', 1)) this.next();
      if (!this.at(')')) {
        do {
          const t = this.tok;
          let varType = null;
          if (this.lang.typedParams) {
            if (this.at('ID') && this.tok.value === 'String') {   // String[] args do main em Java
              this.next(); this.expect('['); this.expect(']');
              const id = this.expect('ID'); ps.push({ name: id.value, varType: 'ignorado', byRef: false, line: t.line, ignored: true });
              continue;
            }
            varType = this.typeName();
          }
          let byRef = false;
          if (this.lang.name === 'C' && this.accept('*')) byRef = true; // int *x  → passagem por referência
          const id = this.expect('ID', 'nome do parâmetro');
          ps.push({ name: id.value, varType, byRef, line: id.line });
        } while (this.accept(','));
      }
      this.expect(')');
      return ps.filter((p) => !p.ignored);
    });
  }

  primary() {
    const t = this.tok;
    // C: &x em chamadas — passagem por referência
    if (t.type === '&' && this.lang.name === 'C') {
      return this.rule('Fator', 'Fator → & id', () => {
        this.next(); const id = this.expect('ID'); return this.node('AddrOf', t, { name: id.value });
      });
    }
    if (t.type === '*' && this.lang.name === 'C') {
      return this.rule('Fator', 'Fator → * id', () => {
        this.next(); const id = this.expect('ID'); return this.node('Var', id, { name: id.value, deref: true });
      });
    }
    const r = this.readExpr();
    if (r) return r;
    return super.primary();
  }

  readExpr() { return null; }
  specialStmt() { return null; }
}

// =====================================================================
//  C
// =====================================================================
class CParser extends CFamilyParser {
  isDeclStart() { return this.atAny('INT', 'BOOL', 'CHAR', 'LONG') || (this.at('CONST') && this.peek(1).type !== 'ID'); }

  program() {
    return this.rule('Programa', 'Programa → { DeclGlobal | Função }', () => {
      const prog = this.node('Program', this.tok, { funcs: [], globals: [], body: [], entry: 'main' });
      while (!this.at('EOF')) {
        if (this.at('CONST')) this.next();
        const isFunc = (this.atAny('INT', 'VOID', 'BOOL', 'CHAR', 'LONG')) && this.at('ID', 1) && this.at('(', 2);
        if (isFunc) prog.funcs.push(this.func());
        else if (this.isDeclStart()) { prog.globals.push(...this.varDecl()); this.semi(); }
        else this.error(`Declaração ou função esperada, encontrado '${this.tok.value}'`);
      }
      return prog;
    });
  }

  func() {
    return this.rule('Função', 'Função → Tipo id ( Parâmetros ) Bloco', () => {
      const retType = this.typeName();
      const id = this.expect('ID');
      const params = this.params();
      const body = this.block();
      return this.node('FuncDecl', id, { name: id.value, params, retType: retType === 'void' ? null : retType, body, funcs: [] });
    });
  }

  specialStmt() {
    const t = this.tok;
    if (t.type === 'ID' && (t.value === 'printf' || t.value === 'puts' || t.value === 'putchar') && this.at('(', 1)) {
      return [this.rule('Escrita', 'Escrita → printf ( "formato" {, Expr} ) ;', () => {
        this.next(); this.expect('(');
        const items = [];
        if (t.value === 'putchar') {
          const e = this.expr();
          if (e.type !== 'Num') this.error('putchar só aceita constante neste simulador');
          items.push({ str: String.fromCharCode(e.value) });
          this.expect(')'); this.semi();
          return this.node('Print', t, { items, newline: false });
        }
        const fmt = this.expect('STR', 'string de formato');
        const args = [];
        while (this.accept(',')) args.push(this.expr());
        this.expect(')'); this.semi();
        if (t.value === 'puts') return this.node('Print', t, { items: [{ str: fmt.value }], newline: true });
        const parts = fmt.value.split(/(%[di%c])/);
        let ai = 0;
        for (const p of parts) {
          if (p === '%d' || p === '%i') {
            if (ai >= args.length) this.error('printf: faltam argumentos para o formato', fmt);
            items.push({ expr: args[ai++], fmt: 'd' });
          } else if (p === '%%') items.push({ str: '%' });
          else if (p === '%c') this.error('printf: %c não suportado no simulador', fmt);
          else if (p) items.push({ str: p });
        }
        if (ai < args.length) this.error('printf: argumentos sobrando para o formato', fmt);
        return this.node('Print', t, { items, newline: false });
      })];
    }
    if (t.type === 'ID' && t.value === 'scanf' && this.at('(', 1)) {
      return this.rule('Leitura', 'Leitura → scanf ( "formato" {, & id} ) ;', () => {
        this.next(); this.expect('(');
        this.expect('STR', 'string de formato');
        const out = [];
        while (this.accept(',')) {
          this.expect('&', "'&'");
          const id = this.expect('ID');
          out.push(this.node('Assign', id, { name: id.value, expr: this.node('ReadInt', id, {}) }));
        }
        this.expect(')'); this.semi();
        return out;
      });
    }
    // *p = expr  (escrita através de ponteiro/referência)
    if (t.type === '*' && this.at('ID', 1) && this.at('=', 2)) {
      return [this.rule('Atribuição', 'Atribuição → * id = Expr ;', () => {
        this.next(); const id = this.next(); this.next();
        const e = this.expr(); this.semi();
        return this.node('Assign', id, { name: id.value, expr: e, deref: true });
      })];
    }
    return null;
  }
}

// =====================================================================
//  Java
// =====================================================================
class JavaParser extends CFamilyParser {
  isDeclStart() {
    if (this.atAny('INT', 'BOOLEAN', 'FINAL')) return true;
    return false;
  }

  program() {
    return this.rule('Programa', 'Programa → {import} class id { {Membro} }', () => {
      while (this.at('IMPORT')) { while (!this.at(';') && !this.at('EOF')) this.next(); this.semi(); }
      while (this.atAny('PUBLIC', 'FINAL')) this.next();
      this.expect('CLASS', "'class'");
      this.expect('ID', 'nome da classe');
      this.expect('{');
      const prog = this.node('Program', this.tok, { funcs: [], globals: [], body: [], entry: 'main' });
      while (!this.at('}') && !this.at('EOF')) {
        this.rule('Membro', 'Membro → {modificador} Tipo id ( ... ) Bloco | {modificador} Tipo id [= Expr] ;', () => {
          let isStatic = false;
          while (this.atAny('PUBLIC', 'PRIVATE', 'PROTECTED', 'STATIC', 'FINAL')) { if (this.at('STATIC')) isStatic = true; this.next(); }
          if (this.at('ID') && this.tok.value === 'Scanner') { this.skipScanner(); return; }
          const tt = this.tok;
          const type = this.typeName();
          if (this.at('ID') && this.at('(', 1)) {
            const id = this.next();
            if (!isStatic) this.error('Neste simulador os métodos devem ser static', id);
            const params = this.params();
            const body = this.block();
            prog.funcs.push(this.node('FuncDecl', id, { name: id.value, params, retType: type === 'void' ? null : type, body, funcs: [] }));
          } else {
            do {
              const id = this.expect('ID');
              let init = null;
              if (this.accept('=')) init = this.expr();
              prog.globals.push(this.node('VarDecl', id, { name: id.value, varType: type, init }));
            } while (this.accept(','));
            this.semi();
          }
          void tt;
        });
      }
      this.expect('}');
      return prog;
    });
  }

  /** Scanner sc = new Scanner(System.in);  — apenas reconhecido e ignorado */
  skipScanner() {
    this.next();
    const id = this.expect('ID');
    this.scannerName = id.value;
    while (!this.at(';') && !this.at('EOF')) this.next();
    this.semi();
  }

  specialStmt() {
    const t = this.tok;
    if (t.type === 'ID' && t.value === 'Scanner') {
      return this.rule('Comando', 'Comando → Scanner id = new Scanner ( System.in ) ;', () => { this.skipScanner(); return []; });
    }
    if (t.type === 'ID' && t.value === 'System' && this.at('.', 1)) {
      return [this.rule('Escrita', 'Escrita → System.out.println ( [Expr] ) ;', () => {
        this.next(); this.expect('.');
        const out = this.expect('ID'); if (out.value !== 'out') this.error("Esperado 'System.out'", out);
        this.expect('.');
        const m = this.expect('ID');
        if (!['println', 'print'].includes(m.value)) this.error(`Método System.out.${m.value} não suportado`, m);
        this.expect('(');
        const items = this.at(')') ? [] : this.flattenPrint(this.expr());
        this.expect(')'); this.semi();
        return this.node('Print', t, { items, newline: m.value === 'println' });
      })];
    }
    return null;
  }

  readExpr() {
    // sc.nextInt()
    if (this.at('ID') && this.at('.', 1) && this.peek(2).value === 'nextInt') {
      const t = this.tok;
      return this.rule('Fator', 'Fator → scanner . nextInt ( )', () => {
        this.next(); this.next(); this.next(); this.expect('('); this.expect(')');
        return this.node('ReadInt', t, {});
      });
    }
    return null;
  }
}

// =====================================================================
//  JavaScript
// =====================================================================
class JSParser extends CFamilyParser {
  isDeclStart() { return this.atAny('LET', 'VAR', 'CONST'); }
  semi() { this.accept(';'); }   // ponto e vírgula opcional (ASI simplificada)

  program() {
    return this.rule('Programa', 'Programa → { Função | Comando }', () => {
      const prog = this.node('Program', this.tok, { funcs: [], globals: [], body: [] });
      while (!this.at('EOF')) {
        if (this.at('FUNCTION')) prog.funcs.push(this.func());
        else prog.body.push(...this.stmt());
      }
      return prog;
    });
  }

  func() {
    return this.rule('Função', 'Função → function id ( [id {, id}] ) Bloco', () => {
      const t = this.next();
      const id = this.expect('ID');
      const params = this.params();
      const body = this.block();
      void t;
      return this.node('FuncDecl', id, { name: id.value, params, retType: 'auto', body, funcs: [] });
    });
  }

  stmt() {
    if (this.at('FUNCTION')) {
      const f = this.func();
      return [this.node('NestedFunc', f, { func: f })];
    }
    return super.stmt();
  }

  specialStmt() {
    const t = this.tok;
    if (t.type === 'ID' && t.value === 'console' && this.at('.', 1)) {
      return [this.rule('Escrita', 'Escrita → console.log ( [Expr {, Expr}] ) ;', () => {
        this.next(); this.expect('.');
        const m = this.expect('ID'); if (m.value !== 'log') this.error(`console.${m.value} não suportado`, m);
        this.expect('(');
        const items = [];
        if (!this.at(')')) {
          do {
            if (items.length) items.push({ str: ' ' });
            items.push(...this.flattenPrint(this.expr()));
          } while (this.accept(','));
        }
        this.expect(')'); this.semi();
        return this.node('Print', t, { items, newline: true });
      })];
    }
    return null;
  }

  readExpr() {
    const t = this.tok;
    // prompt(), Number(prompt()), parseInt(prompt())
    if (t.type === 'ID' && ['Number', 'parseInt'].includes(t.value) && this.at('(', 1) && this.peek(2).value === 'prompt') {
      return this.rule('Fator', `Fator → ${t.value} ( prompt ( ) )`, () => {
        this.next(); this.expect('('); this.next(); this.expect('(');
        if (this.at('STR')) this.next();
        this.expect(')'); this.expect(')');
        return this.node('ReadInt', t, {});
      });
    }
    if (t.type === 'ID' && t.value === 'prompt' && this.at('(', 1)) {
      return this.rule('Fator', 'Fator → prompt ( )', () => {
        this.next(); this.expect('('); if (this.at('STR')) this.next(); this.expect(')');
        return this.node('ReadInt', t, {});
      });
    }
    return null;
  }
}

// =====================================================================
//  Definições das linguagens
// =====================================================================
const common = { exprLevels: cExprLevels, unary: cUnary };

export const C = {
  id: 'c', name: 'C', ext: 'c', ...common,
  lex: lexSpec([{ name: 'diretiva #include', re: '#[^\\n]*', skip: true }],
    { int: 'INT', void: 'VOID', bool: 'BOOL', char: 'CHAR', long: 'LONG', const: 'CONST', if: 'IF', else: 'ELSE', while: 'WHILE', do: 'DO', for: 'FOR',
      return: 'RETURN', break: 'BREAK', continue: 'CONTINUE', true: 'TRUE', false: 'FALSE' }),
  types: { INT: 'int', LONG: 'int', CHAR: 'int', VOID: 'void', BOOL: 'bool' },
  declProd: 'Declaração → Tipo id [= Expr] {, id [= Expr]}',
  paramProd: 'Parâmetros → ( [Tipo [*] id {, Tipo [*] id}] )',
  typedParams: true, strictTypes: false, shortCircuit: true, blockScope: true,
  boolNames: ['0', '1'],
  parse(tokens) { const p = new CParser(tokens, this); return { ast: p.program(), trace: p.trace }; },
};

export const Java = {
  id: 'java', name: 'Java', ext: 'java', ...common,
  lex: lexSpec([], {
    int: 'INT', boolean: 'BOOLEAN', void: 'VOID', if: 'IF', else: 'ELSE', while: 'WHILE', do: 'DO', for: 'FOR',
    return: 'RETURN', break: 'BREAK', continue: 'CONTINUE', true: 'TRUE', false: 'FALSE', class: 'CLASS',
    public: 'PUBLIC', private: 'PRIVATE', protected: 'PROTECTED', static: 'STATIC', final: 'FINAL', import: 'IMPORT', new: 'NEW',
  }),
  types: { INT: 'int', BOOLEAN: 'bool', VOID: 'void' },
  declProd: 'Declaração → [final] Tipo id [= Expr] {, id [= Expr]}',
  paramProd: 'Parâmetros → ( [Tipo id {, Tipo id}] )',
  typedParams: true, strictTypes: true, shortCircuit: true, blockScope: true,
  boolNames: ['false', 'true'],
  parse(tokens) { const p = new JavaParser(tokens, this); return { ast: p.program(), trace: p.trace }; },
};

export const JavaScript = {
  id: 'js', name: 'JavaScript', ext: 'js', ...common,
  lex: lexSpec([], {
    let: 'LET', var: 'VAR', const: 'CONST', function: 'FUNCTION', if: 'IF', else: 'ELSE', while: 'WHILE', do: 'DO', for: 'FOR',
    return: 'RETURN', break: 'BREAK', continue: 'CONTINUE', true: 'TRUE', false: 'FALSE',
  }, [...C_OPS, '===', '!==']),
  types: {},
  declProd: 'Declaração → (let | const | var) id [= Expr] {, id [= Expr]}',
  paramProd: 'Parâmetros → ( [id {, id}] )',
  typedParams: false, strictTypes: false, dynamic: true, shortCircuit: true, intDivWarning: true, blockScope: true,
  boolNames: ['false', 'true'],
  parse(tokens) { const p = new JSParser(tokens, this); return { ast: p.program(), trace: p.trace }; },
};
