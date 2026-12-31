# Ações e grupos

## Ação com texto ou ícone

[Button e IconButton](../../../../apps/ui/src/ui/Button.tsx) · [Variantes](../../../../apps/ui/src/ui/Button.stories.tsx)

Use texto para decisões e ícone para ações reconhecíveis. Em IconButton,
forneça `label` para o nome acessível e inclua o atalho em `title` quando
aplicável. Enter e Espaço ativam. Tab mostra foco. Use `aria-pressed` em
alternâncias. Tanto `disabled` quanto `loading` bloqueiam a ativação.
O tipo padrão é `button`. Use `type="submit"` explicitamente em
[formulários](../../../../apps/ui/src/workspaces/WorkspaceForm.tsx). Preserve `ref`
e eventos tipados. Em bloqueios breves durante o salvamento, `deferDisabledFeedback`
adia a mudança de opacidade por 200 ms. A ação fica bloqueada imediatamente.

Use `secondary` por padrão, `primary` para a decisão principal, `danger`
para remoção, `ghost` para baixo destaque e `link` para ação em texto.
Para respostas com descrição, veja [opções na conversa](../features/chat.md#conversa-e-histórico).
Respeite a [densidade do grupo](../foundations/spacing-and-density.md).

## Barra de ferramentas

[Toolbar](../../../../apps/ui/src/ui/Button.tsx) · [Explorador](../../../../apps/ui/src/explorer/ExplorerTabs.stories.tsx)

Grupo nomeado com Tab nativo. Use `wrap` no [editor
Markdown](../../../../apps/ui/src/files/MarkdownEditor.tsx) para quebrar a barra
em linhas e preservar a ordem dos comandos. A [busca de
arquivos](../../../../apps/ui/src/explorer/ExplorerSearch.tsx) reúne o campo e o
botão de fechar somente enquanto a busca está aberta. Confira a abertura pelo menu
de contexto da aba Arquivos e pelo atalho de busca.

## Expansão de detalhes

Em [Controles da conversa](../../../../apps/ui/src/ui/Button.stories.tsx),
[Disclosure](../../../../apps/ui/src/ui/Button.tsx) com `tool` reúne verbo, alvo
e seta numa ação de 24 px. Confira expansão por teclado e clique na seta em
chamadas, resultados avulsos e subagentes. O caminho de arquivo continua como
ação irmã para abrir o arquivo sem expandir a linha.

## Cópia

Use [CopyAction](../../../../apps/ui/src/ui/CopyAction.tsx) para oferecer a
cópia explícita de uma edição. Preserve a edição e anuncie o resultado.
Ao mudar o texto, descarte o retorno anterior. Confira o caso de
[perda da origem](../patterns/recovery.md#teclado-e-anúncios).
