// =====================================================================
//  "MINHA LINGUAGEM" — front-end configurável
// ---------------------------------------------------------------------
//  O usuário escolhe as palavras reservadas, o símbolo de atribuição,
//  o terminador de comandos, o estilo de bloco e o comentário. A partir
//  dessa especificação geramos (1) a tabela do analisador léxico e
//  (2) um parser descendente recursivo para a gramática correspondente.
//  É uma pequena versão do que ferramentas como Flex/Bison fazem.
// =====================================================================
import { R, escapeRe } from './lexer.js';
import { Parser } from './parser-base.js';

export const CONCEPTS = [
  ['var', 'declarar variável', true],
  ['if', 'se (if)', true],
  ['then', 'então (opcional)', false],
  ['else', 'senão (else)', true],
  ['while', 'enquanto (while)', true],
  ['do', 'faça (opcional)', false],
  ['for', 'para (for)', true],
  ['from', 'de (início do for)', false],
  ['to', 'até (fim do for)', true],
  ['func', 'função', true],
  ['return', 'retorne', true],
  ['print', 'escreva (print)', true],
  ['read', 'leia (read)', true],
  ['break', 'interrompa (break)', false],
  ['continue', 'continue', false],
  ['true', 'verdadeiro', true],
  ['false', 'falso', true],
  ['and', 'e lógico', true],
  ['or', 'ou lógico', true],
  ['not', 'não lógico', true],
  ['begin', 'início de bloco (estilo início/fim)', false],
  ['end', 'fim de bloco (estilos início/fim e fim)', false],
];

export const DEFAULT_CUSTOM = {
  nome: 'Portugol do Bacharel',
  extensao: 'por',
  blocos: 'fim',              // chaves | inicio-fim | indentacao | fim
  terminador: 'nova-linha',   // ; | nova-linha
  atribuicao: '<-',
  comentario: '//',
  maiusculas: false,          // diferenciar maiúsculas de minúsculas nas palavras?
  palavras: {
    var: 'var', if: 'se', then: 'entao', else: 'senao', while: 'enquanto', do: 'faca', for: 'para', from: 'de', to: 'ate',
    func: 'funcao', return: 'retorne', print: 'escreva', read: 'leia', break: 'pare', continue: 'continue',
    true: 'verdadeiro', false: 'falso', and: 'e', or: 'ou', not: 'nao', begin: 'inicio', end: 'fim',
  },
};

const BASE_OPS = ['==', '!=', '<>', '<=', '>=', '&&', '||', '+', '-', '*', '/', '%', '<', '>', '=', '!', '(', ')', '{', '}', ',', ':', ';'];

export function validateCustom(cfg) {
  const errs = [];
  const w = cfg.palavras || {};
  const isId = (s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s);
  const seen = new Map();
  for (const [k, , req] of CONCEPTS) {
    const v = (w[k] || '').trim();
    const needed = req || (k === 'end' && (cfg.blocos === 'fim' || cfg.blocos === 'inicio-fim')) || (k === 'begin' && cfg.blocos === 'inicio-fim');
    if (!v) { if (needed) errs.push(`A palavra para "${k}" é obrigatória`); continue; }
    if (!isId(v)) errs.push(`"${v}" (${k}) deve ser uma palavra: letras, dígitos e _`);
    const key = cfg.maiusculas ? v : v.toLowerCase();
    if (seen.has(key)) errs.push(`"${v}" foi usada para "${seen.get(key)}" e "${k}"`);
    seen.set(key, k);
  }
  if (!cfg.atribuicao) errs.push('Defina o símbolo de atribuição');
  if (!['chaves', 'inicio-fim', 'indentacao', 'fim'].includes(cfg.blocos)) errs.push('Estilo de bloco inválido');
  if (cfg.blocos === 'indentacao' && cfg.terminador !== 'nova-linha') errs.push('Blocos por indentação exigem terminador "nova-linha"');
  return errs;
}

class CustomParser extends Parser {
  get cfg() { return this.lang.cfg; }
  W(k) { return this.cfg.palavras[k]; }

  term() {
    if (this.cfg.terminador === ';') { this.expect(';', "';'"); this.skipNewlines(); return; }
    if (this.atAny('EOF', 'DEDENT', '}', 'END', 'ELSE')) return;
    this.expect('NEWLINE', 'fim de linha');
    this.skipNewlines();
  }

  program() {
    return this.rule('Programa', 'Programa → { Função | Comando }', () => {
      const prog = this.node('Program', this.tok, { funcs: [], globals: [], body: [] });
      this.skipNewlines();
      while (!this.at('EOF')) {
        if (this.at('FUNC')) prog.funcs.push(this.func());
        else prog.body.push(...this.stmt());
        this.skipNewlines();
      }
      return prog;
    });
  }

