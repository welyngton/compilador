PROGRAMA=compilator

lex: lexarq pilhas
	gcc lex.yy.c y.tab.c  pilhas.o -o $(PROGRAMA)

lexarq: yacc  
	lex -l --header-file=rarot05-wepra05_lex.h rarot05-wepra05_lex.l 

yacc: 
	bison rarot05-wepra05_bison.y -yd

pilhas: pilhas.h
	gcc -c pilhas.c 
	
clean: clear
clear:
	@rm -f *.o *~ $(PROGRAMA) $(PROGRAMA).h y.tab.c y.tab.h lex.yy.c rarot05-wepra05_lex.h rarot05-wepra05.log
	
