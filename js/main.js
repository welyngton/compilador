// =====================================================================
//  CompilaDOS — interface da IDE
// =====================================================================
import { LANGS, makeCustomLanguage, DEFAULT_CUSTOM } from './compiler/languages.js';
import { CONCEPTS, validateCustom } from './compiler/lang-custom.js';
import { tokenize } from './compiler/lexer.js';
import { compile } from './compiler/pipeline.js';
import { fmtIR } from './compiler/ir.js';
import { optimize } from './compiler/optimize.js';
import { run } from './compiler/interp.js';
import { EXAMPLES } from './examples.js';
import { customSample } from './custom-sample.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STORE = 'compilados:v1';

// ---------------------------------------------------------------------
//  Estado
// ---------------------------------------------------------------------
const state = {
  langId: 'c',
  codes: {},
  names: {},
  custom: structuredClone(DEFAULT_CUSTOM),
  stage: 'overview',
  sub: { ir: 'tac', asm: 'mips', syn: 'deriv', sem: 'sym' },
  optimize: false,
  auto: true,
  tacComments: true,
  stdin: '5 7 3 4',
  res: null,
  runRes: null,
  runErr: null,
};

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s) {
      Object.assign(state, {
        langId: s.langId || state.langId, codes: s.codes || {}, names: s.names || {},
        custom: s.custom || state.custom, optimize: !!s.optimize, auto: s.auto !== false,
        stdin: s.stdin ?? state.stdin, tacComments: s.tacComments !== false,
      });
    }
  } catch { /* armazenamento indisponível: segue com o padrão */ }
}
function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify({
      langId: state.langId, codes: state.codes, names: state.names, custom: state.custom,
      optimize: state.optimize, auto: state.auto, stdin: state.stdin, tacComments: state.tacComments,
    }));
  } catch { /* ignora */ }
}

let customLang = null;
function lang() {
  if (state.langId === 'custom') {
    if (!customLang) customLang = makeCustomLanguage(state.custom);
    return customLang;
  }
  return LANGS[state.langId];
}

// ---------------------------------------------------------------------
//  Etapas
// ---------------------------------------------------------------------
const STAGES = [
  { id: 'overview', name: 'Visão geral' },
  { id: 'lex', name: 'Léxico', err: 'léxico' },
  { id: 'syn', name: 'Sintático', err: 'sintático' },
  { id: 'ast', name: 'AST', err: 'sintático' },
  { id: 'sem', name: 'Semântico', err: 'semântico' },
  { id: 'ir', name: 'Intermediário', err: 'intermediário' },
  { id: 'asm', name: 'Assembly', err: 'geração' },
  { id: 'run', name: 'Execução' },
];
const ERR_ORDER = ['léxico', 'sintático', 'semântico', 'intermediário', 'otimização', 'geração'];

function stageStatus(st) {
  const r = state.res;
  if (!r || st.id === 'overview') return r ? 'done' : '';
  if (st.id === 'run') return state.runErr ? 'err' : state.runRes ? 'done' : '';
  if (!r.error) return 'done';
  const ei = ERR_ORDER.indexOf(r.error.stage);
  const si = ERR_ORDER.indexOf(st.err);
  if (si < ei) return 'done';
  if (si === ei) return 'err';
  return '';
}

function renderPipeline() {
  const el = $('#pipeline');
  el.innerHTML = STAGES.map((st, i) => {
    const s = stageStatus(st);
    return `${i ? '<span class="arrow" aria-hidden="true">→</span>' : ''}<button class="stage ${s} ${state.stage === st.id ? 'active' : ''}" role="tab" aria-selected="${state.stage === st.id}" data-stage="${st.id}"><span class="n">${i}</span> ${st.name}</button>`;
  }).join('');
}

$('#pipeline').addEventListener('click', (e) => {
  const b = e.target.closest('[data-stage]');
  if (b) { stopAnim(); setStage(b.dataset.stage); }
});

function setStage(id) {
  state.stage = id;
  renderPipeline();
  renderStage();
}

// ---------------------------------------------------------------------
//  Editor com realce de sintaxe (usando o próprio analisador léxico!)
// ---------------------------------------------------------------------
const src = $('#src'), hl = $('#hl'), gutter = $('#gutter');
let lineH = 22;
const bandHl = document.createElement('div');
const bandErr = document.createElement('div');
for (const [b, c] of [[bandErr, 'rgba(170,0,0,.55)'], [bandHl, 'rgba(0,170,170,.35)']]) {
  Object.assign(b.style, { position: 'absolute', left: 0, right: 0, background: c, pointerEvents: 'none', display: 'none' });
  $('.code-wrap').insertBefore(b, hl);
}
let hlLine = 0, errLine = 0;

function highlight() {
  const text = src.value;
  const L = lang();
  let html = '';
  try {
    const toks = tokenize(text, L.lex);
    let pos = 0;
    const gap = (a, b) => {
      if (b <= a) return '';
      const g = text.slice(a, b);
      return g.trim() ? `<span class="tk-cmt">${esc(g)}</span>` : esc(g);
    };
    for (const t of toks) {
      if (t.start < pos || t.end <= t.start) continue;
      html += gap(pos, t.start);
      const cls = t.kind === 'palavra reservada' ? 'kw' : t.kind === 'número' ? 'num' : t.kind === 'string' ? 'str' : t.kind === 'identificador' ? 'id' : 'op';
      html += `<span class="tk-${cls}">${esc(text.slice(t.start, t.end))}</span>`;
      pos = t.end;
    }
    html += gap(pos, text.length);
  } catch (e) {
    // erro léxico: realça até onde der e marca o resto
    html = esc(text);
  }
  hl.innerHTML = html + '\n ';
  const n = text.split('\n').length;
  let g = '';
  for (let i = 1; i <= n; i++) g += `<span${i === errLine ? ' class="err"' : i === hlLine ? ' class="hl"' : ''}>${i}</span>\n`;
  gutter.innerHTML = g;
  syncScroll();
}

function syncScroll() {
  hl.scrollTop = src.scrollTop; hl.scrollLeft = src.scrollLeft;
  gutter.scrollTop = src.scrollTop;
  placeBand(bandHl, hlLine); placeBand(bandErr, errLine);
}
function placeBand(b, line) {
  if (!line) { b.style.display = 'none'; return; }
  b.style.display = 'block';
  b.style.top = `${4 + (line - 1) * lineH - src.scrollTop}px`;
  b.style.height = `${lineH}px`;
}
function setHlLine(l) {
  if (hlLine === l) return;
  hlLine = l || 0;
  placeBand(bandHl, hlLine);
  gutter.querySelectorAll('.hl').forEach((x) => x.classList.remove('hl'));
  if (hlLine && gutter.children[hlLine - 1] && hlLine !== errLine) gutter.children[hlLine - 1].className = 'hl';
}

function gotoLine(line, col = 1, len = 0) {
  if (!line) return;
  const lines = src.value.split('\n');
  let off = 0;
  for (let i = 0; i < line - 1 && i < lines.length; i++) off += lines[i].length + 1;
  off += Math.max(0, col - 1);
  src.focus();
  src.setSelectionRange(off, off + len);
  const top = (line - 1) * lineH;
  if (top < src.scrollTop || top > src.scrollTop + src.clientHeight - lineH * 2) src.scrollTop = top - src.clientHeight / 3;
  setHlLine(line);
  syncScroll();
  focusWin('editorWin');
}

