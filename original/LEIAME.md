# Trabalho original (2011)

Código-fonte do compilador de **Pascal Simplificado → MEPA** feito em Flex e Bison para a disciplina
**Construção de Compiladores** do prof. **Eduardo J. Spinosa** (Departamento de Informática, UFPR), entregue em 7/12/2011.

**Autores:** Rafael Rotelok (`rarot05`) e Welyngton Dal Prá (`wepra05`), Bacharelado em Ciência da Computação, turma 2005/2.

| Arquivo | Conteúdo |
|---|---|
| `rarot05-wepra05_lex.l` | regras do analisador léxico (Flex) |
| `rarot05-wepra05_bison.y` | gramática e tradução para MEPA (Bison) |
| `pilhas.c`, `pilhas.h` | tabela de símbolos e pilhas do compilador |
| `makefile`, `test-script.sh` | compilação e script de testes |
| `pascal/` | programas Pascal de teste (também disponíveis como exemplos no simulador) |

Para compilar: `make` e depois `./test-script.sh` (precisa de `flex`, `bison` e `gcc`).
Os arquivos estão como foram entregues em 2011, sem alterações.
