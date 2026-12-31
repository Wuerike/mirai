# Manutenção dos guias de interface

Cada decisão tem uma página de referência. Ao alterar uma regra, atualize
essa página e use links nas demais. Consulte o [índice](../../design-system.md)
para localizar a família e a área. Os guias de [desenvolvimento](../../ui-development.md)
e [revisão](../../ui-review.md) orientam a leitura sob demanda.

## Que tipo de informação registrar

| Tipo | Como escrever |
|---|---|
| Regra | Descreva o comportamento exigido e a condição em que se aplica. A revisão pode apontar uma quebra. |
| Recomendação | Use “prefira” e explique o critério para escolher uma alternativa. |
| Exceção | Registre escopo, motivo e quando reavaliar. Confira os [controles locais](components.md#limites-dos-controles-locais). |
| Exemplo | Associe a história ao uso real e destaque diferenças da simulação. Uma escolha incidental da tela não cria uma regra. |

Uma decisão em aberto fica na tarefa. Ao aprová-la, atualize o contrato.
Retire regras, exceções e referências obsoletas ao migrar o último uso.

## Modelos para novas seções

Escolha os itens aplicáveis. Use títulos descritivos que possam receber links.

- **Componente** — finalidade e alternativas, combinações permitidas,
  aparência e densidade, estados, teclado, foco e nome acessível, exemplos
  de uso e como verificar. Deixe a assinatura exata no tipo TypeScript.
- **Funcionalidade** — responsabilidade e módulo de origem, controles
  usados, comportamento esperado, transições, falhas e exceções,
  histórias e vínculo com o roteiro. Exemplo em [Git](../features/git.md).
- **Cenário** — quando executar, pré-requisitos específicos, história,
  teste automatizado, passos manuais e resultados observáveis.
  Exemplo em [commit](../review/scenarios/git.md#recuperação-do-commit).
  Reutilize as [condições de revisão](../review/environments.md).

## Como manter a navegação

Ao criar uma área, vincule contrato e cenários nas duas direções e
acrescente uma linha ao índice. Quando uma página misturar decisões
consultadas separadamente, divida por responsabilidade. Prefira títulos
curtos, arquivos em minúsculas separados por hífen e links relativos.

Preserve os pontos de entrada das skills. Ao mover uma seção, procure
referências ao nome antigo, confira os exemplos e execute `npm run check:docs`.
Para mudanças no roteiro, exercite um ajuste pontual e uma auditoria de
categoria. Confira se outra pessoa consegue localizar a regra, o exemplo
e a cobertura pendente.