src.addEventListener('scroll', syncScroll);
let autoTimer = null;
src.addEventListener('input', () => {
  state.codes[state.langId] = src.value;
  errLine = 0;
  highlight();
  save();
  if (state.auto) { clearTimeout(autoTimer); autoTimer = setTimeout(() => doCompile({ quiet: true }), 450); }
});
src.addEventListener('keydown', (e) => {
  if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    document.execCommand('insertText', false, '    ');
  } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
    const before = src.value.slice(0, src.selectionStart);
    const cur = before.slice(before.lastIndexOf('\n') + 1);
    let ind = cur.match(/^[ \t]*/)[0];
    if (/[{:]\s*$/.test(cur) || /\b(begin|then|do|else|entao|faca|senao)\s*$/i.test(cur)) ind += '    ';
    e.preventDefault();
    document.execCommand('insertText', false, '\n' + ind);
  }
});
const onCursor = () => {
  const before = src.value.slice(0, src.selectionStart);
  const line = before.split('\n').length;
  const col = before.length - before.lastIndexOf('\n');
  $('#cursorPos').textContent = `${line}:${col}`;
  setHlLine(line);
  markListing(line);
};
src.addEventListener('keyup', onCursor);
src.addEventListener('click', onCursor);
src.addEventListener('focus', () => focusWin('editorWin'));

function focusWin(id) {
  for (const w of ['editorWin', 'stageWin', 'msgWin']) $('#' + w).classList.toggle('inactive', w !== id);
}
$('#stageWin').addEventListener('mousedown', () => focusWin('stageWin'));
$('#msgWin').addEventListener('mousedown', () => focusWin('msgWin'));

// ---------------------------------------------------------------------
//  Compilação
// ---------------------------------------------------------------------
function doCompile({ quiet = false } = {}) {
  const L = lang();
  const r = compile(src.value, L, { optimize: state.optimize });
  state.res = r;
  state.runRes = null; state.runErr = null;
  errLine = r.error ? r.error.line : 0;
  highlight();
  renderMessages(quiet);
  renderPipeline();
  renderStage();
  return r;
}

function renderMessages() {
  const r = state.res;
  const L = lang();
  const out = [];
  out.push(`<span class="m i">Compilando ${esc($('#fileName').textContent)} (${esc(L.name)})${state.optimize ? ' com -O' : ''}…</span>`);
  if (r.error) {
    for (const e of r.errors || [r.error]) {
      out.push(`<span class="m e" data-line="${e.line}" data-col="${e.col}">Erro ${e.stage}${e.line ? ` [linha ${e.line}${e.col ? ', col ' + e.col : ''}]` : ''}: ${esc(e.message)}</span>`);
    }
    if (r.internal) console.error(r.internal);
  }
  for (const w of r.warnings || []) out.push(`<span class="m w" data-line="${w.line}">Aviso${w.line ? ` [linha ${w.line}]` : ''}: ${esc(w.msg)}</span>`);
  if (!r.error) {
    const n = (k) => r.asm[k].filter((l) => /^\s{4}\S/.test(l.text) && !/^\s+[;#]/.test(l.text)).length;
    const tac = r.irFinal.funcs.reduce((a, f) => a + f.code.length, 0);
    out.push(`<span class="m ok">Sucesso em ${r.ms.toFixed(1)} ms: ${r.tokens.length} tokens → ${r.trace.length} regras aplicadas → ${r.sem.symbols.length} símbolos → ${tac} instruções TAC → MIPS ${n('mips')} · x86 ${n('x86')} · x64 ${n('x64')} instruções. Ctrl+F9 executa.</span>`);
  }
  $('#messages').innerHTML = out.join('');
  $('#msgWin').classList.toggle('big', !!r.error && (r.errors || []).length > 2);
}

$('#messages').addEventListener('click', (e) => {
  const m = e.target.closest('[data-line]');
  if (m && +m.dataset.line) gotoLine(+m.dataset.line, +m.dataset.col || 1);
});

function doRun() {
  let r = state.res;
  if (!r || r.lang !== lang() || state.dirty) r = doCompile();
  if (r.error) { addMsg('e', 'Corrija os erros de compilação antes de executar.'); return; }
  try {
    state.runRes = run(r.irFinal, state.stdin);
    state.runErr = null;
    addMsg('ok', `Programa terminou com código de saída ${state.runRes.exitCode} (${state.runRes.steps.toLocaleString('pt-BR')} instruções TAC executadas).`);
  } catch (e) {
    state.runRes = null; state.runErr = e.message;
    addMsg('e', 'Erro de execução: ' + e.message);
  }
  setStage('run');
}
function addMsg(cls, text) {
  $('#messages').insertAdjacentHTML('beforeend', `<span class="m ${cls}">${esc(text)}</span>`);
  $('#messages').scrollTop = 1e9;
}

// animação "passo a passo"
let anim = null;
function stopAnim() { if (anim) { clearTimeout(anim); anim = null; } }
function stepAnim() {
  stopAnim();
  const r = doCompile();
  const order = STAGES.filter((s) => s.id !== 'run').map((s) => s.id);
  let i = 0;
  const tick = () => {
    const id = order[i];
    setStage(id);
    const b = document.querySelector(`[data-stage="${id}"]`);
    b?.classList.add('pulse');
    if (stageStatus(STAGES.find((s) => s.id === id)) === 'err') { anim = null; return; }
    i++;
    if (i < order.length) anim = setTimeout(tick, 1400);
    else anim = setTimeout(() => { anim = null; if (!r.error) doRun(); }, 1400);
  };
  tick();
}

// ---------------------------------------------------------------------
//  Painéis de cada etapa
// ---------------------------------------------------------------------
const EXPLAIN = {
  overview: () => 'Um compilador traduz um programa de uma linguagem para outra em <b>etapas</b>. Clique em cada etapa acima (ou use F7 para vê-las em sequência) e acompanhe o que acontece com o seu código. As etapas de 1 a 4 formam o <b>front-end</b> (dependem da linguagem de origem); de 5 em diante, o <b>back-end</b> (depende da máquina de destino).',
  lex: () => 'O <b>analisador léxico</b> (scanner) lê o texto caractere a caractere e agrupa-os em <b>tokens</b>: palavras reservadas, identificadores, números, operadores. Espaços e comentários são descartados. Ele é descrito por expressões regulares, como no arquivo <code>.l</code> do Flex do trabalho original. Clique num token para vê-lo no código.',
  syn: () => 'O <b>analisador sintático</b> (parser) verifica se a sequência de tokens obedece à <b>gramática</b> da linguagem. Aqui ele é descendente recursivo: cada regra vira uma função. A <b>derivação</b> mostra, em ordem, cada regra aplicada; a indentação é a profundidade da recursão.',
  ast: () => 'A <b>árvore sintática abstrata</b> (AST) guarda só a estrutura que importa: parênteses, ponto e vírgula e palavras como <code>then</code> somem. Depois da análise semântica cada expressão ganha seu <b>tipo</b> (em verde). Clique num nó para ver o trecho do código.',
  sem: () => 'A <b>análise semântica</b> verifica o que a gramática não consegue: variáveis declaradas antes do uso, tipos compatíveis, número de argumentos, <code>break</code> fora de laço… Ela monta a <b>tabela de símbolos</b>, com o <b>nível léxico</b> de cada nome (subrotinas aninhadas acessam variáveis externas pelo encadeamento estático, como na MEPA).',
  ir: () => (state.sub.ir === 'mepa'
    ? 'A <b>MEPA</b> (Máquina de Execução para Pascal) era o código-alvo do trabalho original de 2011: uma máquina de pilha onde cada variável é endereçada por <code>(nível léxico, deslocamento)</code>. Expressões viram notação pós-fixa: <code>a+b*c</code> → <code>CRVL a; CRVL b; CRVL c; MULT; SOMA</code>.'
    : 'O <b>código intermediário de três endereços</b> (TAC) é independente de linguagem e de máquina: cada instrução tem no máximo um operador. Expressões são quebradas em <b>temporários</b> (t1, t2…) e comandos de controle viram <b>rótulos</b> e <b>desvios</b>. É aqui que acontecem as <b>otimizações</b>.'),
  asm: () => ({
    mips: 'A <b>geração de código</b> traduz o TAC para uma máquina real. No <b>MIPS</b> (RISC, 32 registradores) só <code>lw</code>/<code>sw</code> acessam a memória; as contas são feitas entre registradores. Copie o código e rode no simulador MARS ou SPIM. Passe o mouse numa linha para ver de onde ela veio.',
    x86: 'No <b>x86 32 bits</b> (CISC) os argumentos vão pela pilha (convenção cdecl), o resultado volta em <code>eax</code> e a divisão usa o par <code>edx:eax</code>. A E/S usa <code>printf</code>/<code>scanf</code> da biblioteca C. Monte com NASM.',
    x64: 'No <b>x86-64</b> os registradores têm 64 bits e os 6 primeiros argumentos vão em <code>rdi, rsi, rdx, rcx, r8, r9</code> (System V). Ponteiros (passagem por referência) ocupam 8 bytes. A pilha fica alinhada em 16 bytes antes de cada <code>call</code>.',
    side: 'Compare as três arquiteturas lado a lado: o mesmo TAC vira instruções diferentes. Repare como o MIPS precisa de mais instruções simples e o x86 usa operandos de memória e instruções mais complexas.',
  }[state.sub.asm]),
  run: () => 'O simulador executa o <b>código intermediário</b> numa máquina virtual com <b>registros de ativação</b> e <b>encadeamento estático</b> — o mesmo modelo de memória do assembly gerado (e da MEPA). Digite os valores de entrada (para <code>read</code>/<code>scanf</code>/<code>input</code>) separados por espaço.',
};

function renderStage() {
  const st = STAGES.find((s) => s.id === state.stage);
  $('#stageTitle').textContent = `${STAGES.indexOf(st)}: ${st.name}`;
  $('#stageHead').textContent = '';
  $('#stageTools').innerHTML = '';
  $('#subtabs').innerHTML = '';
  $('#explain').innerHTML = EXPLAIN[st.id]();
  const r = state.res;
  const panel = $('#panel');
  if (!r) { panel.innerHTML = '<p class="muted">Pressione F9 para compilar.</p>'; return; }
  const status = stageStatus(st);
  if (st.id !== 'overview' && st.id !== 'run' && status === '' && r.error) {
    panel.innerHTML = `<p class="bad">Esta etapa não foi alcançada: a compilação parou na etapa <b>${esc(r.error.stage)}</b>.</p><p>${esc(r.error.message)}</p>`;
    return;
  }
  ({ overview: pOverview, lex: pLex, syn: pSyn, ast: pAst, sem: pSem, ir: pIR, asm: pAsm, run: pRun })[st.id](panel, r);
}

function subtabs(key, items) {
  $('#subtabs').innerHTML = items.map(([id, label]) => `<button aria-selected="${state.sub[key] === id}" data-sub="${key}:${id}">${label}</button>`).join('');
}
$('#subtabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sub]');
  if (!b) return;
  const [k, v] = b.dataset.sub.split(':');
  state.sub[k] = v;
  renderStage();
});

