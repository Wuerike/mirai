# Formulários e preferências

## Linhas de preferências

[SettingsGroup e SettingsRow](../../../../apps/ui/src/settings/SettingsRow.tsx) · [Preferências](../../../../apps/ui/src/settings/Settings.stories.tsx)

A linha associa nome, descrição, valor, erro e restauração. Mostre o nome uma vez
e ligue o rótulo ao campo por id. Para campos com descrição, use
`aria-describedby={settingDescription(id, hasError)}` e mantenha o erro vinculado
só enquanto estiver visível. Nas abas com salvamento automático, reserve a mesma
linha do cabeçalho para a orientação e o estado da gravação. Ao alterar o valor,
mostre a ação lateral de restaurar sem acrescentar texto ou mudar a altura da
linha. As seções de Configurações abrem no topo e compartilham uma coluna central
de até 768 px. A linha do título reserva no mínimo 32 px, com ou sem menu. Alterne
entre Atalhos e Arquivamento e confira se o título e as bordas dos cartões
continuam alinhados ao aparecer a barra de rolagem. Confirme empilhamento no
contêiner estreito, rótulos longos e busca sem resultados.

Para uma preferência persistida, use `PreferenceRow` com a chave do
[catálogo](../../../../packages/contracts/src/catalog.ts). A linha obtém o nome,
a descrição e a restauração do catálogo. Use `SettingsRow` para os demais casos.

Separe validação local, recusa da gravação e gravação sem confirmação.
Preserve a edição durante a [recuperação](recovery.md). Confira os
[cenários de configurações](../review/scenarios/settings.md) e as
[migrações de perfil](../../database-migrations.md) quando mudar dados salvos.
