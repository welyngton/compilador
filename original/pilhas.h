#include<stdio.h>
#include<string.h>
#include<stdlib.h>

#define TIPO_VARIAVEL 1
#define TIPO_PARAMETRO 2
#define TIPO_PROCEDIMENTO 11
#define TIPO_FUNCAO 12
#define TIPO_LABEL 21
#define TRUE 1
#define FALSE 0
#define BY_REF 1
#define BY_VAL 0

typedef struct struct_parametros {
	int parametros_de_funcao[64];
	int num_parametro;
} nodo_parametros;

typedef struct struct_pilha_ts {
	char id[64];
    int label;	
    char tipo[13];
	char categoria;
	int nivel_lexico;			
	int offset;
	int referencia;
	nodo_parametros *struct_parametros;
	struct struct_pilha_ts *prox;
} nodo_ts_parametros;

typedef struct struct_pilha_parametros {
	char id[64];
	int contador;
	struct struct_pilha_parametros *prox;
} nodo_pilha_parametros;

typedef struct struct_pilha_funcao {
    char funcao[64];
    struct struct_pilha_funcao *prox;
} nodo_funcao_parametros;

typedef struct pilha_parametros {
    nodo_pilha_parametros *top;
    nodo_pilha_parametros *bottom;
} estrutura_pilha_parametros;

typedef struct struct_label_parametros {
	int label;
	struct struct_label_parametros *prox;
} nodo_label_parametros;

typedef struct pilha_ts {
    nodo_ts_parametros *top;
    nodo_ts_parametros *bottom;
} estrutura_ts_parametros;

typedef struct pilha_funcao {
    nodo_funcao_parametros *top;
    nodo_funcao_parametros *bottom;
} estrutura_funcao_parametros;

typedef struct pilha_label {
    nodo_label_parametros *top;
    nodo_label_parametros *bottom;
} estrutura_label_parametros;


void pilha_ts_init(estrutura_ts_parametros *tab_simb);
int pilha_ts_esta_vazia(estrutura_ts_parametros tab_simb);
void pilha_ts_insere(estrutura_ts_parametros *tab_simb, char *id, int label, char *tipo, int categoria, int nivel_lexico, int offset, int referencia, nodo_parametros *struct_parametros);
int pilha_ts_remove(estrutura_ts_parametros *tab_simb);
int pilha_ts_busca(estrutura_ts_parametros *tab_simb, int nivel_lexico, char *id);
int buscar_qt_no_nivel_lexico(estrutura_ts_parametros *tab_simb, int nivel_lexico, int tipo_buscar);
void pilha_ts_insere_n_variaveis(estrutura_ts_parametros *ts, int qt_variaveis, char *tipo, int nivel_lexico);
void termina_funcao(estrutura_ts_parametros *ts, char *funcao);
void arruma_offset(estrutura_ts_parametros *ts, int qt_variaveis);
int busca_offset(estrutura_ts_parametros *ts, int nivel_lexico, char *id);
int pilha_ts_busca_label(estrutura_ts_parametros *ts, char *id);
int pilha_ts_busca_ref(estrutura_ts_parametros *ts, char *id);
int busca_nivel_lexico(estrutura_ts_parametros *ts, char *id, int nivel_lexico_atual);
nodo_parametros *pilha_ts_busca_qt_parametros(estrutura_ts_parametros *ts, char *id);
void imprime_tabela_simbolos(estrutura_ts_parametros *tab_simb);
void pilha_parametro_init(estrutura_pilha_parametros *);
int pilha_parametro_esta_vazia(estrutura_pilha_parametros);
void pilha_parametro_insere(estrutura_pilha_parametros *pilha, char *id, int contador);
int pilha_parametro_remove(estrutura_pilha_parametros *);
void pilha_label_init(estrutura_label_parametros *);
int pilha_label_esta_vazia(estrutura_label_parametros);
void pilha_label_insere(estrutura_label_parametros *, int);
int pilha_label_remove(estrutura_label_parametros *);
void pilha_funcao_init(estrutura_funcao_parametros *pilha);
int pilha_funcao_esta_vazia(estrutura_funcao_parametros pilha);
void pilha_funcao_insere(estrutura_funcao_parametros *pilha, char *funcao);
char *pilha_funcao_remove(estrutura_funcao_parametros *pilha);

