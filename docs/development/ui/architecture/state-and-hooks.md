# Estado e hooks

## Quem mantém o estado

| Caso | Onde manter |
|---|---|
| Destaque, abertura ou texto temporário de um único controle | No componente, enquanto sua montagem coincidir com a duração da interação. |
| Seleção exibida em vários lugares | No ancestral que coordena os consumidores. Passe valor e evento. Derive a apresentação do valor atual. |
| Rascunho, operação ou falha que sobrevive ao fechamento de um menu | Na funcionalidade responsável. A [camada de recuperação](../patterns/recovery.md) pode mover a apresentação no DOM. |
| Preferência persistida | No fluxo de [configurações](../../../../apps/ui/src/settings/profile.ts). Diferencie a edição local do valor confirmado. |
| Dados externos observados por vários consumidores | Reutilize a fonte do domínio e delimite a chave, a inscrição e a limpeza. |

## Quando extrair

Separe um hook quando a coordenação de efeitos, referências e eventos
tiver um ciclo de vida próprio. Mantenha a transformação de dados em
funções puras. Por exemplo, [useAgentInventory](../../../../apps/ui/src/settings/useAgentInventory.ts)
coordena a detecção e [agentDetection](../../../../apps/ui/src/settings/agentDetection.ts)
confere a resposta.

## Operações assíncronas

- Associe a resposta ao ambiente, recurso e revisão de origem aplicáveis.
  Uma troca de seleção pode invalidar o resultado que está chegando.
  Veja as chaves de [useModelCatalog](../../../../apps/ui/src/chat/useModelCatalog.ts).
- Desfaça inscrições e temporizadores ao trocar de origem ou desmontar.
  Preserve o trabalho que precisa continuar fora de vista.
- Bloqueie envios concorrentes incompatíveis. Em caso de resposta perdida,
  confira a [evidência da operação](../../architecture/behavior.md)
  antes de repetir uma escrita.
- Teste resposta imediata, demorada, fora de ordem e após fechar e reabrir.
  Confira a [espera](../patterns/loading.md), o foco e o conteúdo final.
