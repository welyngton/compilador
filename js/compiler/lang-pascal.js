// =====================================================================
//  FRONT-END Pascal Simplificado
//  É a linguagem do trabalho original (rarot05 / wepra05, UFPR 2011),
//  que traduzia Pascal → MEPA. A gramática abaixo segue a do arquivo
//  rarot05-wepra05_bison.y: program, label, var, procedure, function,
//  begin/end, if/then/else, while/do, goto, read e write — e acrescenta
//  for/to/downto e repeat/until.
// =====================================================================
import { R } from './lexer.js';
import { Parser } from './parser-base.js';

const OPS = [':=', '<>', '<=', '>=', '+', '-', '*', '/', '=', '<', '>', '(', ')', ';', ':', ',', '.'];

class PascalParser extends Parser {
  program() {
    return this.rule('Programa', 'Programa → program id [( id {, id} )] ; Bloco .', () => {
      const t = this.expect('PROGRAM', "'program'");
      const name = this.expect('ID', 'nome do programa');
      if (this.accept('(')) {
        do { this.expect('ID'); } while (this.accept(','));
        this.expect(')');
      }
      this.expect(';', "';'");
      const b = this.blockDecl(true);
      this.expect('.', "'.' no final do programa");
      return this.node('Program', t, { name: name.value, funcs: b.funcs, globals: b.vars, body: b.body, labels: b.labels });
    });
  }

  /** Bloco → [Rótulos] [Variáveis] {SubRotina ;} Composto */
  blockDecl() {
    return this.rule('Bloco', 'Bloco → [label …] [var …] {Procedimento | Função} Composto', () => {
      const labels = [];
      if (this.accept('LABEL')) {
        this.rule('Rótulos', 'Rótulos → label número {, número} ;', () => {
          do { labels.push(String(this.expect('NUM', 'número do rótulo').value)); } while (this.accept(','));
          this.expect(';');
        });
      }
      const vars = [];
      if (this.accept('VAR')) {
        this.rule('Variáveis', 'Variáveis → var Lista : Tipo ; {Lista : Tipo ;}', () => {
          do {
            const ids = [];
            do { ids.push(this.expect('ID', 'nome de variável')); } while (this.accept(','));
            this.expect(':', "':'");
            const type = this.typeName();
            this.expect(';', "';'");
            for (const id of ids) vars.push(this.node('VarDecl', id, { name: id.value, varType: type, init: null }));
          } while (this.at('ID'));
        });
      }
      const funcs = [];
      while (this.atAny('PROCEDURE', 'FUNCTION')) {
        funcs.push(this.subroutine());
        this.expect(';', "';'");
      }
      const body = this.compound();
      return { labels, vars, funcs, body };
    });
  }

  typeName() {
    const t = this.tok;
    if (this.accept('INTEGER')) return 'int';
    if (this.accept('BOOLEAN')) return 'bool';
    this.error(`Tipo esperado (integer ou boolean), encontrado '${t.value}'`);
  }

  subroutine() {
    const isFunc = this.at('FUNCTION');
    const prod = isFunc
      ? 'Função → function id [( Parâmetros )] : Tipo ; Bloco'
      : 'Procedimento → procedure id [( Parâmetros )] ; Bloco';
    return this.rule(isFunc ? 'Função' : 'Procedimento', prod, () => {
      this.next();
      const id = this.expect('ID', 'nome da sub-rotina');
      const params = [];
      if (this.accept('(')) {
        this.rule('Parâmetros', 'Parâmetros → [var] Lista : Tipo {; [var] Lista : Tipo}', () => {
          do {
            const byRef = !!this.accept('VAR');
            const ids = [];
            do { ids.push(this.expect('ID', 'nome do parâmetro')); } while (this.accept(','));
            this.expect(':');
            const type = this.typeName();
            for (const p of ids) params.push({ name: p.value, varType: type, byRef, line: p.line });
          } while (this.accept(';'));
          this.expect(')');
        });
      }
      let retType = null;
      if (isFunc) { this.expect(':', "':' e o tipo de retorno"); retType = this.typeName(); }
      this.expect(';', "';'");
      const b = this.blockDecl();
      return this.node('FuncDecl', id, {
        name: id.value, params, retType, body: [...b.vars, ...b.body], funcs: b.funcs, labels: b.labels, pascalFunc: isFunc,
      });
    });
  }

