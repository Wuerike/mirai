# Decisões de arquitetura a evitar

## Restrições

| Não faça | Motivo e alternativa |
|---|---|
| Copiar uma regra de negócio para cada consumidor | Os resultados podem divergir. Centralize a decisão no domínio e passe o resultado ao consumidor. |
| Repetir uma escrita porque a resposta se perdeu | O efeito pode ter ocorrido. [Verifique a operação original](behavior.md). |
| Usar o último estado selecionado como destino de uma resposta antiga | Vincule a resposta ao recurso e à revisão de origem. Veja [estado e hooks](../ui/architecture/state-and-hooks.md). |
| Contornar a API pública para acessar um detalhe de implementação | Use o contrato disponível ou evolua a API com seus consumidores. Veja os [limites da biblioteca](../ui/architecture/components.md#contratos-visuais). |

## Recomendações

Prefira uma abstração local enquanto só uma tarefa depender dela. Uma aparência
semelhante por si só não justifica reunir duas operações. Antes de mover um
auxiliar para [contracts](../../../packages/contracts/src/), identifique o
acordo entre camadas que ele representa. Se o motivo de uma exceção não for evidente,
[explique junto ao uso](documentation.md).
