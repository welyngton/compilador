%{
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "rarot05-wepra05_lex.h"
#include "pilhas.h"

estrutura_ts_parametros ts;                     // Tabela de simbolos.
estrutura_pilha_parametros pilha_parametros;    // Parametros e variaveis.
estrutura_funcao_parametros pilha_funcao;       // Funcoes.
estrutura_label_parametros pilha_label;         // Labels.

int nivel_lexico_atual = 0;
int offset = 0;
int qt_variaveis = 0;
int qt_label = 0;

char cond_aux[8];
char buffer_aux1[64];
char buffer_aux2[64];

int declarar_variavel = FALSE;
int declarar_parametro = FALSE;
int by_ref = FALSE;
int declarar_funcao = FALSE;
int rread = FALSE;
int executar_write = FALSE;
int executar_write_aux = FALSE;

nodo_parametros *parametros_de_funcao;
nodo_parametros *parametros_aux;

extern char token[255]; // Declarado no avaliador lexico.

int yywrap() {  // Possibilita o suporte a varios inputs. TESTAR MAIS
    return 1;
}

void yyerror(const char *str) {     // Error handler do lex.
    fprintf(stderr, "ERRO: %s!\n", str);
}
%}

// Indica o grupo de elementos identificados pelo lexico.
%token PROGRAM VIRGULA DOIS_PONTOS PONTO FIM_INSTRUCAO NUMERO BEGIN_N END_N IF ELSE WHILE GOTO THEN DO
%token VAR PROCEDURE FUNCTION LABEL INTEGER BOOLEAN
%token OP_MAIS OP_MENOS OP_VEZES OP_DIV OP_SET 
%token COMP_IGUAL COMP_DIFERENTE COMP_MENOR COMP_MAIOR COMP_MAIOR_IGUAL COMP_MENOR_IGUAL
%token COMP_AND COMP_OR COMP_NOT
%token WRITE READ 
%token ENCAP_PARENT_ABRE ENCAP_PARENT_FECHA IDENTIFICADOR

%union {
	int numero;
	char* string;
}

%type <string> nome_do_programa
/*
%type <string> variavel
%type <string> tipo_de_variavel
*/
%type <numero> NUMERO


// Indica os grupos de precedencias com associacao a esquerda.
%left COMP_IGUAL COMP_DIFERENTE COMP_MENOR COMP_MAIOR COMP_MAIOR_IGUAL COMP_MENOR_IGUAL
%left OP_MAIS OP_MENOS
%left OP_VEZES OP_DIV
%left COMP_AND COMP_OR COMP_NOT

// Indica que as proximas operacoes nao podem acontecer 2x seguidas.
%nonassoc ELSE2		
%nonassoc ELSE


%start inicio
%%
// Indica os codigos do MEPA para a traducao Pascal -> MEPA.
inicio: cabecalho FIM_INSTRUCAO bloco_codigo fim;

cabecalho:
    PROGRAM {
        fprintf(yyout, "\tINPP\n");
    }
    | PROGRAM nome_do_programa ENCAP_PARENT_ABRE lista_de_variaveis ENCAP_PARENT_FECHA {
       fprintf(yyout, "\tINPP\n");
    };

nome_do_programa: IDENTIFICADOR;
lista_de_variaveis: IDENTIFICADOR | IDENTIFICADOR VIRGULA lista_de_variaveis | ;

bloco_codigo: {
    if (buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL) != 0)
    				fprintf(yyout, "\tDMEM %d\n", buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL));
				}
    declaracao_label declaracao_parametro entrada_funcao {
        fprintf(yyout, "R%d: NADA\n", pilha_label_remove(&pilha_label));
    }
    begin_end;
fim:
  PONTO
  	{
  fprintf(yyout, "\tDMEM %d\n", buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL));
  fprintf(yyout, "\tPARA\n"); }
  
  
declaracao_label: LABEL inteiros FIM_INSTRUCAO | ;  
inteiros:
    NUMERO {
        if (pilha_ts_busca(&ts, nivel_lexico_atual, yytext)) {  // Busca na Tabela de Simbolos pra ver se ja foi declarada.
            pilha_ts_insere(&ts, yytext, qt_label, "label", TIPO_LABEL, nivel_lexico_atual, offset, -1, NULL);
            qt_label++;
        }
    }
    | inteiros VIRGULA NUMERO {
        if (pilha_ts_busca(&ts, nivel_lexico_atual, yytext)) {
            pilha_ts_insere(&ts, yytext, qt_label, "label", TIPO_LABEL, nivel_lexico_atual, offset, -1, NULL);
            qt_label++;
        }
    };

