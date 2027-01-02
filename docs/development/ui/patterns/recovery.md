# Avisos de recuperação

Use [Recovery](../../../../apps/ui/src/ui/Recovery.tsx) quando a falha surgir
durante a tarefa. Preserve a edição e a posição dos controles. Explique em PT
e EN o impacto confirmado e a próxima ação. Se o [resultado estiver em aberto](../../architecture/behavior.md),
ofereça uma consulta. Reserve **Tentar de novo** para repetições seguras.

## Escopo e origem

- Mantenha estado e ações na funcionalidade. Monte `Recovery` enquanto durar a falha, na `RecoveryLayer` mais próxima que continue acessível. Dentro de um diálogo, respeite o escopo modal.
- Use `RecoveryLayer inherit` para delegar à camada externa e `RecoveryScope active` para suspender avisos de superfícies ocultas. Prefira `Recovery local` quando a mensagem ocupar o lugar do conteúdo indisponível.
- Identifique o recurso por `source`, `RecoverySource.Provider` ou pelo título do aviso. Proteja áreas essenciais sem controle nativo com `data-recovery-protect`. Preserve o acesso à edição e à correção mesmo com vários avisos.

## Teclado e anúncios

Abra sem tomar foco. Anuncie apenas mensagens alteradas, com `status` para
atualizações e `alert` para recusas urgentes. Vincule erros aos campos.

Escape respeita a composição de texto e fecha uma camada por vez. Ao resolver
o aviso em foco, prefira o próximo aviso ou devolva o foco à origem visível.
Respeite o foco já transferido. Se a edição perder a origem, ofereça cópia
explícita. Nunca copie automaticamente.

Compare as [histórias](../../../../apps/ui/src/ui/Recovery.stories.tsx)
com a [revisão de interação](../../review/interaction.md).