  compound() {
    return this.rule('Composto', 'Composto → begin Comando {; Comando} end', () => {
      this.expect('BEGIN', "'begin'");
      const body = this.stmtList(['END']);
      this.expect('END', "'end'");
      return body;
    });
  }

  stmtList(enders) {
    const body = [];
    body.push(...this.stmt());
    while (this.accept(';')) body.push(...this.stmt());
    if (!enders.some((e) => this.at(e))) {
      this.error(`Esperado ';' ou '${enders[0].toLowerCase()}', encontrado '${this.tok.value}'`);
    }
    return body;
  }

  stmt() {
    const t = this.tok;
    if (t.type === 'NUM' && this.at(':', 1)) {
      return this.rule('Comando', 'Comando → número : Comando', () => {
        this.next(); this.next();
        return [this.node('LabelStmt', t, { label: String(t.value) }), ...this.stmt()];
      });
    }
    switch (t.type) {
      case 'BEGIN': return [this.node('Block', t, { body: this.compound() })];
      case 'IF': return [this.rule('Se', 'Se → if Expr then Comando [else Comando]', () => {
        this.next();
        const cond = this.expr();
        this.expect('THEN', "'then'");
        const then = this.stmt();
        let els = null;
        if (this.accept('ELSE')) els = this.stmt();
        return this.node('If', t, { cond, then, else: els });
      })];
      case 'WHILE': return [this.rule('Enquanto', 'Enquanto → while Expr do Comando', () => {
        this.next();
        const cond = this.expr();
        this.expect('DO', "'do'");
        return this.node('While', t, { cond, body: this.stmt() });
      })];
      case 'REPEAT': return [this.rule('Repita', 'Repita → repeat Comando {; Comando} until Expr', () => {
        this.next();
        const body = this.stmtList(['UNTIL']);
        this.expect('UNTIL');
        const cond = this.expr();
        return this.node('DoWhile', t, { body, cond: this.node('Un', t, { op: '!', expr: cond, src: 'not' }) });
      })];
      case 'FOR': return [this.rule('Para', 'Para → for id := Expr (to | downto) Expr do Comando', () => {
        this.next();
        const id = this.expect('ID');
        this.expect(':=');
        const from = this.expr();
        const down = !!this.accept('DOWNTO');
        if (!down) this.expect('TO', "'to' ou 'downto'");
        const to = this.expr();
        this.expect('DO', "'do'");
        const body = this.stmt();
        const v = () => this.node('Var', id, { name: id.value });
        return this.node('For', t, {
          init: [this.node('Assign', id, { name: id.value, expr: from })],
          cond: this.node('Bin', t, { op: down ? '>=' : '<=', left: v(), right: to, src: down ? '>=' : '<=' }),
          step: [this.node('Assign', id, { name: id.value, expr: this.node('Bin', t, { op: down ? '-' : '+', left: v(), right: this.node('Num', t, { value: 1 }), src: '+' }) })],
          body,
        });
      })];
      case 'GOTO': return [this.rule('Desvio', 'Desvio → goto número', () => {
        this.next();
        return this.node('Goto', t, { label: String(this.expect('NUM', 'número do rótulo').value) });
      })];
      case 'WRITE': case 'WRITELN': return [this.rule('Escrita', 'Escrita → write[ln] [( Expr {, Expr} )]', () => {
        this.next();
        const items = [];
        if (this.accept('(')) {
          do {
            if (items.length) items.push({ str: ' ' });
            const e = this.expr();
            items.push(e.type === 'Str' ? { str: e.value } : { expr: e });
          } while (this.accept(','));
          this.expect(')');
        }
        return this.node('Print', t, { items, newline: true, pascalWriteln: t.type === 'WRITELN' });
      })];
      case 'READ': case 'READLN': return this.rule('Leitura', 'Leitura → read ( id {, id} )', () => {
        this.next();
        const out = [];
        if (this.accept('(')) {
          do {
            const id = this.expect('ID', 'variável');
            out.push(this.node('Assign', id, { name: id.value, expr: this.node('ReadInt', id, {}) }));
          } while (this.accept(','));
          this.expect(')');
        }
        return out;
      });
      case 'ID': {
        if (this.at(':=', 1)) {
          return [this.rule('Atribuição', 'Atribuição → id := Expr', () => {
            const id = this.next(); this.next();
            return this.node('Assign', id, { name: id.value, expr: this.expr() });
          })];
        }
        return [this.rule('ChamadaProc', 'ChamadaProc → id [( Expr {, Expr} )]', () => {
          if (this.at('(', 1)) return this.node('ExprStmt', t, { expr: this.call() });
          this.next();
          return this.node('ExprStmt', t, { expr: this.node('Call', t, { name: t.value, args: [] }) });
        })];
      }
    }
    // comando vazio (permitido em Pascal, ex.: "begin end" ou ";" sobrando)
    return [];
  }