function errBox(r) {
  if (!r.error) return '';
  return `<p class="bad">✗ ${esc(r.error.stage)}${r.error.line ? ` (linha ${r.error.line})` : ''}: ${esc(r.error.message)}</p>`;
}

// ---- 0. visão geral
function pOverview(panel, r) {
  const L = lang();
  const ok = (id) => stageStatus(STAGES.find((s) => s.id === id));
  const mark = (id) => ({ done: '<span class="good">✓</span>', err: '<span class="bad">✗</span>', '': '<span class="muted">·</span>' }[ok(id)]);
  const tac = r.irFinal ? r.irFinal.funcs.reduce((a, f) => a + f.code.length, 0) : '—';
  const cnt = (k) => (r.asm ? r.asm[k].filter((l) => /^\s{4}\S/.test(l.text)).length : '—');
  panel.innerHTML = `${errBox(r)}<pre class="listing">
  +------------------------+
  | código-fonte ${esc(L.name.slice(0, 10).padEnd(10))}|  ${src.value.split('\n').length} linhas
  +-----------+------------+
              |
              v  ${mark('lex')} <a href="#" data-go="lex">1 léxico</a>          ${r.tokens ? r.tokens.length + ' tokens' : ''}
              v  ${mark('syn')} <a href="#" data-go="syn">2 sintático</a>       ${r.trace ? r.trace.length + ' regras aplicadas' : ''}
              v  ${mark('ast')} <a href="#" data-go="ast">3 AST</a>             ${r.astPure ? countNodes(r.astPure) + ' nós' : ''}
              v  ${mark('sem')} <a href="#" data-go="sem">4 semântico</a>       ${r.sem ? r.sem.symbols.length + ' símbolos, ' + r.sem.warnings.length + ' aviso(s)' : ''}
  ====== front-end (^) ====== back-end (v) ======
              v  ${mark('ir')} <a href="#" data-go="ir">5 intermediário</a>   ${tac} instruções TAC${state.optimize ? ' (otimizado)' : ''}
              v  ${mark('asm')} <a href="#" data-go="asm">6 geração</a>
     +--------+---+-----------+-----------+
     v            v           v           v
   MIPS          x86         x64        MEPA
   ${String(cnt('mips')).padEnd(13)}${String(cnt('x86')).padEnd(12)}${String(cnt('x64')).padEnd(11)}${r.mepa ? r.mepa.filter((l) => !l.cls || l.cls === 'lbl').length : '—'}   instruções
</pre>
<p>Dica: as IDEs dos anos 90 compilavam tudo de uma vez só, sem mostrar nada; aqui separamos as fases para você ver cada uma. Experimente introduzir um erro (apague um <code>;</code>, use uma variável não declarada) e veja em qual etapa ele é detectado.</p>`;
}
function countNodes(n) {
  let c = 0;
  const walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.type) c++; Object.values(x).forEach(walk); } };
  walk(n);
  return c;
}
$('#panel').addEventListener('click', (e) => {
  const a = e.target.closest('[data-go]');
  if (a) { e.preventDefault(); setStage(a.dataset.go); }
});

