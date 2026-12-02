// Exemplos por linguagem. Os de Pascal são os testes do trabalho original (rarot05-wepra05, 2011).
export const EXAMPLES = {
c: [
['fatorial.c', `#include <stdio.h>

/* Fatorial recursivo e iterativo */
int fat(int n) {
    if (n <= 1)
        return 1;
    return n * fat(n - 1);
}

int main() {
    int i;
    for (i = 1; i <= 6; i++) {
        printf("%d! = %d\\n", i, fat(i));
    }
    return 0;
}
`],
['mdc_referencia.c', `#include <stdio.h>

int contador = 0;   /* variável global */

/* troca dois valores usando passagem por referência */
void troca(int *a, int *b) {
    int aux = *a;
    *a = *b;
    *b = aux;
}

int mdc(int a, int b) {
    while (b != 0) {
        int r = a % b;
        a = b;
        b = r;
        contador++;
    }
    return a;
}

int main() {
    int x = 12, y = 90;
    troca(&x, &y);
    printf("x=%d y=%d\\n", x, y);
    printf("mdc = %d em %d passos\\n", mdc(x, y), contador);
    return 0;
}
`],
['primos.c', `#include <stdio.h>

int primo(int n) {
    int d;
    if (n < 2) return 0;
    for (d = 2; d * d <= n; d++)
        if (n % d == 0) return 0;
    return 1;
}

int main() {
    int n, k = 0;
    scanf("%d", &n);
    for (int i = 2; k < n; i++) {
        if (primo(i)) {
            printf("%d ", i);
            k++;
        }
    }
    printf("\\n");
    return 0;
}
`],
],
java: [
['Fatorial.java', `public class Main {
    static int fat(int n) {
        if (n <= 1) return 1;
        return n * fat(n - 1);
    }

    public static void main(String[] args) {
        for (int i = 1; i <= 6; i++) {
            System.out.println(i + "! = " + fat(i));
        }
    }
}
`],
['Fibonacci.java', `import java.util.Scanner;

public class Main {
    static int total = 0;

    static boolean par(int x) {
        return x % 2 == 0;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int a = 0, b = 1;
        while (n > 0) {
            System.out.print(a + " ");
            if (par(a)) total = total + a;
            int c = a + b;
            a = b;
            b = c;
            n--;
        }
        System.out.println();
        System.out.println("soma dos pares: " + total);
    }
}
`],
],
js: [
['fatorial.js', `// Fatorial recursivo
function fat(n) {
  if (n <= 1) return 1;
  return n * fat(n - 1);
}

for (let i = 1; i <= 6; i++) {
  console.log(i + "! =", fat(i));
}
`],
['closure.js', `// Função aninhada acessando variável da função externa:
// o compilador usa o ENCADEAMENTO ESTÁTICO para achar 'passo'
function contaAte(limite, passo) {
  let soma = 0;
  function avanca(x) {
    return x + passo;
  }
  let i = 0;
  while (i < limite) {
    soma += i;
    i = avanca(i);
  }
  return soma;
}

const n = Number(prompt("n?"));
console.log("soma:", contaAte(n, 3));
console.log("n é grande?", n > 10);
`],
],
python: [
['fatorial.py', `# Fatorial recursivo
def fat(n):
    if n <= 1:
        return 1
    return n * fat(n - 1)

for i in range(1, 7):
    print(i, "! =", fat(i))
`],
['collatz.py', `# Sequência de Collatz
def passos(n):
    k = 0
    while n != 1:
        if n % 2 == 0:
            n = n // 2
        else:
            n = 3 * n + 1
        k += 1
    return k

maior = 0
quem = 0
limite = int(input())
for x in range(1, limite + 1):
    p = passos(x)
    if p > maior:
        maior = p
        quem = x
print("até", limite, "o campeão é", quem, "com", maior, "passos")
`],
],
custom: [
['exemplo.por', `// Minha linguagem (configurável em Linguagem > Minha linguagem...)
funcao fat(n)
    se n <= 1 entao
        retorne 1
    fim
    retorne n * fat(n - 1)
fim

var i
para i de 1 ate 6 faca
    escreva(i, fat(i))
fim

var x <- 10
enquanto x > 0 e nao (x == 3) faca
    x <- x - 1
fim
escreva("parou em", x)
`],
],
pascal: [
 [
  "fatorial.pas",
  "program fatorial (input, output);\nvar i : integer;\n\nfunction fat(n : integer) : integer;\nbegin\n   if n <= 1 then\n      fat := 1\n   else\n      fat := n * fat(n - 1)\nend;\n\nbegin\n   for i := 1 to 6 do\n      writeln('fat(', i, ') =', fat(i))\nend.\n"
 ],
 [
  "5.pas",
  "program exemplo5 (input, output);\nvar n, k      : integer;\n   f1, f2, f3 : integer;\nbegin\n   read (n);\n   f1:=0; f2:=1; k:=1;\n   while k<=n do\n   begin\n      f3:=f1+f2;\n      f1:=f2;\n      f2:=f1+k;\n      k:=k+1\n   end;\n   write (n, f1)\nend.\n"
 ],
 [
  "7.1.pas",
  "program teste (input, output); \nvar m, n, s : integer;\nbegin\n   read(m,n);\n   s:=0;\n   while m<=n do\n   begin\n      s:=s+m*m;\n      write (m,s);\n      m:=m+1\n   end\n   \n\n   \nend.\n"
 ],
 [
  "7.2.pas",
  "program exemplo73 (input, output);\nvar n, s, i :  integer;\n   procedure soma;\n   var q : integer;\n   begin\n      q:=i*i;\n      if (i div 2) * 2 = i\n      then\n         s:=s+q\n      else\n         s:=s-q\n   end;\nbegin\n   read (n);\n   s:=0; i:=0;\n   while i<=n do\n   begin\n      soma; write(s); i:=i+1\n   end\nend.\n"
 ],
 [
  "7.3.pas",
  "program exemplo3 (input, output);\nvar z, t :  integer;\n   procedure g(t : integer);\n   var x :  integer;\n   begin\n      t:=2*t;\n      x:=2*t;\n      z:=x+1\n   end;\nbegin\n   z:=3;\n   t:=4;\n   g(t); write (z,t);\n   g(z); write (z,t);\n   g(t+z); write (z,t);\n   g(7); write (z,t)\nend.\n"
 ],
 [
  "7.4.pas",
  "program exemplo74 (input, output);\nvar z, x: integer;\n   procedure g(t:integer);\n   var y : integer;\n   begin\n      y:=t*t; z:=z+x+y;\n      write(z)\n   end;\n\n   procedure h (y : integer);\n   var x : integer;\n      procedure f(y : integer);\n      var t : integer;\n      begin\n         t:=z+x+y; g(t);\n         z:=t\n      end;\n   begin\n      x:=y+1;\n      f(x);\n      g(z+x)\n   end;\nbegin\n   z:=1;\n   x:=3;\n   h(x);\n   g(x);\n   write(x,z)\nend.\n"
 ],
 [
  "7.5.pas",
  "program exemplo75 (input, output);\nvar m,n :  integer;\nfunction f ( n : integer; var k:integer ) : integer;\nvar p, q : integer;\nbegin    \n   if n<2 then\n      begin \n         f:=n; k:=0\n      end\n   else\n      begin\n         f:=f(n-1,p) + f(n-2,q);\n         k:=p+q+1\n      end;\n   write (n, k)\nend;\nbegin\n   n:=f(3,m);\n   write(n, m)\nend.\n"
 ],
 [
  "8.5.pas",
  "program exemplo5 (input, output);\nvar n, k      : integer;\n    f1, f2, f3 : integer;\n\nbegin\n   read(n);\n   f1:=0; f2:=0; k:=1;\n   while k<=n do\n   begin\n      f3:=f1+f2;\n      f1:=f2;\n      f2:=f3;\n      k:=k+1\n   end;\n   write(n, f1)\nend.\n"
 ],
 [
  "8.6.pas",
  "program exemplo6(input, output);\nvar x, y :  integer;\n   procedure p;\n   var z : integer;\n   begin \n      z:=x; x:=x-1;\n      if z>1\n         then p\n      else y:=1;\n      y:=y*z\n   end;\nbegin\n   read (x);\n   p;\n   write (x,y)\nend.\n"
 ],
 [
  "8.7.pas",
  "program exemplo7(input, output);\nvar x, y :  integer;\nprocedure p;\nvar z : integer;\nbegin\n   z:=x; x:=x-1;\n   if z>1\n      then p\n   else y:=1;\n   y:=y*z\nend;\n\nprocedure q;\nvar s, t : integer;\nbegin\n   s:=x; t:=x-1; x:=t;\n   if s=0 then y:=1\n   else\n      if ( (s div 2)*2) = s\n         then q\n      else p;\n   y:=y*s\nend;\n\nbegin\n   read(x);\n   q;\n   write(y)\nend.\n"
 ],
 [
  "8.8.pas",
  "program exemplo8 (input, output);\nvar x, y :  integer;\n   procedure p;\n   var z :  integer;\n      procedure q;\n      var s :  integer;\n      begin\n         s:=z-1; x:=x-1;\n         if s=1\n            then  p\n            else y:=1;\n         y:=y*s\n      end;\n   begin\n      z:=x; x:=x-1;\n      if z>1\n         then p\n         else y:=1;\n      y:=y*z\n   end;\nbegin\n   read(x);\n   p;\n   write(y)\nend.\n"
 ],
 [
  "8.9.pas",
  "program exemplo9 (input, output);\nvar x, y :  integer;\n   procedure p(t : integer);\n   var z : integer;\n   begin\n      if t>1\n         then p(t-1)\n         else y:=1;\n      z:=y;\n      y:=z*t\n   end;\nbegin\n   read(x);\n   p(x);\n   write(y)\nend.\n"
 ],
 [
  "8.10.pas",
  "program exemplo1 (input, output);\nvar k : integer;\nprocedure p(    n : integer; var g:integer);\nvar h : integer;\nbegin\n   if n<2 then\n      g:=g+n\n   else\n   begin\n      h:=g;\n      p(n-1,h);\n      g:=h;\n      p(n-2, g)\n   end;\n   write(n,g)\nend;\nbegin\n   k:=0;\n   p(3,k)\nend.\n"
 ],
 [
  "8.12.pas",
  "program exemplo12 (input, output);\nvar x :  integer;\n\n   procedure p (var t :  integer);\n   label 100, 200; \n   var s :  integer;  \n      function f(z : integer): integer;\n      begin\n         if z<0 then\n            goto 200\n         else\n            if z=0 then\n               f:=2\n            else\n               f:=f(z-2)*z+1\n      end;\n   \n\n   begin\n      100:\n      s:=f(t);\n      t:=s;\n      if t<x then\n         goto 100;\n      200:\n          x:=x-1\n   end;\n\n   procedure r;\n      procedure q;\n      var y : integer;\n      begin\n         read (y);\n         p(y);\n         write(y)\n      end;\n   \n   begin\n      q\n   end; \n\nbegin\n   read(x);\n   r\nend.\n"
 ]
],
};
