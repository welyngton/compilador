#!/bin/bash
# Trabalho de compiladores 2011
# Professor Spinosa
# Alunos Rafael Rotelok e Welyngton Dal Prá
# script de teste para rodar os arquivos 
#
	cd pascal
	var=$(ls -la | tr -s " " | cut -d " " -f8)
	cd ..
	echo "" > rarot05-wepra05.log
	for i in $var
	   do
	    echo "Programa nome $i" >> rarot05-wepra05.log
	    ./compilator pascal/$i | tr -s '\n' | tr -s " " | tr -s "/t"  >> rarot05-wepra05.log 2> rarot05-wepra05-err.log
	    echo "\n" >> rarot05-wepra05.log
	   done
	
#
#