// ---- 1. léxico
function pLex(panel, r) {
  const L = lang();
  subtabs('lex', [['tokens', 'Tokens'], ['spec', 'Especificação (regex)']]);
  if (!state.sub.lex) state.sub.lex = 'tokens';
  if (state.sub.lex === 'spec') {
    const rules = L.lex.rules.map((x) => `<tr><td>${esc(x.name)}</td><td class="c-str">/${esc(x.re)}/</td><td>${x.skip ? '<span class="muted">descartado</span>' : esc(x.kind || 'operador')}</td></tr>`).join('');
    const kws = Object.entries(L.lex.keywords).map(([w, t]) => `<span class="c-kw">${esc(w)}</span><span class="muted">→${esc(t)}</span>`).join('  ');
    panel.innerHTML = `<h3>Regras (em ordem de prioridade)</h3><table class="grid"><tr><th>Regra</th><th>Expressão regular</th><th>Categoria</th></tr>${rules}</table>
      <h3>Palavras reservadas</h3><p>${kws}</p>
      <p class="muted">Um identificador que coincide com uma palavra reservada vira o token dela${L.lex.caseInsensitive ? ' (sem diferenciar maiúsculas)' : ''}. ${L.lex.indent ? 'A indentação gera os tokens INDENT/DEDENT.' : ''}${L.lex.newlines ? ' A quebra de linha gera o token NEWLINE.' : ''}</p>`;
    return;
  }
  if (!r.tokens) { panel.innerHTML = errBox(r); return; }
  const cls = { 'palavra reservada': 'c-kw', identificador: 'c-id', número: 'c-num', string: 'c-str', indentação: 'c-ind', 'fim de linha': 'c-op' };
  const rows = r.tokens.map((t, i) => `<tr class="click" data-line="${t.line}" data-col="${t.col}" data-len="${t.end - t.start}"><td class="muted">${i + 1}</td><td class="${cls[t.kind] || 'c-op'}">${esc(typeof t.value === 'number' ? t.value : t.value)}</td><td>${esc(t.type)}</td><td class="muted">${esc(t.kind)}</td><td class="muted">${t.line}:${t.col}</td></tr>`);
  panel.innerHTML = `${errBox(r)}<table class="grid"><tr><th>#</th><th>Lexema</th><th>Token</th><th>Categoria</th><th>Lin:Col</th></tr>${rows.join('')}</table>`;
}

// ---- 2. sintático
function pSyn(panel, r) {
  subtabs('syn', [['deriv', 'Derivação'], ['gram', 'Gramática usada']]);
  if (!r.trace) { panel.innerHTML = errBox(r); return; }
  if (state.sub.syn === 'gram') {
    const prods = new Map();
    for (const t of r.trace) if (!prods.has(t.prod)) prods.set(t.prod, 0);
    for (const t of r.trace) prods.set(t.prod, prods.get(t.prod) + 1);
    const items = [...prods].map(([p, n]) => {
      const [lhs, rhs] = p.split('→');
      return `<span class="lhs">${esc(lhs)}</span>→<span class="used">${esc(rhs || '')}</span>  <span class="muted">(${n}×)</span>`;
    });
    panel.innerHTML = `${errBox(r)}<p class="muted">Produções da gramática (notação EBNF: [ ] opcional, { } repetição) usadas para reconhecer este programa:</p><div class="gram">${items.join('\n')}</div>`;
    return;
  }
  const max = 3000;
  const rows = r.trace.slice(0, max).map((t) => `<span class="r" data-line="${t.line}">${'| '.repeat(Math.min(t.depth, 40))}<span class="p">${esc(t.prod)}</span>  <span class="l">L${t.line}</span></span>`);
  panel.innerHTML = `${errBox(r)}<div class="deriv listing">${rows.join('')}${r.trace.length > max ? `<span class="muted">… mais ${r.trace.length - max} passos</span>` : ''}</div>`;
}

// ---- 3. AST
const collapsed = new Set();
function pAst(panel, r) {
  if (!r.ast) { panel.innerHTML = errBox(r); return; }
  const lines = [];
  let id = 0;
  const lab = (n) => {
    const ty = n.ty && n.ty !== 'void' ? ` <span class="ty">: ${esc(n.ty)}</span>` : '';
    const ln = n.line ? ` <span class="ln">L${n.line}</span>` : '';
    const T = (t, v = '') => `<span class="t">${t}</span>${v !== '' ? ' <span class="v">' + esc(v) + '</span>' : ''}${ty}${ln}`;
    switch (n.type) {
      case 'Program': return T('Programa', n.name || '');
      case 'FuncDecl': return T(n.retType && n.retType !== 'auto' ? 'Função' : n.pascalFunc === false ? 'Procedimento' : 'Função', `${n.name}(${n.params.map((p) => (p.byRef ? 'var ' : '') + p.name + (p.varType ? ': ' + p.varType : '')).join(', ')})${n.retType && n.retType !== 'auto' ? ' : ' + n.retType : ''}`);
      case 'VarDecl': return T('Declaração', `${n.name}${n.varType ? ' : ' + n.varType : ''}`);
      case 'Assign': return T('Atribuição', `${n.name} :=`);
      case 'If': return T('Se');
      case 'While': return T('Enquanto');
      case 'DoWhile': return T('Repita…até');
      case 'For': return T('Para');
      case 'Return': return T('Retorne');
      case 'Print': return T('Escreva', n.newline ? '(com \\n)' : '');
      case 'ExprStmt': return T('Comando-chamada');
      case 'Block': return T('Bloco');
      case 'Break': return T('Interrompa (break)');
      case 'Continue': return T('Continue');
      case 'Goto': return T('Desvio goto', n.label);
      case 'LabelStmt': return T('Rótulo', n.label + ':');
      case 'Global': case 'Nonlocal': return T(n.type.toLowerCase(), n.names.join(', '));
      case 'Num': return T('Num', n.value);
      case 'Bool': return T('Bool', n.value ? 'verdadeiro' : 'falso');
      case 'Str': return T('Texto', JSON.stringify(n.value));
      case 'Var': return T('Var', n.name);
      case 'Ref': return T('Referência', '&' + n.sym?.name);
      case 'AddrOf': return T('Endereço', '&' + n.name);
      case 'Bin': return T('Operação', n.src || n.op);
      case 'Un': return T('Operação unária', n.src || n.op);
      case 'Call': return T('Chamada', n.name);
      case 'ReadInt': return T('Leitura');
      case 'group': return `<span class="muted">${esc(n.label)}</span>`;
      case 'str': return T('texto', JSON.stringify(n.value));
    }
    return T(n.type);
  };
  const G = (label, list) => (list && list.length ? { type: 'group', label, kids: list } : null);
  const kids = (n) => {
    switch (n.type) {
      case 'Program': return [G('globais', n.globals), G('sub-rotinas', n.funcs), G('corpo', n.body)].filter(Boolean);
      case 'FuncDecl': return [G('sub-rotinas internas', n.funcs), G('corpo', n.body)].filter(Boolean);
      case 'VarDecl': return n.init ? [n.init] : [];
      case 'Assign': return [n.expr];
      case 'If': return [G('condição', [n.cond]), G('então', n.then), G('senão', n.else)].filter(Boolean);
      case 'While': return [G('condição', [n.cond]), G('faça', Array.isArray(n.body) ? n.body : [n.body])].filter(Boolean);
      case 'DoWhile': return [G('faça', Array.isArray(n.body) ? n.body : [n.body]), G('enquanto', [n.cond])].filter(Boolean);
      case 'For': return [G('início', n.init), G('condição', n.cond ? [n.cond] : []), G('passo', n.step), G('corpo', Array.isArray(n.body) ? n.body : [n.body])].filter(Boolean);
      case 'Return': return n.expr ? [n.expr] : [];
      case 'Print': return n.items.map((it) => (it.expr ? it.expr : { type: 'str', value: it.str }));
      case 'ExprStmt': return [n.expr];
      case 'Block': return n.body;
      case 'NestedFunc': return kids(n.func);
      case 'Bin': return [n.left, n.right];
      case 'Un': return [n.expr];
      case 'Call': return n.args;
      case 'group': return n.kids;
    }
    return [];
  };
  const walk = (n, prefix, last, path, root) => {
    if (n.type === 'NestedFunc') n = n.func;
    const ks = kids(n);
    const key = path;
    const isCol = collapsed.has(key);
    const tw = root ? '' : prefix + (last ? '`-- ' : '|-- ');
    const tog = ks.length ? `<span class="tog">${isCol ? '[+]' : '[-]'}</span> ` : '';
    lines.push(`<div class="node" data-key="${esc(key)}" data-line="${n.line || ''}"><span class="tw">${esc(tw)}</span>${tog}<span class="lab">${lab(n)}</span></div>`);
    id++;
    if (isCol) return;
    const np = root ? '' : prefix + (last ? '    ' : '|   ');
    ks.forEach((k, i) => walk(k, np, i === ks.length - 1, `${path}.${i}`, false));
  };
  walk(r.ast, '', true, 'r', true);
  $('#stageTools').innerHTML = '<button class="btn gray" data-ast="all">expandir</button> <button class="btn gray" data-ast="none">recolher exprs</button>';
  panel.innerHTML = `${errBox(r)}<div class="tree">${lines.join('')}</div>`;
}
$('#stageTools').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ast]');
  if (b) {
    collapsed.clear();
    if (b.dataset.ast === 'none') document.querySelectorAll('.tree .node').forEach((n) => { if (/Atribuição|Comando-chamada|Retorne|Escreva|Declaração/.test(n.textContent) && n.querySelector('.tog')) collapsed.add(n.dataset.key); });
    renderStage();
  }
  const c = e.target.closest('[data-copy]');
  if (c) copyAsm();
  const d = e.target.closest('[data-dl]');
  if (d) saveAsm();
});