declaracao_parametro:
    /*VAR_1*/ {
        fprintf(yyout, "\tDSVS R%d\n",qt_label);
        pilha_label_insere(&pilha_label, qt_label);
        qt_label++;
    }
    | {
    	    declarar_variavel = TRUE; } // Marca que esta declarando uma variavel nova.

    VAR declaracao_variavel FIM_INSTRUCAO {
        fprintf(yyout, "\tDSVS R%d\n",qt_label);
        pilha_label_insere(&pilha_label, qt_label);
        qt_label++;
        declarar_variavel = FALSE;  // Avisa que terminou de declarar a variavel.
        offset = 0;
    };  

declaracao_variavel:
    variaveis DOIS_PONTOS INTEGER {
        pilha_ts_insere_n_variaveis(&ts, qt_variaveis, yytext, nivel_lexico_atual);
        fprintf(yyout, "\tAMEM %d\n", qt_variaveis);
        qt_variaveis = 0;
    }
    | declaracao_variavel FIM_INSTRUCAO variaveis DOIS_PONTOS INTEGER {
        pilha_ts_insere_n_variaveis(&ts, qt_variaveis, yytext, nivel_lexico_atual);
        fprintf(yyout, "\tAMEM %d\n", qt_variaveis);
        qt_variaveis = 0;
    };

variaveis:
    IDENTIFICADOR {      // Identificacao dos parametros_de_funcao.
        if (declarar_parametro == TRUE) {
            parametros_de_funcao->num_parametro++;
            offset++;
            qt_variaveis++;
            if (by_ref == BY_REF) {    // Se declarado por referencia.
                parametros_de_funcao->parametros_de_funcao[parametros_de_funcao->num_parametro] = BY_REF;
                pilha_ts_insere(&ts, yytext, -1, "parametro", TIPO_PARAMETRO, nivel_lexico_atual, -1, BY_REF, NULL);
            }
            else {    // Se declarado por valor.
                parametros_de_funcao->parametros_de_funcao[parametros_de_funcao->num_parametro] = BY_VAL;
                pilha_ts_insere(&ts, yytext, -1, "parametro", TIPO_PARAMETRO, nivel_lexico_atual, -1, BY_VAL, NULL);
            }
        }

        if (rread == TRUE) {     // Caso esteja em uma secao de read de input. (readln | read)
            fprintf(yyout, "\tLEIT\n");

            if (pilha_ts_busca_ref(&ts, token) == BY_REF) {    // Se declarado por referencia.
                fprintf(yyout, "\tARMI %d,%d\n", busca_nivel_lexico(&ts, token, nivel_lexico_atual), busca_offset(&ts, nivel_lexico_atual, token));
            }
            else {    // Se declarado por valor.
                fprintf(yyout, "\tARMZ %d,%d\n", nivel_lexico_atual, busca_offset(&ts, nivel_lexico_atual, token));
            }
        }

        if (declarar_variavel == TRUE) { // Caso esteja declarando uma variavel.
            if (pilha_ts_busca(&ts, nivel_lexico_atual, yytext)) {  // Busca na Tabela de Simbolos pra ver se ja foi declarada.
                pilha_ts_insere(&ts, yytext, -1, "integer", TIPO_VARIAVEL, nivel_lexico_atual, offset, -1, NULL);
                offset++;
                qt_variaveis++;
            }
        }
    }
    | variaveis VIRGULA IDENTIFICADOR {      // Continua a verificacao dos proximos parametros.
        if (declarar_parametro == TRUE) {
            parametros_de_funcao->num_parametro++;
            offset++;
            qt_variaveis++;
            if (by_ref == BY_REF) {       // Se declarado por referencia.
                parametros_de_funcao->parametros_de_funcao[parametros_de_funcao->num_parametro] = BY_REF;
                pilha_ts_insere(&ts, yytext, -1, "parametro", TIPO_PARAMETRO, nivel_lexico_atual, -1, BY_REF, NULL);
            }
            else {    // Se declarado por valor.
                parametros_de_funcao->parametros_de_funcao[parametros_de_funcao->num_parametro] = BY_VAL;
                pilha_ts_insere(&ts, yytext, -1, "parametro", TIPO_PARAMETRO, nivel_lexico_atual, -1, BY_VAL, NULL);
            }
        }

        if (rread == TRUE) {     // Caso esteja em uma secao de read de input. (readln | read)
            fprintf(yyout, "\tLEIT\n");
            if (pilha_ts_busca_ref(&ts, token) == BY_REF) {   // Se declarado por referencia.
                fprintf(yyout, "\tARMI %d,%d\n", busca_nivel_lexico(&ts, token, nivel_lexico_atual), busca_offset(&ts, nivel_lexico_atual, token));
            }
            else {    // Se declarado por valor.
                fprintf(yyout, "\tARMZ %d,%d\n", nivel_lexico_atual, busca_offset(&ts, nivel_lexico_atual, token));
            }
        }

        if (declarar_variavel == TRUE) {    // Caso esteja declarando uma variavel.
            if (pilha_ts_busca(&ts, nivel_lexico_atual, yytext)) {  // Busca na Tabela de Simbolos pra ver se ja foi declarada.
                pilha_ts_insere(&ts, yytext, -1, "integer", TIPO_VARIAVEL, nivel_lexico_atual, offset, -1, NULL);
                offset++;
                qt_variaveis++;
            }
        }
    };


