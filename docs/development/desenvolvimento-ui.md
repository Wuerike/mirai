# Desenvolvimento da interface do Mirai

O renderer React é compartilhado pelas janelas do Electron. Parta do
[índice de contratos](design-system.md), da [API pública](../../apps/ui/src/ui/index.ts)
e das histórias da família. Compare o [renderer](../../apps/ui/src/main.tsx) com a
[configuração do catálogo](../../.storybook/preview.tsx) ao investigar diferenças.

## Como escolher

1. Procure uma composição existente. Para preferências persistidas, consulte
   [PreferenceRow e SettingsRow](../../apps/ui/src/settings/SettingsRow.tsx) e o
   [catálogo de preferências](../../packages/contracts/src/catalog.ts). Para
   exclusões, procure ConfirmDialog.
2. Nas funcionalidades, importe pela entrada pública, por exemplo `../ui`.
   Dentro da biblioteca, use o módulo diretamente. Prefira o componente
   padrão, depois uma variante e depois uma composição de componentes.
   Se ainda faltar algo, estenda a API de forma compatível. Crie um componente
   para uma responsabilidade distinta. Mostre o uso real e o exemplo executável.
   Mantenha a lógica de negócio na funcionalidade.
3. O grupo define densidade e disposição. Preserve o tamanho herdado e os
   [tokens semânticos](design-system.md#tokens-e-layout). Mantenha seleção,
   arraste, atalhos, nomes acessíveis e retorno de foco. Antes de abrir uma
   exceção, registre motivo, escopo e condição de revisão nos
   [contratos](design-system.md#limites-dos-controles-locais).
4. Ao alterar preferências salvas, siga as [migrações de perfil](migracoes.md).
   Confira leitura de dados anteriores, valores inválidos, perfil novo,
   gravação e reabertura.

## Como verificar

Siga a [revisão manual](validacao.md#revisão-manual-da-interface) e os
[critérios de integração](design-system.md#verificação-na-integração).
Para um ajuste local, confira o estado alterado e uma interação vizinha.
Para uma mudança compartilhada, compare consumidores em regiões distintas
e inclua alto contraste. Registre qualquer limite da amostra.

## Como manter

Ao alterar interações compartilhadas, atualize o contrato, o exemplo
executável e o roteiro de revisão.
Antes de retirar uma API, migre os consumidores e histórias e remova
as regras substituídas. Siga os [critérios de evolução e custo](design-system.md#evolução-e-custo-das-verificações).
Ao encerrar, registre decisões duráveis no contrato e no exemplo. Deixe
pendências reproduzíveis no acompanhamento da tarefa.