// ---- 4. semântico
function pSem(panel, r) {
  subtabs('sem', [['sym', 'Tabela de símbolos'], ['fn', 'Sub-rotinas'], ['chk', `Verificações (${(r.sem?.errors.length || 0) + (r.sem?.warnings.length || 0)})`]]);
  if (!r.sem) { panel.innerHTML = errBox(r); return; }
  const s = r.sem;
  if (state.sub.sem === 'fn') {
    const rows = s.funcs.map((f) => `<tr class="click" data-line="${f.node?.line || ''}"><td class="c-id">${esc(f.isMain && !f.userMain ? '(programa principal)' : f.name)}</td><td>${f.params.map((p) => (p.byRef ? '&amp;' : '') + esc(p.name) + ':' + esc(p.type)).join(', ')}</td><td>${esc(f.retType || '—')}</td><td>${f.level}</td><td>${f.locals.length}</td><td class="muted">${esc(f.label)}</td></tr>`);
    panel.innerHTML = `${errBox(r)}<table class="grid"><tr><th>Nome</th><th>Parâmetros</th><th>Retorno</th><th>Nível</th><th>Locais</th><th>Rótulo asm</th></tr>${rows.join('')}</table>`;
    return;
  }
  if (state.sub.sem === 'chk') {
    const items = [
      ...s.errors.map((e) => `<li class="bad click" data-line="${e.line}">linha ${e.line}: ${esc(e.message)}</li>`),
      ...s.warnings.map((w) => `<li class="warn click" data-line="${w.line}">linha ${w.line}: ${esc(w.msg)}</li>`),
    ];
    panel.innerHTML = `${items.length ? `<ul>${items.join('')}</ul>` : '<p class="good">✓ Nenhum problema encontrado.</p>'}
      <h3>O que foi verificado</h3><ul>
      <li>todo identificador usado foi declarado (e não declarado duas vezes no mesmo escopo)</li>
      <li>tipos das expressões: aritmética com inteiros, condições ${lang().strictTypes ? 'booleanas' : 'inteiras/booleanas'}, atribuições compatíveis</li>
      <li>chamadas com o número certo de argumentos; argumentos por referência são variáveis</li>
      <li>return compatível com o tipo da função; break/continue dentro de laços; rótulos de goto declarados</li></ul>`;
    return;
  }
  const kindName = { global: 'variável global', local: 'variável local', param: 'parâmetro', func: 'sub-rotina', retval: 'resultado da função' };
  const rows = s.symbols.map((y) => `<tr class="click" data-line="${y.line || ''}"><td class="c-id">${esc(y.name)}</td><td>${esc(kindName[y.kind] || y.kind)}</td><td>${esc(y.type === 'func' ? (y.fn.retType || 'procedimento') : y.type)}</td><td class="muted">${esc(y.kind === 'func' ? (y.fn.parent ? y.fn.parent.name : 'global') : y.owner || '')}</td><td>${y.kind === 'func' ? y.fn.level : y.level}</td><td>${y.kind === 'param' ? (y.byRef ? 'referência' : 'valor') : ''}</td><td class="muted">${y.line || ''}</td></tr>`);
  panel.innerHTML = `${errBox(r)}<table class="grid"><tr><th>Nome</th><th>Categoria</th><th>Tipo</th><th>Escopo</th><th>Nível</th><th>Passagem</th><th>Linha</th></tr>${rows.join('')}</table>`;
}

// ---- 5. intermediário
function listing(lines, numbered = true) {
  return `<div class="listing">${lines.map((l, i) => `<span class="ln ${l.cls || ''}"${l.line ? ` data-line="${l.line}"` : ''}>${numbered ? `<span class="no">${i + 1}</span>` : ''}${esc(l.text)}</span>`).join('')}</div>`;
}
function pIR(panel, r) {
  subtabs('ir', [['tac', 'Código de 3 endereços'], ['opt', 'Otimizado (-O)'], ['mepa', 'MEPA (trabalho original)']]);
  if (!r.ir) { panel.innerHTML = errBox(r); return; }
  if (state.sub.ir === 'mepa') {
    panel.innerHTML = listing(r.mepa);
    return;
  }
  if (state.sub.ir === 'opt') {
    const o = r.irFinal.optimized ? r.irFinal : optimize(r.ir);
    panel.innerHTML = `<p>Antes: <b>${o.stats.before}</b> instruções · depois: <b class="good">${o.stats.after}</b> (dobramento e propagação de constantes, simplificação algébrica, remoção de código morto e de desvios inúteis). ${state.optimize ? '<span class="good">O assembly está usando esta versão.</span>' : '<span class="muted">Ative Compilar ▸ Otimizar (-O) para gerar o assembly a partir dela.</span>'}</p>${listing(fmtIR(o))}`;
    return;
  }
  $('#stageTools').innerHTML = `<label class="chk"><input type="checkbox" id="optChk" ${state.optimize ? 'checked' : ''}> otimizar (-O)</label>`;
  $('#optChk').onchange = (e) => { setOpt(e.target.checked); };
  panel.innerHTML = listing(fmtIR(r.ir));
}

