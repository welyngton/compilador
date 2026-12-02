# CompilaDOS — simulador educativo de compilador

**▶ Use online: https://welyngton.github.io/compilador/**

Um compilador didático que roda **100% no navegador**, com cara de IDE em modo texto dos anos 90.
Escreva um programa em **JavaScript, Python, Java, Pascal, C** ou numa **linguagem criada por você**
e acompanhe cada etapa da compilação até o assembly **MIPS, x86 e x86-64**.

## Créditos

Este projeto nasceu do trabalho de **Construção de Compiladores** do prof. **Eduardo J. Spinosa**
(Departamento de Informática, UFPR, 2011): um compilador de Pascal Simplificado para **MEPA** escrito em Flex/Bison por

- **Rafael Rotelok** (`rarot05`)
- **Welyngton Dal Prá** (`wepra05`)

colegas do Bacharelado em Ciência da Computação da UFPR, turma 2005/2.
O código original está na pasta [`original/`](original/) e seus programas de teste aparecem como exemplos de Pascal no simulador.

## O que dá para ver

| Etapa | O que o simulador mostra |
|---|---|
| 1. Léxico | a tabela de tokens (lexema, token, categoria, linha:coluna) e as expressões regulares do scanner |
| 2. Sintático | a derivação regra a regra (parser descendente recursivo) e a gramática EBNF usada |
| 3. AST | a árvore sintática abstrata, recolhível, com os tipos de cada expressão |
| 4. Semântico | tabela de símbolos com nível léxico, sub-rotinas e as verificações (tipos, declarações, aridade…) |
| 5. Intermediário | código de três endereços (TAC), versão otimizada (-O) e **MEPA**, o alvo do trabalho original |
| 6. Assembly | MIPS (MARS/SPIM), x86 32 bits (cdecl, NASM) e x86-64 (System V, NASM), lado a lado |
| 7. Execução | uma máquina virtual roda o TAC com entrada (stdin) e mostra a saída numa "tela de DOS" |

Passe o mouse sobre uma linha do TAC/assembly para ver a linha do código-fonte que a gerou; clique num token
ou num nó da AST para localizá-lo no editor. **F7** anima a compilação etapa por etapa.

### Recursos das linguagens

Inteiros e booleanos, variáveis globais e locais, `if/else`, `while`, `do-while`/`repeat`, `for`,
`break`/`continue`, funções e procedimentos recursivos, **passagem por referência** (`var` em Pascal, `int *p` em C),
**sub-rotinas aninhadas** com acesso às variáveis externas via **encadeamento estático** (Pascal, Python, JS),
`goto`/`label` local em Pascal, leitura (`read`, `scanf`, `input()`, `sc.nextInt()`, `prompt()`) e escrita.

### Crie a sua linguagem

Em **Linguagem ▸ Criar/editar minha linguagem** você escolhe as palavras reservadas (`se`, `enquanto`, `escreva`…),
o símbolo de atribuição (`<-`, `:=`, `recebe`…), o terminador (`;` ou quebra de linha), o estilo de bloco
(`fim`, `início/fim`, chaves ou indentação) e o comentário. O simulador gera o léxico e o parser na hora, mostra a
gramática resultante, e todo o back-end continua funcionando. Dá para exportar/importar a definição em JSON.

## Como o assembly foi testado

`node tests/run.mjs` compila todos os exemplos (com e sem otimização), executa o TAC na máquina virtual e o MIPS
num mini-simulador, e confere se as saídas são iguais. O x86 e o x86-64 gerados também foram montados com NASM,
ligados com GCC e executados nativamente com a mesma saída:

```sh
nasm -f elf64 prog.asm && gcc -no-pie prog.o -o prog          # x86-64
nasm -f elf32 prog.asm && gcc -m32 -no-pie prog.o -o prog     # x86 32 bits
```

## Estrutura

```
index.html, css/ide.css, js/main.js   interface da IDE
js/compiler/lexer.js                  analisador léxico dirigido por tabela (regex)
js/compiler/parser-base.js            base do parser descendente recursivo + expressões por precedência
js/compiler/lang-*.js                 front-ends: família C (C, Java, JS), Python, Pascal e linguagem configurável
js/compiler/semantic.js               tabela de símbolos, escopos, níveis léxicos e tipos
js/compiler/ir.js, optimize.js        código de três endereços e otimizações
js/compiler/codegen-*.js              MIPS, x86/x64 e MEPA
js/compiler/interp.js                 máquina virtual (registros de ativação + elo estático)
original/                             trabalho original de 2011 (Flex/Bison → MEPA)
```

Sem dependências nem etapa de build: é só servir a pasta (`python3 -m http.server`) e abrir no navegador.

## Limitações (é um simulador!)

Só há inteiros de 32 bits e booleanos (strings apenas literais em comandos de escrita); sem vetores, ponteiros
gerais, classes ou ponto flutuante. Em Python e JavaScript `/` vira divisão inteira (com aviso) e `//`/`%` truncam
em direção a zero, como em C. `goto` para fora de uma sub-rotina não é suportado (o exemplo 8.12 do trabalho
original mostra esse erro semântico). No x86-64, no máximo 6 parâmetros por função.

Licença MIT.
