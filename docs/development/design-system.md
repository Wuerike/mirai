# Design System do Mirai

Use este índice para localizar a decisão que precisa tomar. Comece pelo
[desenvolvimento](ui-development.md) ou pela [revisão](ui-review.md).
A [API pública](../../apps/ui/src/ui/index.ts) reúne os controles compartilhados.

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
| Escolher uma superfície, estado ou contraste | [Cores e temas](ui/foundations/colors-and-themes.md) |
| Definir fonte, escala e truncamento | [Tipografia](ui/foundations/typography.md) |
| Dimensionar ações e separar grupos | [Espaçamento e densidade](ui/foundations/spacing-and-density.md) |
| Selecionar um símbolo ou aplicar a marca | [Ícones e marca](ui/foundations/icons-and-brand.md) |
| Nomear controles, anunciar mudanças e ordenar o foco | [Acessibilidade](ui/foundations/accessibility.md) |
| Escrever e traduzir mensagens | [Conteúdo](ui/foundations/content.md) |

## Contratos e exemplos

| Intenção | Família |
|---|---|
| Executar, expandir ou copiar | [Button, IconButton, Toolbar, Disclosure e CopyAction](ui/components/actions.md) |
| Digitar texto ou número | [Input e Textarea](ui/components/inputs.md) |
| Escolher um valor ou modo | [Check, Select, SegmentedControl e SearchChoice](ui/components/selection.md) |
| Abrir ações, opções ou painel não modal | [MenuButton, MenuItem, MenuOption, ContextMenu e AnchoredPanel](ui/components/menus.md) |
| Pedir decisão ou edição modal | [Dialog, DialogFooter e ConfirmDialog](ui/components/dialogs.md) |
| Estruturar a página e comunicar um estado | [Page, EmptyState e Notice](ui/components/feedback.md) |
| Alternar seção e abrir uma lateral | [RailAction](ui/components/navigation.md) |

## Padrões de composição

- [Formulários e preferências](ui/patterns/forms.md) para SettingsRow e PreferenceRow.
- [Espera](ui/patterns/loading.md) para LoadingStatus e atualização de dados.
- [Recuperação](ui/patterns/recovery.md) para Recovery, RecoveryLayer, RecoveryScope e RecoverySource.
- [Layout responsivo](ui/patterns/responsive-layout.md) para janelas e contêineres.
- [Padrões a evitar](ui/patterns/anti-patterns.md) para texto, ícones e indicadores redundantes.

## Funcionalidades e cenários

Combine a família compartilhada com a linha da tarefa. Em mudanças que
atravessam áreas, siga as dependências do comportamento alterado.

| Comportamento | Verificação |
|---|---|
| [Janela, painéis e abas](ui/features/workspace.md) | [Cenários de janela, painéis e abas](ui/review/scenarios/workspace.md) |
| [Inicialização e serviço](ui/features/startup.md) | [Cenários de inicialização e serviço](ui/review/scenarios/startup.md) |
| [Atividades e sessões](ui/features/activities.md) | [Cenários de atividades e sessões](ui/review/scenarios/activities.md) |
| [Agentes e modelos](ui/features/agents.md) | [Cenários de agentes e modelos](ui/review/scenarios/agents.md) |
| [Projetos](ui/features/projects.md) | [Cenários de projetos](ui/review/scenarios/projects.md) |
| [Explorador](ui/features/explorer.md) | [Cenários de explorador](ui/review/scenarios/explorer.md) |
| [Editor e busca no conteúdo](ui/features/editor.md) | [Cenários de editor e busca no conteúdo](ui/review/scenarios/editor.md) |
| [Git e diff](ui/features/git.md) | [Cenários de Git e diff](ui/review/scenarios/git.md) |
| [Conversa e compositor](ui/features/chat.md) | [Cenários de conversa e compositor](ui/review/scenarios/chat.md) |
| [Controles da sessão e comandos](ui/features/commands.md) | [Cenários de controles da sessão e comandos](ui/review/scenarios/commands.md) |
| [Configurações](ui/features/settings.md) | [Cenários de configurações](ui/review/scenarios/settings.md) |
| [Terminal](ui/features/terminal.md) | [Cenários de terminal](ui/review/scenarios/terminal.md) |
| [Atualizações](ui/features/updates.md) | [Cenários de atualizações](ui/review/scenarios/updates.md) |

Para uma mudança em avisos compartilhados, inclua os [cenários de recuperação](ui/review/scenarios/recovery.md).
Para criar ou retirar uma API, veja a [evolução dos componentes](ui/architecture/components.md#evolução-da-api).
Registre decisões novas conforme o [guia de manutenção](ui/architecture/documentation.md).
