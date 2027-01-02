# Formulários e preferências

Para preferências persistidas, use `PreferenceRow` com a chave do
[catálogo](../../../../packages/contracts/src/catalog.ts) para obter nome,
descrição e restauração. Para outras linhas, use
[SettingsRow](../../../../apps/ui/src/settings/SettingsRow.tsx).

Associe o rótulo ao campo por id. Use `settingDescription(id, hasError)`
em `aria-describedby` para vincular descrição e erro enquanto visíveis.
Reserve espaço para restauração e estado da gravação sem deslocar os campos.
Confira rótulos longos e empilhamento nas [histórias](../../../../apps/ui/src/settings/Settings.stories.tsx).

Diferencie validação local, recusa e gravação sem confirmação.
Preserve a edição durante a [recuperação](recovery.md).
