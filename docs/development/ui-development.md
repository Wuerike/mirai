# Desenvolvimento da interface do Mirai

O renderer React é compartilhado pelas janelas do Electron. Parta do
[índice de contratos](design-system.md), da [API pública](../../apps/ui/src/ui/index.ts)
e das histórias da família. Compare o [renderer](../../apps/ui/src/main.tsx) com a
[configuração do catálogo](../../.storybook/preview.tsx) ao investigar diferenças.

## Como escolher

Consulte os [padrões a evitar](ui-anti-patterns.md) ao escolher textos,
ícones e indicadores de estado. Confira as exceções no contrato da família.

1. Procure uma composição existente. Para preferências persistidas, consulte
   [PreferenceRow e SettingsRow](../../apps/ui/src/settings/SettingsRow.tsx) e o
   [catálogo de preferências](../../packages/contracts/src/catalog.ts). Para
   exclusões, procure ConfirmDialog.
2. Nas funcionalidades, importe pela entrada pública, por exemplo `../ui`.
   O Biome restringe imports internos fora da biblioteca, com exceção de
   `format` e `useAction`. Dentro da biblioteca, use o módulo diretamente. Prefira o componente
   padrão, depois uma variante e depois uma composição de componentes.
   Se ainda faltar algo, estenda a API de forma compatível. Crie um componente
   para uma responsabilidade distinta. Mostre o uso real e o exemplo executável.
   Mantenha a lógica de negócio na funcionalidade.
3. O grupo define densidade e disposição. Preserve o tamanho herdado e os
   [tokens semânticos](design-system.md#tokens-e-layout). Mantenha seleção,
   arraste, atalhos, nomes acessíveis e retorno de foco. Antes de abrir uma
   exceção, registre motivo, escopo e condição de revisão nos
   [contratos](design-system.md#limites-dos-controles-locais).
4. Ao alterar preferências salvas, siga as [migrações de perfil](database-migrations.md).
   Confira leitura de dados anteriores, valores inválidos, perfil novo,
   gravação e reabertura.

## Como manter

Ao alterar o comportamento da interface, atualize o contrato, a história e o
roteiro de revisão conforme os [critérios de evolução da API](design-system.md#evolução-da-api).
Antes de retirar uma API, migre os consumidores e histórias e remova
as regras substituídas.

## Como verificar

Confira tipos e lint com os [comandos de validação](validation.md#na-máquina-de-desenvolvimento).
Escolha o [alcance da revisão](ui-review.md#escolha-do-alcance) e abra os
[ambientes de revisão manual](validation.md#revisão-manual-da-interface)
necessários para conferir o resultado renderizado.