// ---- 6. assembly
function pAsm(panel, r) {
  subtabs('asm', [['mips', 'MIPS'], ['x86', 'x86 (32)'], ['x64', 'x86-64'], ['side', 'Lado a lado']]);
  if (!r.asm) { panel.innerHTML = errBox(r); return; }
  $('#stageTools').innerHTML = `<label class="chk"><input type="checkbox" id="tacChk" ${state.tacComments ? 'checked' : ''}> TAC como comentário</label>
    <label class="chk"><input type="checkbox" id="optChk2" ${state.optimize ? 'checked' : ''}> -O</label>
    ${state.sub.asm !== 'side' ? '<button class="btn" data-copy>copiar</button> <button class="btn" data-dl>baixar</button>' : ''}`;
  $('#tacChk').onchange = (e) => { state.tacComments = e.target.checked; save(); renderStage(); };
  $('#optChk2').onchange = (e) => setOpt(e.target.checked);
  const filt = (ls) => (state.tacComments ? ls : ls.filter((l) => l.cls !== 'tac'));
  if (state.sub.asm === 'side') {
    panel.innerHTML = `<div class="asm-cols">${['mips', 'x86', 'x64'].map((k) => `<div><h4>${{ mips: 'MIPS', x86: 'x86', x64: 'x86-64' }[k]}</h4>${listing(filt(r.asm[k]).filter((l) => l.cls !== 'cmt'), false)}</div>`).join('')}</div>`;
    return;
  }
  panel.innerHTML = listing(filt(r.asm[state.sub.asm]));
}
function asmText() {
  const r = state.res;
  if (!r?.asm) return '';
  const k = state.sub.asm === 'side' ? 'mips' : state.sub.asm;
  return r.asm[k].map((l) => l.text).join('\n') + '\n';
}
function copyAsm() {
  navigator.clipboard?.writeText(asmText()).then(() => addMsg('ok', 'Assembly copiado para a área de transferência.'), () => addMsg('w', 'Não foi possível copiar.'));
}
function saveAsm() {
  const k = state.sub.asm === 'side' ? 'mips' : state.sub.asm;
  download(baseName() + (k === 'mips' ? '.s' : `_${k}.asm`), asmText());
}

// ---- 7. execução
function pRun(panel) {
  panel.innerHTML = `<h3>Entrada (stdin)</h3>
    <textarea class="stdin" id="stdin" rows="2" spellcheck="false" aria-label="Entrada do programa">${esc(state.stdin)}</textarea>
    <p><button class="btn" id="runBtn">▶ Executar (Ctrl+F9)</button></p>
    <h3>Tela do usuário</h3>
    <div class="screen" id="screen">${screenHTML()}</div>
    ${state.runRes ? `<p class="muted">${state.runRes.steps.toLocaleString('pt-BR')} instruções TAC executadas · profundidade máxima de chamadas: ${state.runRes.maxDepth} · código de saída: ${state.runRes.exitCode}</p>` : ''}`;
  $('#stdin').oninput = (e) => { state.stdin = e.target.value; save(); };
  $('#runBtn').onclick = doRun;
}
function screenHTML() {
  const name = baseName().toUpperCase();
  let h = `<span class="prompt">C:\\COMPILA&gt; ${esc(name)}.EXE</span>\n`;
  if (state.runRes) h += esc(state.runRes.output);
  else if (state.runErr) h += `<span class="err">${esc(state.runErr)}</span>\n`;
  else h = '<span class="prompt">C:\\COMPILA&gt; </span><span class="cursor">_</span>';
  if (state.runRes || state.runErr) h += `\n<span class="prompt">C:\\COMPILA&gt; </span><span class="cursor">_</span>`;
  return h;
}

// mapeamento listagem ↔ código-fonte
$('#panel').addEventListener('mouseover', (e) => {
  const l = e.target.closest('[data-line]');
  if (l && +l.dataset.line) setHlLine(+l.dataset.line);
});
$('#panel').addEventListener('click', (e) => {
  const t = e.target.closest('.tree .node');
  if (t && e.target.closest('.tog')) {
    const k = t.dataset.key;
    collapsed.has(k) ? collapsed.delete(k) : collapsed.add(k);
    renderStage();
    return;
  }
  const l = e.target.closest('[data-line]');
  if (l && +l.dataset.line) {
    document.querySelectorAll('#panel tr.sel').forEach((x) => x.classList.remove('sel'));
    if (l.tagName === 'TR') l.classList.add('sel');
    gotoLine(+l.dataset.line, +l.dataset.col || 1, +l.dataset.len || 0);
  }
});
function markListing(line) {
  const ls = document.querySelectorAll('#panel .listing .ln');
  if (!ls.length) return;
  let first = null;
  ls.forEach((x) => { const on = +x.dataset.line === line; x.classList.toggle('hl', on); if (on && !first) first = x; });
  if (first) first.scrollIntoView({ block: 'nearest' });
}

function setOpt(v) {
  state.optimize = v;
  save();
  $('#optItem').classList.toggle('checked', v);
  doCompile();
}

// ---------------------------------------------------------------------
//  Linguagens, arquivos e exemplos
// ---------------------------------------------------------------------
const LANG_ORDER = ['js', 'python', 'java', 'pascal', 'c', 'custom'];
function langLabel(id) { return id === 'custom' ? state.custom.nome || 'Minha linguagem' : LANGS[id].name; }
function renderLangMenu() {
  $('#langMenu').innerHTML = LANG_ORDER.map((id) => `<button data-lang="${id}" class="${state.langId === id ? 'checked' : ''}">${esc(langLabel(id))}<span class="key">.${esc(id === 'custom' ? state.custom.extensao : LANGS[id].ext)}</span></button>`).join('')
    + '<hr><button data-act="designer">Criar/editar minha linguagem…</button>';
  $('#langPill').textContent = langLabel(state.langId);
}

function examplesFor(id) {
  if (id === 'custom') return [[`exemplo.${state.custom.extensao}`, customSample(state.custom)]];
  return EXAMPLES[id];
}

function setLang(id, { keepCode = false, init = false } = {}) {
  if (!init) state.codes[state.langId] = src.value;
  const prevCode = src.value;
  state.langId = id;
  customLang = null;
  if (keepCode) state.codes[id] = prevCode;
  if (state.codes[id] == null) {
    const [name, code] = examplesFor(id)[0];
    state.codes[id] = code; state.names[id] = name;
  }
  src.value = state.codes[id];
  setFileName(state.names[id] || `semnome.${lang().ext}`);
  renderLangMenu();
  save();
  errLine = 0; hlLine = 0;
  doCompile({ quiet: true });
}

function setFileName(n) {
  state.names[state.langId] = n;
  $('#fileName').textContent = n.toUpperCase();
}
function baseName() { return (state.names[state.langId] || 'programa').replace(/\.[^.]*$/, ''); }

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('#fileInput').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const text = await f.text();
  const ext = f.name.split('.').pop().toLowerCase();
  const byExt = { js: 'js', py: 'python', java: 'java', pas: 'pascal', p: 'pascal', c: 'c' };
  if (byExt[ext] && byExt[ext] !== state.langId) setLang(byExt[ext]);
  else if (ext === state.custom.extensao && state.langId !== 'custom') setLang('custom');
  src.value = text;
  state.codes[state.langId] = text;
  setFileName(f.name);
  save();
  doCompile();
  e.target.value = '';
});

// ---------------------------------------------------------------------
//  Diálogos
// ---------------------------------------------------------------------
function dialog(title, body, buttons = [['OK', null]]) {
  $('#dlgTitle').textContent = title;
  $('#dlgBody').innerHTML = body;
  $('#dlgFoot').innerHTML = '';
  for (const [label, fn, cls] of buttons) {
    const b = document.createElement('button');
    b.className = 'btn ' + (cls || '');
    b.textContent = label;
    b.onclick = () => { if (fn && fn() === false) return; closeDialog(); };
    $('#dlgFoot').appendChild(b);
  }
  $('#overlay').classList.add('open');
  setTimeout(() => ($('#dlgBody').querySelector('input,select,button') || $('#dlgFoot button'))?.focus(), 0);
}
function closeDialog() { $('#overlay').classList.remove('open'); }
$('#dlgClose').onclick = closeDialog;
$('#overlay').addEventListener('mousedown', (e) => { if (e.target.id === 'overlay') closeDialog(); });

