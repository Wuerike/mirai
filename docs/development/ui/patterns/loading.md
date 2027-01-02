# Espera e atualização

## Consulta sem dados

[LoadingStatus](../../../../apps/ui/src/ui/LoadingStatus.tsx) · [Catálogo de preferências](../../../../apps/ui/src/chat/ModelCatalogPanel.stories.tsx)

Monte o indicador durante a consulta com um rótulo traduzido. Ele anuncia a espera
após 200 ms e cancela o aviso se a consulta terminar antes. Em alto contraste,
preserve a abertura do círculo mesmo com movimento reduzido.

## Dados já disponíveis

Preserve a leitura durante a atualização. Bloqueie ações incompatíveis
com o pedido em curso e evite deslocar os controles. Descarte respostas
de uma seleção anterior. No [inventário de agentes](../../../../apps/ui/src/settings/useAgentInventory.ts), diferencie
a detecção inicial da atualização de agentes.

Em [ações](../components/actions.md), diferencie o bloqueio imediato da
mudança visual adiada. Confira resposta imediata, espera, cancelamento
e falha. Ao terminar, retire o indicador inclusive se o painel fechar.
