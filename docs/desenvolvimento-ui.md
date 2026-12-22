# Desenvolvimento da interface do Mirai

O renderer React é compartilhado pelas janelas do Electron. Parta do
[índice de contratos](design-system.md), da [API pública](../apps/ui/src/ui/index.ts)
e das histórias da família. Compare o [renderer](../apps/ui/src/main.tsx) com a
[configuração do catálogo](../.storybook/preview.tsx) ao investigar diferenças.

## Como escolher

1. Procure uma composição existente. Para preferências persistidas, consulte
   [PreferenceRow e SettingsRow](../apps/ui/src/settings/SettingsRow.tsx) e o
   [catálogo de preferências](../packages/contracts/src/catalog.ts). Para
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

Execute os comandos na raiz. Confira a versão do Node e os scripts em
[package.json](../package.json). Use `npm ci` em checkout novo.

- Na edição, rode o teste afetado. Abra `npm run storybook` para comparar
  variantes na porta 6006. Confira português e inglês ao mudar texto ou largura.
- Ao concluir, use a [skill ui-review](../.agents/skills/ui-review/SKILL.md).
  Prefira `quick` para o ajuste local, `feature` para o fluxo e `component`
  para a API compartilhada. Para mudanças compartilhadas, compare pelo menos
  dois consumidores em regiões e densidades diferentes e inclua alto contraste.
  Se houver menos usos, examine os disponíveis e registre a limitação.
- Na integração, siga os [comandos da CI](design-system.md#verificação-na-integração).
  Rode `npm run check` para tipos, lint e build. Para o catálogo, execute
  `npm run build:storybook` e `npm run test:ui` com Chrome disponível.
- Para fluxos do aplicativo, use o [harness do Electron](../apps/desktop/test/harness.mjs)
  com sessão gráfica, perfil temporário e serviços simulados. Evite perfis
  pessoais, agentes reais e dados externos. Remova `ELECTRON_RUN_AS_NODE`
  apenas do processo de teste. Após o build, escolha casos de
  `node --test --test-name-pattern="SET-APPEARANCE" apps/desktop/test/experience.mjs`
  ou `node --test apps/desktop/test/theme-selection.mjs`. Reserve
  `npm run test:desktop` para validação ampla.

## Como manter

Ao alterar interações compartilhadas, atualize o contrato, o exemplo
executável e o cenário correspondente em [test-ui.mjs](../scripts/test-ui.mjs).
Antes de retirar uma API, migre os consumidores, testes e histórias e remova
as regras substituídas. Siga os [critérios de evolução e custo](design-system.md#evolução-e-custo-das-verificações).
Ao encerrar, registre decisões duráveis no contrato e no exemplo. Deixe
pendências reproduzíveis no acompanhamento da tarefa.
