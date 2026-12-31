# Campos de texto

## Uma linha

[Input](../../../../apps/ui/src/ui/Input.tsx) · [Preferências](../../../../apps/ui/src/settings/Settings.stories.tsx)

Campo simples com label vinculado ou aria-label, texto livre, número, URL ou
busca. Use aria-invalid com mensagem de erro. Preserve onChange e ref como em
[Salvar arquivo](../../../../apps/ui/src/files/SaveUntitledDialog.tsx).

## Várias linhas

[Textarea](../../../../apps/ui/src/ui/Input.tsx) · [Conversa](../../../../apps/ui/src/chat/Conversation.stories.tsx)

Texto de várias linhas. Vincule label por id ou use aria-label. Em campos dentro
de label, use wrapped. O formulário escolhe o atalho para enviar, como em
[Commit](../../../../apps/ui/src/explorer/Changes.tsx).

Veja [formulários](../patterns/forms.md) para associar erro, descrição e
restauração. Para valores predefinidos consulte [seleção](selection.md).
