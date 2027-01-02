# Design System do Mirai

Use este índice para localizar a decisão que precisa tomar. Comece pelo
[desenvolvimento](../development.md) ou pela [revisão](../review.md).
A [API pública](../../../apps/ui/src/ui/index.ts) reúne os controles compartilhados.

## Princípios

- A funcionalidade decide o que acontece e mantém o estado da tarefa.
- O contêiner distribui as ações e define a densidade. Cada controle cuida
  da própria geometria, do desenho e da interação que oferece.
- A mesma finalidade visual usa o mesmo papel semântico. Preserve as
  diferenças entre foco, seleção, aviso e erro também sem cor.
- Preserve a edição, o foco e a possibilidade de recuperar uma falha.
  Exponha uma confirmação pendente antes de oferecer outra execução.

## Fundamentos

| Decisão | Referência |
|---|---|
| Escolher uma superfície, estado ou contraste | [Cores e temas](foundations/colors-and-themes.md) |
| Definir fonte, escala e truncamento | [Tipografia](foundations/typography.md) |
| Dimensionar ações e separar grupos | [Espaçamento e densidade](foundations/spacing-and-density.md) |
| Selecionar um símbolo ou aplicar a marca | [Ícones e marca](foundations/icons-and-brand.md) |
| Nomear controles, anunciar mudanças e ordenar o foco | [Acessibilidade](foundations/accessibility.md) |
| Escrever e traduzir mensagens | [Conteúdo](foundations/content.md) |

## Contratos e exemplos

| Intenção | Família |
|---|---|
| Executar, expandir ou copiar | [Button, IconButton, Toolbar, Disclosure e CopyAction](components/actions.md) |
| Digitar texto ou número | [Input e Textarea](components/inputs.md) |
| Escolher um valor ou modo | [Check, Select, SegmentedControl e SearchChoice](components/selection.md) |
| Abrir ações, opções ou painel não modal | [MenuButton, MenuItem, MenuOption, ContextMenu e AnchoredPanel](components/menus.md) |
| Pedir decisão ou edição modal | [Dialog, DialogFooter e ConfirmDialog](components/dialogs.md) |
| Estruturar a página e comunicar um estado | [Page, EmptyState e Notice](components/feedback.md) |
| Alternar seção e abrir uma lateral | [RailAction](components/navigation.md) |

## Padrões de composição

- [Formulários e preferências](patterns/forms.md) para SettingsRow e PreferenceRow.
- [Espera](patterns/loading.md) para LoadingStatus e atualização de dados.
- [Recuperação](patterns/recovery.md) para Recovery, RecoveryLayer, RecoveryScope e RecoverySource.
- [Layout responsivo](patterns/responsive-layout.md) para janelas e contêineres.
- [Padrões a evitar](patterns/anti-patterns.md) para texto, ícones e indicadores redundantes.

## Implementação

- [Organização da interface](architecture/code-organization.md) e [estado e hooks](architecture/state-and-hooks.md).
- [Contratos visuais](architecture/components.md#contratos-visuais), [evolução da API](architecture/components.md#evolução-da-api) e [estilos](architecture/styles.md).
- [Exemplos no Storybook](architecture/storybook.md).