entrada_funcao:
    | {
        nivel_lexico_atual++; }
    declaracao_funcao_procedimento {
        nivel_lexico_atual--; };

declaracao_funcao_procedimento:
    declaracao_procedimento FIM_INSTRUCAO
    | declaracao_funcao FIM_INSTRUCAO
    | declaracao_funcao_procedimento declaracao_procedimento FIM_INSTRUCAO
    | declaracao_funcao_procedimento declaracao_funcao FIM_INSTRUCAO;



funcao:
    IDENTIFICADOR {
        fprintf(yyout, "\tAMEM 1\n");
        sprintf(buffer_aux2, "\tCHPR R%d,%d\n", pilha_ts_busca_label(&ts, token), nivel_lexico_atual);
        pilha_parametro_insere(&pilha_parametros, token, 0);
    }
    ENCAP_PARENT_ABRE {
        executar_write_aux = FALSE;
        if (executar_write) {
            executar_write = !executar_write;
            executar_write_aux = executar_write;
        }
    }
    varios {
        if (executar_write_aux) {
            executar_write = executar_write_aux;
            executar_write_aux = !executar_write_aux;
        }
        pilha_parametro_remove(&pilha_parametros);
        fprintf(yyout, buffer_aux2);
    }
    ENCAP_PARENT_FECHA;

declaracao_funcao:
    FUNCTION IDENTIFICADOR {
        if (pilha_ts_busca(&ts, nivel_lexico_atual, token)) {
            pilha_funcao_insere(&pilha_funcao, token);
            parametros_de_funcao = malloc(sizeof(nodo_parametros));
            parametros_de_funcao->num_parametro--;

            pilha_ts_insere(&ts, token, qt_label, "integer", TIPO_FUNCAO, nivel_lexico_atual, offset, -1, parametros_de_funcao);
            fprintf(yyout, "R%d: NADA\n",qt_label);
            fprintf(yyout, "\tENPR %d\n",nivel_lexico_atual);
            qt_label++;
        }
        declarar_funcao = TRUE;
    }
    parametros_funcao {
        declarar_funcao = FALSE;
    }
    DOIS_PONTOS INTEGER FIM_INSTRUCAO bloco_codigo {
        if (buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL) != 0)
            fprintf(yyout, "\tDMEM %d\n", buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL));

        fprintf(yyout, "\tRTPR %d,%d\n", nivel_lexico_atual, buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL));
        termina_funcao(&ts, pilha_funcao_remove(&pilha_funcao));
    }
    | FUNCTION IDENTIFICADOR {
        if (pilha_ts_busca(&ts, nivel_lexico_atual, token)) {
            pilha_funcao_insere(&pilha_funcao, token);

        pilha_ts_insere(&ts, token, qt_label, "integer", TIPO_FUNCAO, nivel_lexico_atual, offset, -1, NULL);
        fprintf(yyout, "R%d: NADA\n",qt_label);
        fprintf(yyout, "\tENPR %d\n", nivel_lexico_atual);
        qt_label++;
        }
    }
    DOIS_PONTOS INTEGER FIM_INSTRUCAO bloco_codigo {
        if (buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL) != 0)
            fprintf(yyout, "\tDMEM %d\n", buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL));

        fprintf(yyout, "\tRTPR %d,0\n", nivel_lexico_atual);
        termina_funcao(&ts, pilha_funcao_remove(&pilha_funcao));
    };

