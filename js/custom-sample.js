// Gera um programa de exemplo escrito com as palavras da linguagem do usuário
export function customSample(c) {
  const w = (k) => c.palavras[k] || '';
  const A = c.atribuicao;
  const T = c.terminador === ';' ? ';' : '';
  const cm = c.comentario ? (t) => `${c.comentario} ${t}` : () => null;
  const style = c.blocos;
  const lines = [];
  const out = (ind, s) => { if (s != null) lines.push('    '.repeat(ind) + s); };
  // abre um bloco depois do cabeçalho; devolve função que fecha
  const open = (ind, head) => {
    if (style === 'chaves') { out(ind, `${head} {`); return () => out(ind, '}'); }
    if (style === 'inicio-fim') { out(ind, head); out(ind, w('begin')); return () => out(ind, `${w('end')}${T}`); }
    if (style === 'indentacao') { out(ind, `${head}:`); return () => {}; }
    out(ind, head); return () => out(ind, `${w('end')}${T}`);
  };
  const opt = (k) => (w(k) ? ' ' + w(k) : '');
  out(0, cm(`Programa de exemplo em ${c.nome}`));
  let close = open(0, `${w('func')} fat(n)`);
  if (style === 'fim') {
    out(1, `${w('if')} n <= 1${opt('then')}`);
    out(2, `${w('return')} 1${T}`);
    out(1, `${w('end')}${T}`);
  } else {
    const c2 = open(1, `${w('if')} n <= 1${opt('then')}`);
    out(2, `${w('return')} 1${T}`);
    c2();
  }
  out(1, `${w('return')} n * fat(n - 1)${T}`);
  close();
  out(0, '');
  out(0, `${w('var')} i${T}`);
  close = open(0, `${w('for')} i ${w('from') || A} 1 ${w('to')} 6${opt('do')}`);
  out(1, `${w('print')}("fatorial de", i, "=", fat(i))${T}`);
  close();
  out(0, '');
  out(0, cm('laço com condição composta'));
  out(0, `${w('var')} x ${A} 10${T}`);
  close = open(0, `${w('while')} x > 0 ${w('and')} ${w('not')} (x == 3)${opt('do')}`);
  out(1, `x ${A} x - 1${T}`);
  close();
  out(0, `${w('print')}("parou em", x)${T}`);
  return lines.join('\n') + '\n';
}