  func() {
    return this.rule('Função', `Função → ${this.W('func')} id ( [id {, id}] ) Bloco`, () => {
      this.next();
      const id = this.expect('ID', 'nome da função');
      this.expect('(');
      const params = [];
      if (!this.at(')')) {
        do { const p = this.expect('ID'); params.push({ name: p.value, varType: null, byRef: false, line: p.line }); } while (this.accept(','));
      }
      this.expect(')');
      const body = this.block();
      if (this.cfg.blocos === 'fim') this.expect('END', `'${this.W('end')}'`);
      this.skipNewlines();
      return this.node('FuncDecl', id, { name: id.value, params, retType: 'auto', body, funcs: [] });
    });
  }

  /** Bloco conforme o estilo escolhido. No estilo "fim" o END é consumido por quem chamou. */
  block(enders = ['END']) {
    const style = this.cfg.blocos;
    const prods = {
      chaves: 'Bloco → { {Comando} }',
      'inicio-fim': `Bloco → ${this.W('begin')} {Comando} ${this.W('end')}`,
      indentacao: 'Bloco → : NEWLINE INDENT {Comando} DEDENT',
      fim: `Bloco → {Comando}   (até ${enders.map((e) => this.W(e.toLowerCase())).join(' ou ')})`,
    };
    return this.rule('Bloco', prods[style], () => {
      const body = [];
      if (style === 'chaves') {
        this.skipNewlines(); this.expect('{'); this.skipNewlines();
        while (!this.at('}') && !this.at('EOF')) { body.push(...this.stmt()); this.skipNewlines(); }
        this.expect('}', "'}'");
      } else if (style === 'inicio-fim') {
        this.skipNewlines(); this.expect('BEGIN', `'${this.W('begin')}'`); this.skipNewlines();
        while (!this.at('END') && !this.at('EOF')) { body.push(...this.stmt()); this.skipNewlines(); }
        this.expect('END', `'${this.W('end')}'`);
      } else if (style === 'indentacao') {
        this.expect(':', "':'"); this.expect('NEWLINE', 'fim de linha'); this.skipNewlines();
        this.expect('INDENT', 'bloco indentado');
        while (!this.at('DEDENT') && !this.at('EOF')) { body.push(...this.stmt()); this.skipNewlines(); }
        this.expect('DEDENT');
      } else {
        this.skipNewlines();
        while (!enders.some((e) => this.at(e)) && !this.at('EOF')) { body.push(...this.stmt()); this.skipNewlines(); }
      }
      return body;
    });
  }

  endBlockTerm() {
    // depois de um bloco com chaves/início-fim/fim, aceita um terminador opcional
    if (this.cfg.terminador === ';') this.accept(';');
    this.skipNewlines();
  }