procedimento:
    IDENTIFICADOR {
        fprintf(yyout, "\tCHPR R%d,%d\n", pilha_ts_busca_label(&ts, token), nivel_lexico_atual);
    }
    | IDENTIFICADOR {
        sprintf(buffer_aux2, "\tCHPR R%d,%d\n", pilha_ts_busca_label(&ts, token), nivel_lexico_atual);
        pilha_parametro_insere(&pilha_parametros, token, 0);
    }
    ENCAP_PARENT_ABRE {
        executar_write_aux = FALSE;
        if (executar_write) {
            executar_write = !executar_write;
            executar_write_aux = executar_write;
        }
    }
    varios {
        if(executar_write_aux) {
            executar_write = executar_write_aux;
            executar_write_aux = !executar_write_aux;
        }
        pilha_parametro_remove(&pilha_parametros);
        fprintf(yyout, buffer_aux2);
    }
    ENCAP_PARENT_FECHA;

declaracao_procedimento:
    PROCEDURE IDENTIFICADOR {
        if (pilha_ts_busca(&ts, nivel_lexico_atual, token)) {
            pilha_funcao_insere(&pilha_funcao, token);
            parametros_de_funcao = (nodo_parametros *) malloc(sizeof(nodo_parametros));
            parametros_de_funcao->num_parametro--;

            pilha_ts_insere(&ts, token, qt_label, "funcao", TIPO_PROCEDIMENTO, nivel_lexico_atual, offset, -1, parametros_de_funcao);
            fprintf(yyout, "R%d: NADA\n",qt_label);
            fprintf(yyout, "\tENPR %d\n",nivel_lexico_atual);
            qt_label++;
        }
    }
    parametros_funcao FIM_INSTRUCAO bloco_codigo {
        if (buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL) != 0)
            fprintf(yyout, "\tDMEM %d\n", buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL));
            fprintf(yyout, "\tRTPR %d,%d\n", nivel_lexico_atual, buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL));
            termina_funcao(&ts, pilha_funcao_remove(&pilha_funcao));
    }
    | PROCEDURE IDENTIFICADOR {
        if (pilha_ts_busca(&ts, nivel_lexico_atual, token)) {
            pilha_funcao_insere(&pilha_funcao, token);
            pilha_ts_insere(&ts, token, qt_label, "funcao", TIPO_PROCEDIMENTO, nivel_lexico_atual, offset, -1, NULL);
            fprintf(yyout, "R%d: NADA\n", qt_label);
            fprintf(yyout, "\tENPR %d\n", nivel_lexico_atual);
            qt_label++;
        }
    }
    FIM_INSTRUCAO bloco_codigo {
        if (buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL) != 0)
            fprintf(yyout, "\tDMEM %d\n", buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_VARIAVEL));
        fprintf(yyout, "\tRTPR %d,0\n", nivel_lexico_atual);
        termina_funcao(&ts, pilha_funcao_remove(&pilha_funcao));
    };


parametros_funcao:
    ENCAP_PARENT_ABRE {
        qt_variaveis = 0;
        offset = 0;
        declarar_parametro = TRUE;
    }

    parametros_offset {
        if (declarar_funcao == TRUE) {     // Caso esteja declarando uma funcao.
            offset++;
        }
        arruma_offset(&ts, offset);
        qt_variaveis = 0;
        declarar_parametro = FALSE;
        offset = 0;
    }
    ENCAP_PARENT_FECHA;

parametros_offset:
    VAR {
        by_ref = TRUE;
    }
    variaveis {
        by_ref = FALSE;
    }
    DOIS_PONTOS INTEGER {
        pilha_ts_insere_n_variaveis(&ts, qt_variaveis, yytext, nivel_lexico_atual);
        qt_variaveis = 0;
    }
    | variaveis DOIS_PONTOS INTEGER {
        pilha_ts_insere_n_variaveis(&ts, qt_variaveis, yytext, nivel_lexico_atual);
        qt_variaveis = 0;
    }
    | parametros_offset FIM_INSTRUCAO VAR {by_ref = TRUE; } variaveis {by_ref = FALSE;} DOIS_PONTOS INTEGER {
        pilha_ts_insere_n_variaveis(&ts, qt_variaveis, yytext, nivel_lexico_atual);
        qt_variaveis = 0;
    }
    | parametros_offset FIM_INSTRUCAO variaveis DOIS_PONTOS INTEGER {
        pilha_ts_insere_n_variaveis(&ts, qt_variaveis, yytext, nivel_lexico_atual);
        qt_variaveis = 0;
    }


