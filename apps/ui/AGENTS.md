# Interface do Mirai

Comece pelo [índice de contratos](src/ui/README.md), pela [API pública](src/ui/index.ts)
e pelos exemplos `*.stories.tsx` de cada família. Execute `npm run storybook` na
raiz para comparar variantes. Use `npm run build:storybook` para validar o catálogo.

1. Procure primeiro uma composição existente. Para preferências, consulte
   [SettingsRow](src/settings/SettingsRow.tsx). Para exclusões, procure ConfirmDialog.
2. Importe de `../ui` nas funcionalidades. Dentro da biblioteca use o módulo
   diretamente. Prefira o padrão, depois uma variante e depois uma composição.
   Acrescente uma opção só com um consumidor real e exemplo executável.
3. O grupo define densidade e disposição. Preserve o tamanho herdado e os
   tokens semânticos. Mantenha seleção, arraste, atalhos, nomes acessíveis e
   retorno de foco. Documente exceções com o motivo e quando rever.
4. Verifique o estado renderizado em português e inglês quando mudar texto
   ou largura. Para mudanças compartilhadas compare ao menos dois consumidores
   e inclua alto contraste. Use a [skill ui-review](../../.agents/skills/ui-review/SKILL.md).
5. Rode `npm run check` na integração. Após o build, escolha casos de
   `node --test --test-name-pattern="SET-APPEARANCE" apps/desktop/test/experience.mjs`
   ou `node --test apps/desktop/test/theme-selection.mjs`. No terminal do
   Electron, remova ELECTRON_RUN_AS_NODE apenas do processo de teste.
   Reserve `npm run test:desktop` para validação ampla.

Antes de retirar uma API, migre os consumidores, testes e histórias e remova
as regras substituídas. A [metodologia](../../docs/design-system-ia.md)
detalha os critérios para exceções e custo de verificações.

Na integração, siga os [comandos da CI](src/ui/README.md#verificação-na-integração).
Ao alterar interações compartilhadas, mantenha o exemplo executável e o cenário
correspondente em `scripts/test-ui.mjs`. Para fluxos do aplicativo, use os
testes de `apps/desktop/test` com perfil temporário.
