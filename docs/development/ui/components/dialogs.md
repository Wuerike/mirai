# Diálogos

## Confirmação ou decisão com alternativas

[Dialog e ConfirmDialog](../../../../apps/ui/src/ui/Dialog.tsx) · [Confirmação](../../../../apps/ui/src/ui/Dialog.stories.tsx)

Use ConfirmDialog para uma decisão binária. Defina a pergunta em `title`,
o rótulo da ação em `confirm` e trate `onClose` e `onConfirm`.
Use `tone="danger"` para remoção, como em
[Projetos](../../../../apps/ui/src/projects/Catalog.tsx). Passe mensagens em
`children` e falha em `error`. Para mais opções use Dialog e
[DialogFooter](../../../../apps/ui/src/ui/Button.tsx), como em [Alterações não
salvas](../../../../apps/ui/src/files/UnsavedDialog.tsx). Cancelar vem primeiro
e recebe o foco inicial nas confirmações simples. Enquanto a operação está em andamento, o título recebe o
foco e o diálogo bloqueia outro envio, Escape e clique externo. Confira foco
inicial e retorno, Escape, busy e quebra sem inversão da ordem.

A história usa Dialog e DialogFooter por meio de ConfirmDialog. Confira o
[escopo da recuperação](../patterns/recovery.md#escopo-e-origem) e a
[interação com detalhes](../review/scenarios/recovery.md#diálogos-e-falhas-simultâneas).