begin_end:
    BEGIN_N n_operacoes END_N;

n_operacoes:
    operacao | n_operacoes FIM_INSTRUCAO operacao;

operacao:
    NUMERO  {
        fprintf(yyout, "R%d: NADA\n", pilha_ts_busca_label(&ts, yytext));
        fprintf(yyout, "\tENRT %d,%d\n", nivel_lexico_atual, buscar_qt_no_nivel_lexico(&ts, nivel_lexico_atual, TIPO_PARAMETRO));
    }
    DOIS_PONTOS condicional | condicional;

matematica:
    operacao_matematica | operacao_matematica comparacao operacao_matematica {
        fprintf(yyout, "%s", cond_aux);
    };

operacao_matematica:
    operador
    | OP_MAIS operador
    | OP_MENOS operador
    | operador operacoes_matematica
    | OP_MAIS operador operacoes_matematica
    | OP_MENOS operador operacoes_matematica;

operacoes_matematica:
    OP_MAIS operador {
        fprintf(yyout, "\tSOMA\n");
    }
    | OP_MENOS operador {
        fprintf(yyout, "\tSUBT\n");
    }
    | COMP_OR operador {
        fprintf(yyout, "\tSOMA\n");
    }
    | operacoes_matematica OP_MAIS operador {
        fprintf(yyout, "\tSOMA\n");
    }
    | operacoes_matematica OP_MENOS operador {
        fprintf(yyout, "\tSUBT\n");
    }
    | operacoes_matematica COMP_OR operador {
        fprintf(yyout, "\tSOMA\n");
    };

operador:
    carrega | carrega operacoes_matematica2;

operacoes_matematica2:
    OP_VEZES carrega {
        fprintf(yyout, "\tMULT\n");
    }
    | OP_DIV carrega {
        fprintf(yyout, "\tDIV\n");
    }
    | COMP_AND carrega {
    		fprintf(yyout, "\tMULT\n");
    }
    | operacoes_matematica2 OP_VEZES carrega {
        fprintf(yyout, "\tMULT\n");
    }
    | operacoes_matematica2 OP_DIV carrega {
        fprintf(yyout, "\tDIV\n");
    }
    | operacoes_matematica2 COMP_AND carrega {
        fprintf(yyout, "\tMULT\n");
    };


atribuicao:
    IDENTIFICADOR {
        if (pilha_ts_busca_ref(&ts, token) == BY_REF) {
            sprintf(buffer_aux1, "\tARMI %d,%d\n", busca_nivel_lexico(&ts, token, nivel_lexico_atual), busca_offset(&ts, nivel_lexico_atual, token));
        }
        else {
            sprintf(buffer_aux1, "\tARMZ %d,%d\n", busca_nivel_lexico(&ts, token, nivel_lexico_atual), busca_offset(&ts, nivel_lexico_atual, token));
        }
    }
    OP_SET matematica {
        fprintf(yyout, buffer_aux1);
    };

comparacao:
    COMP_IGUAL {
        strcpy(cond_aux, "\tCMIG\n");
    }
    | COMP_DIFERENTE {
        strcpy(cond_aux, "\tCMDG\n");
    }
    | COMP_MAIOR {
        strcpy(cond_aux, "\tCMMA\n");
    }    
    | COMP_MENOR {
        strcpy(cond_aux, "\tCMME\n");
    }
    | COMP_MAIOR_IGUAL {
        strcpy(cond_aux, "\tCMAG\n");
    }
    | COMP_MENOR_IGUAL {
        strcpy(cond_aux, "\tCMEG\n");
    };


condicional:
    atribuicao
    | procedimento
    | goto
    | begin_end
    | if
    | while
    | rread
    | write;

goto:
    GOTO NUMERO {
        fprintf(yyout, "\tDSVR R%d,%d,%d\n", pilha_ts_busca_label(&ts, token), busca_nivel_lexico(&ts, yytext, nivel_lexico_atual), nivel_lexico_atual);
    };

if:
    IF matematica {
        fprintf(yyout, "\tDSVF R%d\n", qt_label);
        pilha_label_insere(&pilha_label, qt_label);
        qt_label++;
    }
    THEN condicional else {
        fprintf(yyout, "R%d: NADA\n", pilha_label_remove(&pilha_label));
    };

