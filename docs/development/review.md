# Revisão do Mirai

Reconstrua o resultado esperado a partir do pedido e das decisões aprovadas.
Leia as mudanças, inclusive arquivos novos, e siga os consumidores afetados.
Em auditoria, investigue também fora do diff.

## Escolha do alcance

Use o menor alcance que cubra o risco. Amplie quando a decisão for compartilhada.

| Modo | O que conferir |
|---|---|
| `quick` | Caso alterado e um uso vizinho. |
| `feature` | Tarefa da entrada ao resultado, incluindo cancelamento, falha e retomada. |
| `screen` | Tela em largura crítica e ampla, com painéis, textos longos e sobreposições. |
| `component` | Contrato, variantes e dois consumidores distintos, ou todos se houver menos. |
| `category` | Todos os usos com a mesma finalidade no escopo, inclusive alternativas locais e nativas. Identifique exceções. |
| `theme` | Estados e superfícies representativas em cada tema solicitado. |
| `full` | Todas as áreas nas dimensões escolhidas. Na revisão completa da UI, cubra os seis focos, fluxos críticos na plataforma real e todos os temas. |

## Dimensões da revisão

Combine conforme o impacto, inclusive quando a mudança começa no serviço.

- [Arquitetura e código](review/architecture.md). Quem decide? Algum consumidor duplica a regra ou contorna o contrato?
- [Comportamento](architecture/behavior.md). O teste direto confirma o efeito na origem e exclui efeitos indevidos? A integração preserva a tarefa?
- [Interface](review/visual.md). Compare o [Design System](ui/design-system.md), a história e o uso real nos [ambientes pertinentes](review/environments.md).
- [Interação](review/interaction.md) e [acessibilidade](review/accessibility.md). A pessoa consegue concluir e retomar a tarefa?
- [Documentação](architecture/documentation.md). O guia ajuda a tomar uma decisão recorrente? As referências levam à implementação atual?

## Evidência e resultado

Compare um caso válido e o limite de risco. [Localize os testes](validation.md#como-encontrar-regressões)
e execute as [verificações pertinentes](validation.md). Em implementação, corrija a causa
e repita o caso. Em revisão somente de leitura, relate os achados.

Priorize regressões. Indique local, impacto, como reproduzir e o resultado
esperado. Separe sugestões de falhas demonstradas. Informe o alcance,
o que exercitou e as lacunas, por superfície e tema quando aplicável.
