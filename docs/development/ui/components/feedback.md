# Páginas e avisos

## Estrutura e ausência de conteúdo

[Page, EmptyState e Notice](../../../../apps/ui/src/ui/Page.tsx) · [Preferências](../../../../apps/ui/src/settings/Settings.stories.tsx)

Uma página tem título e ações. EmptyState explica a ausência e o próximo passo.
Notice separa informação, aviso e falha com texto e role adequado. Compare
[Configurações](../../../../apps/ui/src/settings/Settings.tsx),
[Conversa](../../../../apps/ui/src/chat/Conversation.tsx) e [área de
trabalho](../../../../apps/ui/src/App.tsx).

## Falhas durante a tarefa

Quando o conteúdo continuar disponível, siga o
[padrão de recuperação](../patterns/recovery.md). Para uma consulta em curso,
veja [espera](../patterns/loading.md).