else:
    ELSE {
        fprintf(yyout, "\tDSVS R%d\n", qt_label);
        fprintf(yyout, "R%d: NADA\n", pilha_label_remove(&pilha_label));
        pilha_label_insere(&pilha_label, qt_label);
        qt_label++;
    }
    condicional | %prec ELSE2;

while:
    WHILE {
        fprintf(yyout, "R%d: NADA\n", qt_label);
        pilha_label_insere(&pilha_label, qt_label);
        qt_label++;
    }
    matematica {
        fprintf(yyout, "\tDSVF R%d\n", qt_label);
        pilha_label_insere(&pilha_label, qt_label);
        qt_label++;
    }
    DO condicional {
        fprintf(yyout, "\tDSVS R%d\nR%d: NADA\n", pilha_label_remove(&pilha_label), pilha_label_remove(&pilha_label));
    };

rread:
    READ ENCAP_PARENT_ABRE {
        rread = TRUE;
    }
    variaveis {
        rread = FALSE;
    }
    ENCAP_PARENT_FECHA;

write:
    WRITE ENCAP_PARENT_ABRE {
        executar_write = TRUE;
    } varios {
        executar_write = FALSE;
    }
    ENCAP_PARENT_FECHA;

carrega:
    IDENTIFICADOR {
        if (pilha_parametro_esta_vazia(pilha_parametros)) {
            if (pilha_ts_busca_ref(&ts,token) == BY_REF) {
                fprintf(yyout, "\tCRVI %d,%d\n", busca_nivel_lexico(&ts, token, nivel_lexico_atual), busca_offset(&ts, nivel_lexico_atual, token));
            }
            else {
                fprintf(yyout, "\tCRVL %d,%d\n", busca_nivel_lexico(&ts, token, nivel_lexico_atual), busca_offset(&ts, nivel_lexico_atual, token));
            }
        }
        else {
            parametros_aux = (nodo_parametros *) pilha_ts_busca_qt_parametros(&ts, pilha_parametros.top->prox->id);
            if (parametros_aux->parametros_de_funcao[pilha_parametros.top->contador] == BY_REF) {
                if (pilha_ts_busca_ref(&ts, token) == BY_REF) {
                    fprintf(yyout, "\tCRVL %d,%d\n", busca_nivel_lexico(&ts, token, nivel_lexico_atual), busca_offset(&ts, nivel_lexico_atual, token));
                }
                else {
                    fprintf(yyout, "\tCREN %d,%d\n", busca_nivel_lexico(&ts, token, nivel_lexico_atual), busca_offset(&ts, nivel_lexico_atual, token));
                }
            }
            else {
                fprintf(yyout, "\tCRVL %d,%d\n", busca_nivel_lexico(&ts, token, nivel_lexico_atual), busca_offset(&ts, nivel_lexico_atual, token));
            }
        }
    }
    | NUMERO {
        fprintf(yyout, "\tCRCT %s\n", token);
    }
    | funcao
    | ENCAP_PARENT_ABRE matematica ENCAP_PARENT_FECHA
    | COMP_NOT carrega {
        fprintf(yyout, "\tCRCT -1\n");
        fprintf(yyout, "\tSUBT\n");
        fprintf(yyout, "\tCRCT -1\n");
        fprintf(yyout, "\tMULT\n");
    };



varios:
    matematica {
        pilha_parametros.top->contador++;
        if (executar_write == TRUE) {
            fprintf(yyout, "\tIMPR\n");
        }
    }
    | varios VIRGULA matematica {
        pilha_parametros.top->contador++;
        if(executar_write == TRUE){
            fprintf(yyout, "\tIMPR\n");
        }
    };
%%

main(int argc, char **argv) {
    if(argc != 2) {
        fprintf(stderr, "ERRO: Uso correto: $ %s <arquivo.p>\n",argv[0]);
        exit(1);
    }
    else {
        yyin = fopen(argv[1], "r"); // Abre o codigo pascal.
        yyout = stdout; // Imprime o codigo MEPA na saida padrao.
    }
    // Inicializa o conjunto de pilhas.
    pilha_ts_init(&ts);
    pilha_parametro_init(&pilha_parametros);
    pilha_label_init(&pilha_label);
    pilha_funcao_init(&pilha_funcao);

    if (yyparse() == 1) // Parser do LEX, imprime o codigo MEPA.
        fprintf(stderr, "ERRO: Nao conseguiu executar a funcao 'yyparse()'. Abortando operacao!");

    imprime_tabela_simbolos(&ts); 
    return 0;
}