  primary() {
    const t = this.tok;
    // em Pascal, uma função sem parâmetros é chamada só pelo nome; o
    // analisador semântico decide se "id" é variável ou chamada.
    return super.primary();
  }
}

export const Pascal = {
  id: 'pascal', name: 'Pascal', ext: 'pas',
  lex: {
    rules: [R.ws, { name: 'comentário { }', re: '\\{[^}]*\\}', skip: true }, { name: 'comentário (* *)', re: '\\(\\*[\\s\\S]*?\\*\\)', skip: true },
      R.slComment, R.id, R.num, R.pasStr, R.op(OPS)],
    keywords: {
      program: 'PROGRAM', var: 'VAR', begin: 'BEGIN', end: 'END', if: 'IF', then: 'THEN', else: 'ELSE', while: 'WHILE', do: 'DO',
      goto: 'GOTO', label: 'LABEL', procedure: 'PROCEDURE', function: 'FUNCTION', integer: 'INTEGER', boolean: 'BOOLEAN',
      div: 'DIV', mod: 'MOD', and: 'AND', or: 'OR', not: 'NOT', write: 'WRITE', writeln: 'WRITELN', read: 'READ', readln: 'READLN',
      true: 'TRUE', false: 'FALSE', for: 'FOR', to: 'TO', downto: 'DOWNTO', repeat: 'REPEAT', until: 'UNTIL',
    },
    caseInsensitive: true,
  },
  // Mesma precedência do trabalho original: relacionais < (+ - or) < (* div and) < not
  exprLevels: [
    { name: 'Expressão', ops: { '=': '==', '<>': '!=', '<': '<', '<=': '<=', '>': '>', '>=': '>=' }, nonassoc: true },
    { name: 'ExprSimples', ops: { '+': '+', '-': '-', OR: '||' } },
    { name: 'Termo', ops: { '*': '*', DIV: '/', MOD: '%', AND: '&&', '/': '/' } },
  ],
  unary: { NOT: '!', '-': '-', '+': '+' },
  tokName: (k) => ({ OR: 'or', AND: 'and', DIV: 'div', MOD: 'mod' }[k] ?? k),
  strictTypes: true, shortCircuit: false, implicitCalls: true, caseInsensitive: true,
  boolNames: ['FALSE', 'TRUE'],
  parse(tokens) { const p = new PascalParser(tokens, this); return { ast: p.program(), trace: p.trace }; },
};
