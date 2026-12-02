// =====================================================================
//  ANALISADOR LÉXICO (scanner) dirigido por tabela
// ---------------------------------------------------------------------
//  Assim como o Flex usado no trabalho original (rarot05-wepra05_lex.l),
//  o léxico é descrito por uma lista de expressões regulares. A cada
//  posição do texto tentamos todas as regras e ficamos com o MAIOR
//  casamento ("maximal munch"); em caso de empate vence a regra que
//  aparece primeiro na tabela.
// =====================================================================

export class CompileError extends Error {
  constructor(stage, msg, line = 0, col = 0) {
    super(msg);
    this.stage = stage;
    this.line = line;
    this.col = col;
  }
}

/**
 * spec = {
 *   rules: [{ name, re: RegExp-source, kind, skip?, type? }],
 *   keywords: { palavra: 'TIPO' },
 *   caseInsensitive: bool,      // palavras-chave sem diferenciar maiúsculas (Pascal)
 *   indent: bool,               // gera INDENT/DEDENT (Python)
 *   newlines: bool,             // gera NEWLINE como terminador de comando
 * }
 */
export function tokenize(src, spec) {
  const rules = spec.rules.map((r) => ({ ...r, rx: new RegExp(r.re, 'y') }));
  const kw = new Map();
  for (const [w, t] of Object.entries(spec.keywords || {})) {
    kw.set(spec.caseInsensitive ? w.toLowerCase() : w, t);
  }
  const tokens = [];
  let pos = 0, line = 1, col = 1;
  let depth = 0;                 // parênteses abertos (ignora quebras de linha dentro deles)
  const indentStack = [0];
  let atLineStart = true;

  const push = (type, value, kind, l, c, s, e) =>
    tokens.push({ type, value, kind, line: l, col: c, start: s, end: e });

  const lastType = () => (tokens.length ? tokens[tokens.length - 1].type : null);

  while (pos < src.length) {
    // ----- tratamento de indentação no início da linha (estilo Python)
    if (spec.indent && atLineStart) {
      atLineStart = false;
      let p = pos, width = 0;
      while (p < src.length && (src[p] === ' ' || src[p] === '\t')) {
        width += src[p] === '\t' ? 4 : 1; p++;
      }
      const rest = src.slice(p, src.indexOf('\n', p) === -1 ? src.length : src.indexOf('\n', p));
      const blank = rest.trim() === '' || (spec.lineComment && rest.trim().startsWith(spec.lineComment));
      if (!blank && depth === 0) {
        const top = indentStack[indentStack.length - 1];
        if (width > top) {
          indentStack.push(width);
          push('INDENT', '⇥', 'indentação', line, 1, pos, p);
        } else {
          while (width < indentStack[indentStack.length - 1]) {
            indentStack.pop();
            push('DEDENT', '⇤', 'indentação', line, 1, pos, p);
          }
          if (width !== indentStack[indentStack.length - 1]) {
            throw new CompileError('léxico', 'Indentação inconsistente', line, 1);
          }
        }
      }
      col += p - pos; pos = p;
      continue;
    }

    const ch = src[pos];
    if (ch === '\n') {
      if ((spec.indent || spec.newlines) && depth === 0 && tokens.length &&
          lastType() !== 'NEWLINE' && lastType() !== 'INDENT' && lastType() !== 'DEDENT') {
        push('NEWLINE', '↵', 'fim de linha', line, col, pos, pos + 1);
      }
      pos++; line++; col = 1; atLineStart = true;
      continue;
    }

    let best = null, bestLen = 0;
    for (const r of rules) {
      r.rx.lastIndex = pos;
      const m = r.rx.exec(src);
      if (m && m[0].length > bestLen) { best = r; bestLen = m[0].length; }
    }
    if (!best) {
      throw new CompileError('léxico', `Caractere inesperado '${ch}'`, line, col);
    }
    const text = src.substr(pos, bestLen);
    const startLine = line, startCol = col;
    // atualiza linha/coluna (comentários de bloco podem ter várias linhas)
    for (const c of text) { if (c === '\n') { line++; col = 1; } else col++; }
    const start = pos;
    pos += bestLen;

    if (best.skip) continue;

    if (best.kind === 'identificador') {
      const key = spec.caseInsensitive ? text.toLowerCase() : text;
      if (kw.has(key)) {
        push(kw.get(key), text, 'palavra reservada', startLine, startCol, start, pos);
        continue;
      }
      push('ID', text, 'identificador', startLine, startCol, start, pos);
      continue;
    }
    if (best.kind === 'número') {
      push('NUM', parseInt(text, 10), 'número', startLine, startCol, start, pos);
      continue;
    }
    if (best.kind === 'string') {
      const body = text.slice(1, -1)
        .replace(/\\n/g, '\n').replace(/\\t/g, '\t')
        .replace(/\\"/g, '"').replace(/\\'/g, "'").replace(/''/g, "'").replace(/\\\\/g, '\\');
      push('STR', body, 'string', startLine, startCol, start, pos);
      continue;
    }
    // operadores e delimitadores: o próprio texto é o tipo do token
    const type = best.type || text;
    // dentro de ( ) ou [ ] a quebra de linha não termina o comando
    if (type === '(' || type === '[') depth++;
    if (type === ')' || type === ']') depth = Math.max(0, depth - 1);
    push(type, text, best.kind || 'operador', startLine, startCol, start, pos);
  }

  if ((spec.indent || spec.newlines) && tokens.length && lastType() !== 'NEWLINE') {
    push('NEWLINE', '↵', 'fim de linha', line, col, pos, pos);
  }
  if (spec.indent) {
    while (indentStack.length > 1) {
      indentStack.pop();
      push('DEDENT', '⇤', 'indentação', line, col, pos, pos);
    }
  }
  push('EOF', '<fim>', 'fim de arquivo', line, col, pos, pos);
  return tokens;
}

// Regras léxicas comuns, reaproveitadas pelas linguagens.
export const R = {
  ws: { name: 'espaço', re: '[ \\t\\r]+', skip: true },
  id: { name: 'identificador', re: '[A-Za-z_][A-Za-z0-9_]*', kind: 'identificador' },
  num: { name: 'inteiro', re: '[0-9]+', kind: 'número' },
  dstr: { name: 'string', re: '"(?:[^"\\\\\\n]|\\\\.)*"', kind: 'string' },
  sstr: { name: "string ''", re: "'(?:[^'\\\\\\n]|\\\\.)*'", kind: 'string' },
  pasStr: { name: 'string', re: "'(?:[^'\\n]|'')*'", kind: 'string' },
  slComment: { name: 'comentário //', re: '//[^\\n]*', skip: true },
  mlComment: { name: 'comentário /* */', re: '/\\*[\\s\\S]*?\\*/', skip: true },
  hashComment: { name: 'comentário #', re: '#[^\\n]*', skip: true },
  op: (list, kind = 'operador') => ({
    name: kind,
    re: list.slice().sort((a, b) => b.length - a.length).map(escapeRe).join('|'),
    kind,
  }),
};

export function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}
