#include "pilhas.h"

void pilha_funcao_init(estrutura_funcao_parametros *pilha) {
	pilha->top = (nodo_funcao_parametros *) malloc(sizeof(nodo_funcao_parametros));

	pilha->bottom = pilha->top;
	pilha->top->prox = NULL;
}

int pilha_funcao_esta_vazia(estrutura_funcao_parametros pilha) {
	return pilha.top == pilha.bottom;
}

void pilha_funcao_insere(estrutura_funcao_parametros *pilha, char *funcao){
    nodo_funcao_parametros *pilha_aux = (nodo_funcao_parametros *) malloc(sizeof(nodo_funcao_parametros));

	strcpy(pilha->top->funcao, funcao);
	pilha_aux->prox = pilha->top;
	pilha->top = pilha_aux;
}

char *pilha_funcao_remove(estrutura_funcao_parametros *pilha){
	nodo_funcao_parametros *pilha_aux;

	pilha_aux = pilha->top;
	pilha->top = pilha_aux->prox;
	free(pilha_aux);

	return pilha->top->funcao;
}

void pilha_label_init(estrutura_label_parametros *pilha) {
	pilha->top = (nodo_label_parametros *) malloc(sizeof(nodo_label_parametros));

	pilha->bottom = pilha->top;
	pilha->top->prox = NULL;
}

int pilha_label_esta_vazia(estrutura_label_parametros pilha) {
	return pilha.top == pilha.bottom;
}

void pilha_label_insere(estrutura_label_parametros *pilha, int label) {
    nodo_label_parametros *pilha_aux = (nodo_label_parametros *) malloc(sizeof(nodo_label_parametros));

	pilha->top->label = label;
	pilha_aux->prox = pilha->top;
	pilha->top = pilha_aux;
}

int pilha_label_remove(estrutura_label_parametros *pilha) {
	int result;
	nodo_label_parametros *pilha_aux;

	pilha_aux = pilha->top;
	pilha->top = pilha_aux->prox;
	result = pilha->top->label;
	free(pilha_aux);

	return result;
}

void pilha_parametro_init(estrutura_pilha_parametros *pilha) {
	pilha->top = (nodo_pilha_parametros *) malloc(sizeof(nodo_pilha_parametros));

	pilha->bottom = pilha->top;
	pilha->top->prox = NULL;
}

int pilha_parametro_esta_vazia(estrutura_pilha_parametros pilha) {
	return pilha.top == pilha.bottom;
}

void pilha_parametro_insere(estrutura_pilha_parametros *pilha, char *id, int contador) {
    nodo_pilha_parametros *pilha_aux = (nodo_pilha_parametros *) malloc(sizeof(nodo_pilha_parametros));

	strcpy(pilha->top->id, id);
	pilha->top->contador = contador;
	pilha_aux->prox = pilha->top;
	pilha->top = pilha_aux;
}

int pilha_parametro_remove(estrutura_pilha_parametros *pilha) {
	nodo_pilha_parametros *pilha_aux;

	pilha_aux = pilha->top;
	pilha->top = pilha_aux->prox;
	free(pilha_aux);
	return 0;
}

void pilha_ts_init(estrutura_ts_parametros *tab_simb) {
	tab_simb->top = (nodo_ts_parametros *) malloc(sizeof(nodo_ts_parametros));

	tab_simb->bottom = tab_simb->top;
	tab_simb->top->prox = NULL;
	tab_simb->top->struct_parametros = NULL;
}

int pilha_ts_esta_vazia(estrutura_ts_parametros tab_simb) {
	return tab_simb.top == tab_simb.bottom;
}

void pilha_ts_insere(estrutura_ts_parametros *tab_simb, char *id, int label, char *tipo, int categoria,
                    int nivel_lexico, int offset, int referencia, nodo_parametros *struct_parametros) {

    nodo_ts_parametros *pilha_aux = (nodo_ts_parametros *) malloc(sizeof(nodo_ts_parametros));

	strcpy(tab_simb->top->id, id);
	tab_simb->top->label = label;
	strcpy(tab_simb->top->tipo, tipo);

	tab_simb->top->categoria = categoria;
	tab_simb->top->nivel_lexico = nivel_lexico;
	tab_simb->top->offset = offset;

	tab_simb->top->referencia = referencia;
	tab_simb->top->struct_parametros = struct_parametros;

	pilha_aux->prox= tab_simb->top;
	tab_simb->top= pilha_aux;
}

