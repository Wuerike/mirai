# Texto e tradução

Escreva pelo objetivo da pessoa. Dê ao botão o nome da ação e à mensagem
a consequência relevante. Indique o recurso afetado quando houver mais
de uma origem. Use os [padrões a evitar](../patterns/anti-patterns.md)
para decidir se uma legenda, ícone ou explicação acrescenta informação.

## Onde declarar

1. Procure a intenção nos catálogos de [português](../../../../packages/contracts/src/i18n/pt-BR.ts)
   e [inglês](../../../../packages/contracts/src/i18n/en.ts). Reutilize uma chave
   quando o contexto e a finalidade coincidirem.
2. Para uma nova mensagem, mantenha a mesma chave e os argumentos
   correspondentes nos dois idiomas. Traduza a frase inteira para permitir
   que a ordem das palavras varie.
3. Use [t](../../../../apps/ui/src/settings/text.ts) no renderer. Passe nomes,
   caminhos e texto do provedor como argumentos literais. Para o nome e a
   descrição de uma preferência, use o [catálogo](../../../../packages/contracts/src/catalog.ts).
4. Confira o texto visível, o nome acessível, a dica e a quebra de linha
   em PT e EN. Inclua um valor longo e o menor contêiner aplicável.

## Erros

Diga o que falhou e o que continua disponível. Se o resultado for
desconhecido, explique como verificá-lo. Confira o [padrão de recuperação](../patterns/recovery.md)
e os limites do diagnóstico da área. Use dados fictícios nas histórias.