function aboutDialog() {
  dialog('Sobre', `<div class="credits">
    <div class="big">CompilaDOS</div>
    <p>Simulador educativo de compilador · versão 1.0 · 100% no navegador</p>
    <h3>Trabalho original</h3>
    <p>Compilador de <b>Pascal Simplificado → MEPA</b> em Flex/Bison<br>
    <b>Rafael Rotelok</b> (rarot05) e <b>Welyngton Dal Prá</b> (wepra05)<br>
    Construção de Compiladores — Prof. <b>Eduardo J. Spinosa</b><br>
    Departamento de Informática, UFPR — 2011<br>
    Bacharelado em Ciência da Computação, turma 2005/2</p>
    <h3>Este simulador</h3>
    <p>Reescrito em JavaScript a partir daquele trabalho, ampliado com front-ends para<br>JavaScript, Python, Java, Pascal e C, uma linguagem configurável<br>e geração de código MIPS, x86 e x86-64.</p>
    <p>Visual inspirado nas IDEs em modo texto dos anos 90.<br>
    <a href="https://github.com/welyngton/compilador" target="_blank" rel="noopener">github.com/welyngton/compilador</a> · licença MIT</p>
  </div>`);
}

function howtoDialog() {
  dialog('Como funciona um compilador', `
  <pre>  fonte ─▶ [léxico] ─▶ tokens ─▶ [sintático] ─▶ AST ─▶ [semântico] ─▶ AST decorada
                                                                         │
     assembly ◀─ [geração] ◀─ TAC otimizado ◀─ [otimização] ◀─ TAC ◀─────┘</pre>
  <p><b>1. Léxico</b> — agrupa caracteres em tokens (<code>while</code>, <code>x</code>, <code>&lt;=</code>, <code>10</code>) usando expressões regulares.</p>
  <p><b>2. Sintático</b> — confere a ordem dos tokens contra a gramática e constrói a árvore.</p>
  <p><b>3. AST</b> — a árvore sintática abstrata: a estrutura do programa sem a "pontuação".</p>
  <p><b>4. Semântico</b> — tabela de símbolos, escopos, níveis léxicos e verificação de tipos.</p>
  <p><b>5. Intermediário</b> — código de três endereços, independente de máquina; aqui se otimiza.</p>
  <p><b>6. Geração</b> — tradução para MIPS, x86 e x86-64 (e MEPA, alvo do trabalho original): registros de ativação, convenções de chamada, elo estático.</p>
  <p><b>7. Execução</b> — uma máquina virtual roda o código intermediário.</p>
  <h3>Experimente</h3><ul>
  <li>Troque de linguagem no menu <b>Linguagem</b>: o back-end é o mesmo para todas!</li>
  <li>Crie a sua própria linguagem em <b>Linguagem ▸ Criar/editar minha linguagem</b>.</li>
  <li>Ative <b>Compilar ▸ Otimizar (-O)</b> e compare o TAC.</li>
  <li>Passe o mouse no assembly para ver a linha do código que o gerou.</li></ul>`);
}

function keysDialog() {
  dialog('Teclas de atalho', `<table class="grid">
  <tr><td>F1</td><td>ajuda</td></tr><tr><td>F2</td><td>salvar o código</td></tr><tr><td>F3</td><td>abrir arquivo</td></tr>
  <tr><td>F7</td><td>compilar passo a passo</td></tr><tr><td>F9</td><td>compilar</td></tr><tr><td>Ctrl+F9</td><td>executar</td></tr>
  <tr><td>Alt+A / C / E / L / U</td><td>abre os menus</td></tr><tr><td>Alt+1 … Alt+7</td><td>vai para a etapa</td></tr><tr><td>Esc</td><td>fecha menus e janelas</td></tr></table>`);
}

function examplesDialog() {
  const list = examplesFor(state.langId);
  const extra = state.langId === 'pascal' ? '<p>Os programas numerados (5, 7.1 … 8.12) são os testes do trabalho original de 2011. O 8.12 usa <code>goto</code> para fora de uma sub-rotina, que o simulador não suporta: bom exemplo de erro semântico.</p>' : '';
  dialog(`Exemplos — ${langLabel(state.langId)}`, `${extra}<div class="ex-list">${list.map(([n], i) => `<button data-ex="${i}">${esc(n)}</button>`).join('')}</div>`, [['Cancelar', null, 'gray']]);
  $('#dlgBody').querySelectorAll('[data-ex]').forEach((b) => {
    b.onclick = () => {
      const [n, code] = list[+b.dataset.ex];
      src.value = code; state.codes[state.langId] = code; setFileName(n); save(); closeDialog(); errLine = 0; doCompile();
    };
  });
}

