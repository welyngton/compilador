%{
#include <stdio.h>

#include "y.tab.h"

int linha_atual = 1;
char token[255];
%}

NUMEROS             [0-9]
ALFABETO            [A-Za-z]
VARIAVEL_USUARIO    [A-Za-z][A-Za-z0-9]

RE_INTEIRO          {NUMEROS}+

RE_BEGIN            begin
RE_END              end

RE_WRITE            "writeln"|"write"
RE_READ             "readln"|"read"

RE_VARIAVEL_USUARIO {VARIAVEL_USUARIO}*     /* Variavel criada pelo usuario. */

RE_FIM_INSTRUCAO    [;]

%%
[ \t\n] 
[Pp]rogram  {   return PROGRAM; }

\,          {   return VIRGULA; }
\:          {   return DOIS_PONTOS; }
\.          {   return PONTO;   }

{RE_FIM_INSTRUCAO}  {  return FIM_INSTRUCAO; }

{RE_INTEIRO}    {   strcpy(token, yytext);
                    return NUMERO;  }

{RE_BEGIN}      {   return BEGIN_N; }
{RE_END}        {   return END_N; }

if      {   return IF;  }
else    {   return ELSE;    }
while   {   return WHILE;   }
goto	    {   return GOTO;    }

then    {   return THEN;    }
do      {   return DO;  }

var         {   return VAR; }
procedure   {   return PROCEDURE;   }
function    {   return FUNCTION;    }
label       {   return LABEL;   }

integer     {   strcpy(token, yytext);
                return INTEGER; }
boolean     {   strcpy(token, yytext);
                return BOOLEAN; }

\+      {   return OP_MAIS;    }
\-      {   return OP_MENOS;   }
\*      {   return OP_VEZES;   }
div     {   return OP_DIV; }
\:\=    {   return OP_SET;  }

\=      {   return COMP_IGUAL;   }		
\<\>    {   return COMP_DIFERENTE;   }
\<      {   return COMP_MENOR;   }
\>      {   return COMP_MAIOR;   }
\>\=	    {   return COMP_MAIOR_IGUAL; }		
\<\=	    {   return COMP_MENOR_IGUAL; }
and     {   return COMP_AND; }
or      {   return COMP_OR;  }
not     {   return COMP_NOT; }

{RE_WRITE}  {   return WRITE;   }
{RE_READ}   {   return READ;    }

\(      {   return ENCAP_PARENT_ABRE; }
\)      {   return ENCAP_PARENT_FECHA;    }

{RE_VARIAVEL_USUARIO}   {   strcpy(token, yytext);
                            return IDENTIFICADOR;   }

%%