  stmt() {
    const t = this.tok;
    const W = (k) => this.W(k);
    switch (t.type) {
      case 'VAR': return [this.rule('Declaração', `Declaração → ${W('var')} id [${this.cfg.atribuicao} Expr]`, () => {
        this.next();
        const id = this.expect('ID', 'nome da variável');
        const init = this.accept('ASSIGN') ? this.expr() : null;
        this.term();
        return this.node('VarDecl', id, { name: id.value, varType: null, init });
      })];
      case 'IF': return [this.rule('Se', `Se → ${W('if')} Expr ${W('then') || ''} Bloco [${W('else')} Bloco]${this.cfg.blocos === 'fim' ? ' ' + W('end') : ''}`, () => {
        this.next();
        const cond = this.expr();
        if (W('then')) this.accept('THEN');
        const then = this.block(['END', 'ELSE']);
        let els = null;
        if (this.cfg.blocos !== 'fim') {
          const save = this.p; this.skipNewlines();
          if (this.accept('ELSE')) els = this.at('IF') ? this.stmt() : this.block(); else this.p = save;
        } else if (this.accept('ELSE')) els = this.block(['END']);
        if (this.cfg.blocos === 'fim') this.expect('END', `'${W('end')}'`);
        this.endBlockTerm();
        return this.node('If', t, { cond, then, else: els });
      })];
      case 'WHILE': return [this.rule('Enquanto', `Enquanto → ${W('while')} Expr ${W('do') || ''} Bloco`, () => {
        this.next();
        const cond = this.expr();
        if (W('do')) this.accept('DO');
        const body = this.block();
        if (this.cfg.blocos === 'fim') this.expect('END', `'${W('end')}'`);
        this.endBlockTerm();
        return this.node('While', t, { cond, body });
      })];
      case 'FOR': return [this.rule('Para', `Para → ${W('for')} id ${W('from') || this.cfg.atribuicao} Expr ${W('to')} Expr ${W('do') || ''} Bloco`, () => {
        this.next();
        const id = this.expect('ID', 'variável do laço');
        if (W('from')) { if (!this.accept('FROM')) this.expect('ASSIGN', `'${W('from')}'`); } else this.expect('ASSIGN', `'${this.cfg.atribuicao}'`);
        const from = this.expr();
        this.expect('TO', `'${W('to')}'`);
        const to = this.expr();
        if (W('do')) this.accept('DO');
        const body = this.block();
        if (this.cfg.blocos === 'fim') this.expect('END', `'${W('end')}'`);
        this.endBlockTerm();
        const v = () => this.node('Var', id, { name: id.value });
        return this.node('For', t, {
          init: [this.node('Assign', id, { name: id.value, expr: from })],
          cond: this.node('Bin', t, { op: '<=', left: v(), right: to, src: '<=' }),
          step: [this.node('Assign', id, { name: id.value, expr: this.node('Bin', t, { op: '+', left: v(), right: this.node('Num', t, { value: 1 }), src: '+' }) })],
          body,
        });
      })];
      case 'RETURN': return [this.rule('Retorno', `Retorno → ${W('return')} [Expr]`, () => {
        this.next();
        const e = this.atAny('NEWLINE', ';', 'EOF', 'END', 'DEDENT', '}') ? null : this.expr();
        this.term();
        return this.node('Return', t, { expr: e });
      })];
      case 'BREAK': case 'CONTINUE': this.next(); this.term(); return [this.node(t.type === 'BREAK' ? 'Break' : 'Continue', t, {})];
      case 'PRINT': return [this.rule('Escrita', `Escrita → ${W('print')} ( Expr {, Expr} )`, () => {
        this.next(); this.expect('(');
        const items = [];
        if (!this.at(')')) {
          do {
            if (items.length) items.push({ str: ' ' });
            items.push(...this.flattenPrint(this.expr()));
          } while (this.accept(','));
        }
        this.expect(')'); this.term();
        return this.node('Print', t, { items, newline: true });
      })];
      case 'READ': return this.rule('Leitura', `Leitura → ${W('read')} ( id {, id} )`, () => {
        this.next(); this.expect('(');
        const out = [];
        do {
          const id = this.expect('ID');
          out.push(this.node('Assign', id, { name: id.value, expr: this.node('ReadInt', id, {}) }));
        } while (this.accept(','));
        this.expect(')'); this.term();
        return out;
      });
      case 'FUNC': { const f = this.func(); return [this.node('NestedFunc', f, { func: f })]; }
      case 'ID':
        if (this.at('ASSIGN', 1)) {
          return [this.rule('Atribuição', `Atribuição → id ${this.cfg.atribuicao} Expr`, () => {
            const id = this.next(); this.next();
            const e = this.expr(); this.term();
            return this.node('Assign', id, { name: id.value, expr: e });
          })];
        }
        if (this.at('(', 1)) {
          return [this.rule('Comando', 'Comando → Chamada', () => {
            const c = this.call(); this.term();
            return this.node('ExprStmt', t, { expr: c });
          })];
        }
    }
    if (t.type === ';' && this.cfg.terminador === ';') { this.next(); return []; }
    this.error(`Comando inválido começando em '${t.value}'`);
  }
}

export function makeCustomLanguage(cfg) {
  const w = cfg.palavras;
  const keywords = {};
  for (const [k] of CONCEPTS) if (w[k]) keywords[w[k].trim()] = k.toUpperCase();
  const assign = cfg.atribuicao.trim();
  const rules = [R.ws];
  if (cfg.comentario) rules.push({ name: `comentário ${cfg.comentario}`, re: escapeRe(cfg.comentario) + '[^\\n]*', skip: true });
  if (/^[A-Za-z_]\w*$/.test(assign)) keywords[assign] = 'ASSIGN';
  else rules.push({ name: 'atribuição', re: escapeRe(assign), type: 'ASSIGN', kind: 'atribuição' });
  rules.push(R.id, R.num, R.dstr, R.op(BASE_OPS.filter((o) => o !== assign)));

  const eqOps = { '==': '==', '!=': '!=', '<>': '!=' };
  if (assign !== '=') eqOps['='] = '==';
  return {
    id: 'custom', name: cfg.nome || 'Minha linguagem', ext: cfg.extensao || 'txt', custom: true, cfg,
    lex: {
      rules, keywords, caseInsensitive: !cfg.maiusculas,
      indent: cfg.blocos === 'indentacao', newlines: cfg.terminador === 'nova-linha', lineComment: cfg.comentario,
    },
    exprLevels: [
      { name: 'ExprOu', ops: { OR: '||', '||': '||' } },
      { name: 'ExprE', ops: { AND: '&&', '&&': '&&' } },
      { name: 'Comparação', ops: { ...eqOps, '<': '<', '<=': '<=', '>': '>', '>=': '>=' }, nonassoc: true },
      { name: 'ExprAditiva', ops: { '+': '+', '-': '-' } },
      { name: 'ExprMultiplicativa', ops: { '*': '*', '/': '/', '%': '%' } },
    ],
    unary: { NOT: '!', '!': '!', '-': '-', '+': '+' },
    tokName: (k) => ({ OR: w.or, AND: w.and }[k] ?? k),
    strictTypes: false, dynamic: true, shortCircuit: true,
    boolNames: [w.false || 'falso', w.true || 'verdadeiro'],
    parse(tokens) { const p = new CustomParser(tokens, this); return { ast: p.program(), trace: p.trace }; },
  };
}