void pilha_ts_insere_n_variaveis(estrutura_ts_parametros *ts, int num, char *tipo, int nivel_lexico) {
    int aux;
    nodo_ts_parametros *pilha_aux = ts->top->prox;

	for(aux = 0; aux < num; aux++) {
		strcpy(pilha_aux->tipo, tipo);
		pilha_aux = pilha_aux->prox;
	}
}

int pilha_ts_remove(estrutura_ts_parametros *tab_simb) {
	nodo_ts_parametros *pilha_aux = tab_simb->top;

	tab_simb->top = pilha_aux->prox;
	free(pilha_aux);

	return 0;
}

int pilha_ts_busca(estrutura_ts_parametros *tab_simb, int nivel_lexico, char *id) {
    nodo_ts_parametros *pilha_aux = tab_simb->top->prox;

	while(pilha_aux != NULL) {
		if (pilha_aux->nivel_lexico == nivel_lexico) {
			while((pilha_aux != NULL) && (pilha_aux->nivel_lexico == nivel_lexico)) {
				if (strcmp(id, pilha_aux->id) == 0) {
					yyerror("ERRO: Variavel ja presente na tabela de simbolos. Abortando operacao!\n");
					exit(1);
				}
				pilha_aux = pilha_aux->prox;
			}
			return 1;
		}
		pilha_aux = pilha_aux->prox;
	}
	return 1;
}

int buscar_qt_no_nivel_lexico(estrutura_ts_parametros *tab_simb, int nivel_lexico, int tipo_buscar) { // Retorna o numero de variaveis dado um nivel lexico.
	int num = 0;
	nodo_ts_parametros *pilha_aux = tab_simb->top->prox;;

	while(pilha_aux != NULL) {
		if (pilha_aux->nivel_lexico == nivel_lexico) {
			while((pilha_aux != NULL) && (pilha_aux->nivel_lexico == nivel_lexico)) {
				if (pilha_aux->categoria == tipo_buscar)
					num++;	
				pilha_aux = pilha_aux->prox;		
			}
			return num;
		}
		pilha_aux = pilha_aux->prox;
	}
	return num;
}

int busca_offset(estrutura_ts_parametros *ts, int nivel_lexico, char *id) { // Retorna o offset de uma variavel.
    nodo_ts_parametros *pilha_aux = ts->top->prox;

	while(pilha_aux != NULL) {
		if(pilha_aux->nivel_lexico == nivel_lexico) {
			while(pilha_aux != NULL) {
				if (!strcmp(pilha_aux->id, id)) {
					return pilha_aux->offset;
				}
				pilha_aux = pilha_aux->prox;
			}
            break;
		}
		pilha_aux = pilha_aux->prox;
	}
	yyerror("ERRO: Entrada nao encontrada na tabela de simbolos. Abortando operacao!\n");
	exit(1);	
}

int busca_nivel_lexico(estrutura_ts_parametros *ts, char *id, int nivel_lexico_atual) { // Retorna o nivel lexico dado um ID.
    nodo_ts_parametros *pilha_aux = ts->top->prox;
	
	while((pilha_aux != NULL) && (pilha_aux->nivel_lexico != nivel_lexico_atual))
		pilha_aux = pilha_aux->prox;

	while(pilha_aux != NULL) {
		if (!strcmp(pilha_aux->id, id))
			return pilha_aux->nivel_lexico;
		pilha_aux = pilha_aux->prox;
	}

	yyerror("ERRO: Entrada ja encontrada na tabela de simbolos. Abortando operacao!\n");
	exit(1);	
}