// ---- editor de linguagem
function designerDialog() {
  const cfg = structuredClone(state.custom);
  const words = CONCEPTS.map(([k, desc]) => `<label><span>${esc(desc)}</span><input type="text" data-w="${k}" value="${esc(cfg.palavras[k] || '')}"></label>`).join('');
  dialog('Criar minha linguagem', `
    <p>Defina as palavras e a pontuação da sua linguagem. O simulador monta o analisador léxico e o sintático para ela, e todo o resto (semântico, TAC, MIPS, x86, x64) funciona igual!</p>
    <div class="form">
      <span>Nome</span><input type="text" id="cNome" value="${esc(cfg.nome)}">
      <span>Extensão</span><input type="text" id="cExt" value="${esc(cfg.extensao)}">
      <span>Blocos</span><select id="cBlocos">
        <option value="fim">palavra de fim (se … fim)</option>
        <option value="inicio-fim">início … fim (como Pascal)</option>
        <option value="chaves">chaves { } (como C)</option>
        <option value="indentacao">indentação com : (como Python)</option></select>
      <span>Terminador</span><select id="cTerm"><option value="nova-linha">quebra de linha</option><option value=";">ponto e vírgula ;</option></select>
      <span>Atribuição</span><input type="text" id="cAtrib" value="${esc(cfg.atribuicao)}">
      <span>Comentário</span><input type="text" id="cCom" value="${esc(cfg.comentario)}">
      <span>Maiúsculas</span><label class="chk"><input type="checkbox" id="cMai" ${cfg.maiusculas ? 'checked' : ''}> diferenciar maiúsculas nas palavras reservadas</label>
    </div>
    <h3>Palavras reservadas</h3>
    <div class="words">${words}</div>
    <h3>Gramática resultante</h3>
    <pre id="cBnf"></pre>
    <div class="errs" id="cErrs"></div>`,
  [['Aplicar e usar', () => applyDesigner(false)], ['Aplicar e carregar exemplo', () => applyDesigner(true)], ['Padrão', () => { state.custom = structuredClone(DEFAULT_CUSTOM); save(); designerDialog(); return false; }, 'gray'], ['Exportar', () => { download('minha-linguagem.json', JSON.stringify(readDesigner(), null, 2)); return false; }, 'gray'], ['Importar', () => { importLang(); return false; }, 'gray'], ['Cancelar', null, 'gray']]);
  $('#cBlocos').value = cfg.blocos;
  $('#cTerm').value = cfg.terminador;
  const upd = () => {
    const c = readDesigner();
    const errs = validateCustom(c);
    $('#cErrs').innerHTML = errs.map((x) => '✗ ' + esc(x)).join('<br>');
    $('#cBnf').textContent = bnf(c);
  };
  $('#dlgBody').addEventListener('input', upd);
  upd();
}
function readDesigner() {
  const c = { nome: $('#cNome').value.trim() || 'Minha linguagem', extensao: $('#cExt').value.trim().replace(/^\./, '') || 'txt', blocos: $('#cBlocos').value, terminador: $('#cTerm').value, atribuicao: $('#cAtrib').value.trim(), comentario: $('#cCom').value.trim(), maiusculas: $('#cMai').checked, palavras: {} };
  document.querySelectorAll('[data-w]').forEach((i) => { c.palavras[i.dataset.w] = i.value.trim(); });
  return c;
}
function applyDesigner(withSample) {
  const c = readDesigner();
  const errs = validateCustom(c);
  if (errs.length) { $('#cErrs').innerHTML = errs.map((x) => '✗ ' + esc(x)).join('<br>'); return false; }
  state.custom = c;
  customLang = null;
  if (withSample || state.codes.custom == null) { state.codes.custom = customSample(c); state.names.custom = `exemplo.${c.extensao}`; }
  if (state.langId !== 'custom') setLang('custom');
  else { src.value = state.codes.custom; setFileName(state.names.custom || `semnome.${c.extensao}`); renderLangMenu(); doCompile(); }
  save();
  return true;
}
function importLang() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    try {
      const c = JSON.parse(await inp.files[0].text());
      const errs = validateCustom({ ...DEFAULT_CUSTOM, ...c, palavras: { ...c.palavras } });
      if (errs.length) throw new Error(errs[0]);
      state.custom = { ...DEFAULT_CUSTOM, ...c };
      save(); designerDialog();
    } catch (e) { $('#cErrs').textContent = 'Arquivo inválido: ' + e.message; }
  };
  inp.click();
}
function bnf(c) {
  const w = (k) => c.palavras[k] || '';
  const T = c.terminador === ';' ? ';' : '⏎';
  const blk = {
    fim: `{Comando}`,
    'inicio-fim': `${w('begin')} {Comando} ${w('end')}`,
    chaves: '{ {Comando} }'.replace(/^\{ /, '"{" ').replace(/ \}$/, ' "}"'),
    indentacao: ': ⏎ INDENT {Comando} DEDENT',
  }[c.blocos];
  const end = c.blocos === 'fim' ? ` ${w('end')}` : '';
  return [
    'Programa   → { Função | Comando }',
    `Função     → ${w('func')} id ( [id {, id}] ) Bloco${end}`,
    `Bloco      → ${blk}`,
    `Comando    → ${w('var')} id [${c.atribuicao} Expr] ${T}`,
    `           | id ${c.atribuicao} Expr ${T}`,
    `           | ${w('if')} Expr ${w('then')} Bloco [${w('else')} Bloco]${end}`,
    `           | ${w('while')} Expr ${w('do')} Bloco${end}`,
    `           | ${w('for')} id ${w('from') || c.atribuicao} Expr ${w('to')} Expr ${w('do')} Bloco${end}`,
    `           | ${w('print')} ( Expr {, Expr} ) ${T}   | ${w('read')} ( id ) ${T}`,
    `           | ${w('return')} [Expr] ${T}${w('break') ? `   | ${w('break')} ${T}` : ''}   | id ( Args ) ${T}`,
    `Expr       → Expr ${w('or')} Expr | Expr ${w('and')} Expr | ${w('not')} Expr`,
    `           | Expr (== != ${c.atribuicao !== '=' ? '= ' : ''}<> < <= > >=) Expr | Expr (+ - * / %) Expr`,
    `           | ( Expr ) | número | "texto" | ${w('true')} | ${w('false')} | id | id ( Args )`,
    c.comentario ? `Comentário → ${c.comentario} … até o fim da linha` : '',
  ].join('\n').replace(/ {2,}(?=\S)/g, (m) => m);
}

// ---------------------------------------------------------------------
//  Menus e atalhos
// ---------------------------------------------------------------------
const menus = [...document.querySelectorAll('.menu')];
function closeMenus() { menus.forEach((m) => m.classList.remove('open')); }
menus.forEach((m) => {
  const btn = m.querySelector(':scope > button');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const was = m.classList.contains('open');
    closeMenus();
    if (!was) { m.classList.add('open'); m.querySelector('.dropdown button')?.focus(); }
  });
  btn.addEventListener('mouseenter', () => { if (menus.some((x) => x.classList.contains('open'))) { closeMenus(); m.classList.add('open'); } });
  m.querySelector('.dropdown').addEventListener('keydown', (e) => {
    const items = [...m.querySelectorAll('.dropdown button')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const j = (menus.indexOf(m) + (e.key === 'ArrowRight' ? 1 : -1) + menus.length) % menus.length;
      closeMenus(); menus[j].classList.add('open'); menus[j].querySelector('.dropdown button')?.focus();
    }
  });
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.menu')) closeMenus();
  const l = e.target.closest('[data-lang]');
  if (l) { closeMenus(); setLang(l.dataset.lang); return; }
  const a = e.target.closest('[data-act]');
  if (a) { closeMenus(); act(a.dataset.act); }
});

function act(name) {
  switch (name) {
    case 'about': return aboutDialog();
    case 'howto': return howtoDialog();
    case 'keys': return keysDialog();
    case 'new': src.value = ''; state.codes[state.langId] = ''; setFileName(`semnome.${lang().ext}`); highlight(); save(); return doCompile({ quiet: true });
    case 'open': return $('#fileInput').click();
    case 'save': return download(state.names[state.langId] || `programa.${lang().ext}`, src.value);
    case 'save-asm': return saveAsm();
    case 'examples': return examplesDialog();
    case 'compile': stopAnim(); doCompile(); return focusWin('msgWin');
    case 'step': return stepAnim();
    case 'opt': return setOpt(!state.optimize);
    case 'auto': state.auto = !state.auto; $('#autoItem').classList.toggle('checked', state.auto); return save();
    case 'run': stopAnim(); return doRun();
    case 'goto-run': setStage('run'); return $('#stdin')?.focus();
    case 'designer': return designerDialog();
    case 'github': return window.open('https://github.com/welyngton/compilador', '_blank', 'noopener');
  }
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeMenus(); closeDialog(); stopAnim(); return; }
  if ($('#overlay').classList.contains('open')) return;
  const map = { F1: 'howto', F2: 'save', F3: 'open', F7: 'step', F9: e.ctrlKey ? 'run' : 'compile' };
  if (map[e.key]) { e.preventDefault(); act(map[e.key]); return; }
  if (e.altKey && !e.ctrlKey) {
    const k = e.key.toLowerCase();
    const menuKey = { a: 'file', c: 'comp', e: 'run', l: 'lang', u: 'help' }[k];
    if (menuKey) {
      e.preventDefault();
      const m = document.querySelector(`[data-menu="${menuKey}"]`);
      closeMenus(); m.classList.add('open'); m.querySelector('.dropdown button')?.focus();
      return;
    }
    if (/^[0-7]$/.test(k)) { e.preventDefault(); setStage(STAGES[+k].id); }
  }
});

// ---------------------------------------------------------------------
//  Início
// ---------------------------------------------------------------------
load();
const fs = parseFloat(getComputedStyle(src).lineHeight);
if (fs) lineH = fs;
$('#optItem').classList.toggle('checked', state.optimize);
$('#autoItem').classList.toggle('checked', state.auto);
if (!LANG_ORDER.includes(state.langId)) state.langId = 'c';
if (state.langId === 'custom' && validateCustom(state.custom).length) state.custom = structuredClone(DEFAULT_CUSTOM);
setLang(state.langId, { init: true });
document.fonts?.ready.then(() => { const h = parseFloat(getComputedStyle(src).lineHeight); if (h) lineH = h; syncScroll(); });
renderPipeline();
renderStage();