void termina_funcao(estrutura_ts_parametros *ts, char *funcao) {    // Termina o funcao, removendo tudas as variaveis locais.
    nodo_ts_parametros *pilha_aux = ts->top->prox;

	while(pilha_aux != NULL) {
		if(strcmp(pilha_aux->id, funcao) == 0)
			break;
		pilha_ts_remove(ts);

		if(pilha_ts_esta_vazia(*ts) == 1)
			break;
		pilha_aux = ts->top->prox;
	}
}

void arruma_offset(estrutura_ts_parametros *ts, int qt_parametros) {    // Arruma o offset dos parametros_de_funcao de uma funcao.
    nodo_ts_parametros *pilha_aux;
    int offset = -4;
    int i;

	pilha_aux = ts->top->prox;
	for(i = 0; i < qt_parametros; i++) {
		pilha_aux->offset = offset;
		offset--;
		pilha_aux = pilha_aux->prox;
	}
}

int pilha_ts_busca_label(estrutura_ts_parametros *ts, char *id) {  // Retorna o Label dado um ID.
    nodo_ts_parametros *pilha_aux = ts->top->prox;

	while(pilha_aux != NULL) {
		if (!strcmp(pilha_aux->id, id))
			return pilha_aux->label;
		pilha_aux = pilha_aux->prox;
	}

	yyerror("ERRO: Entrada nao encontrada na tabela de simbolos. Abortando operacao!\n");
	exit(1);	
}

int pilha_ts_busca_ref(estrutura_ts_parametros *ts, char *id) {    // Retorna como o ID foi referenciado.
    nodo_ts_parametros *pilha_aux = ts->top->prox;

	while(pilha_aux != NULL) {
		if (!strcmp(pilha_aux->id, id))
			return pilha_aux->referencia;
		pilha_aux = pilha_aux->prox;
	}

	yyerror("ERRO: Entrada nao encontrada na tabela de simbolos. Abortando operacao!\n");
	exit(1);	
}

nodo_parametros *pilha_ts_busca_qt_parametros(estrutura_ts_parametros *ts, char *id) {    // Retorna a qt de parametros_de_funcao de um dado ID.
    nodo_ts_parametros *pilha_aux = ts->top->prox;

	while(pilha_aux != NULL) {
		if (!strcmp(pilha_aux->id, id))
			return pilha_aux->struct_parametros;
		pilha_aux = pilha_aux->prox;
	}

	yyerror("ERRO: Entrada nao encontrada na tabela de simbolos. Abortando operacao!\n");
	exit(1);		
}




void imprime_tabela_simbolos(estrutura_ts_parametros *tab_simb) {
	nodo_ts_parametros *pilha_aux;
	pilha_aux = tab_simb->top->prox;

	puts("| ID\t| LABEL\t| TIPO\t\t| CATEGORIA\t| NL\t| OFFSET\t| REF\t| QT. PARAM\t|");
    puts("|-----------------------------------------------------------------------------------------------|");
	while(pilha_aux != NULL) {
		printf("| %s\t", pilha_aux->id);

        if (pilha_aux->label == -1)
            printf("| X\t");
        else
            printf("| %d\t", pilha_aux->label);

		printf("| %s\t", pilha_aux->tipo);

        switch (pilha_aux->categoria) {
        case TIPO_VARIAVEL:
            printf("| VARIAVEL\t");
            break;
        case TIPO_PARAMETRO:
            printf("| PARAMETRO\t");
            break;
        case TIPO_PROCEDIMENTO:
            printf("| PROCEDIMENTO\t");
            break;
        case TIPO_FUNCAO:
            printf("| FUNCAO\t");
            break;
        case TIPO_LABEL:
            printf("| LABEL\t");
            break;
        default:
            break;
        }

		printf("| %d\t", pilha_aux->nivel_lexico);
		printf("| %d\t\t", pilha_aux->offset);

		if (pilha_aux->referencia == BY_REF)
            printf("| REF\t");
        else
            printf("| VAL\t");

		if (pilha_aux->struct_parametros != NULL) {
			printf("| %d\t\t|", (pilha_aux->struct_parametros->num_parametro) + 1);
		}
        else {
			printf("| 0\t\t|");
		}
		puts("");
		pilha_aux = pilha_aux->prox;
	}
    puts("|-----------------------------------------------------------------------------------------------|");
}
