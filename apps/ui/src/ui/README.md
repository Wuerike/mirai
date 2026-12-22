# Design System do Mirai

A [entrada pública](index.ts) reúne as primitivas do renderer. Na raiz,
`npm run storybook` abre o catálogo local na porta 6006. Escolha a paleta e o
idioma na barra superior. Compare em largura normal e em 320 px. As histórias
usam a [mesma entrada de estilos](../styles.ts) do aplicativo e dados locais.
Os exemplos de tela demonstram estrutura e estados. Integrações com Git,
Monaco, xterm e o perfil são exercitadas pelos testes Electron.

| Contrato e exemplo | Uso e verificação |
|---|---|
| [Tokens](../styles/tokens.css) · [Fundamentos](Foundations.stories.tsx) | Use canvas para conteúdo, side para navegação, raised para controles e selected para seleção. Reserve accent para foco e ação. Combine avisos com texto. Use sans para leitura e mono para código. Compare as nove paletas em Aparência. |
| [Button e IconButton](Button.tsx) · [Variantes](Actions.stories.tsx) | Use texto para decisões e ícone para ações reconhecíveis. label obrigatório no ícone. title pode incluir o atalho. Enter e Espaço ativam. Tab mostra foco. Use aria-pressed em alternâncias. disabled ou loading impede ativação. type padrão button, submit explícito em [formulários](../workspaces/WorkspaceForm.tsx). Preserve ref e eventos tipados. |
| [Toolbar](Button.tsx) · [Explorador](Actions.stories.tsx) | Grupo nomeado com Tab nativo. A [barra do explorador](../explorer/ExplorerToolbar.tsx) deixa o título ceder espaço para ações e busca. Teste com busca aberta, Escape e atalhos. |
| [Input](Input.tsx) · [Preferências](Layouts.stories.tsx) | Campo simples com label vinculado ou aria-label, texto livre, número, URL ou busca. Use aria-invalid com mensagem de erro. Preserve onChange e ref como em [Salvar arquivo](../files/SaveUntitledDialog.tsx). |
| [Textarea](Input.tsx) · [Conversa](Layouts.stories.tsx) | Texto de várias linhas. Vincule label por id ou use aria-label. Em campos dentro de label, use wrapped. O formulário escolhe o atalho para enviar, como em [Commit](../explorer/Changes.tsx). |
| [Check e Select](Input.tsx) · [Escolhas](Actions.stories.tsx) | Para uma decisão independente use Check. Para um único valor entre opções visíveis use type radio, mesmo name e labels diferentes. Use Select para listas curtas, como no [guia](../settings/FirstUseGuide.tsx). Confira Tab, setas, Espaço e o estado desabilitado. |
| [SearchChoice](SearchChoice.tsx) · [Preferências](Layouts.stories.tsx) | Seleção com pesquisa e prévia opcional, como em [Aparência](../settings/AppearanceSettings.tsx). Filtre até zerar opções, navegue com setas, confirme com Enter e cancele com Escape. Verifique a volta ao gatilho. |
| [MenuButton](Menu.tsx) e [ContextMenu](ContextMenu.tsx) com [MenuItem](Menu.tsx) · [Menus](Actions.stories.tsx) | Use menu para ações, listbox para valores e dialog para conteúdo interativo. O primeiro ancora no gatilho e o segundo em coordenadas, como nas [abas](../tabs/WorkspaceTabs.tsx). Teste nas bordas, setas, Home, End, Escape, clique externo e itens bloqueados. Um destino explicitamente focado pela ação tem prioridade. |
| [AnchoredPanel](AnchoredPanel.tsx) · [Navegação e painel](Actions.stories.tsx) | Monte enquanto estiver aberto. Marque o foco inicial com data-panel-focus. O painel é não modal. Em assinaturas e atualizações, passe trigger e restaure o foco ao fechar por Escape ou botão. Clique externo preserva o destino. Nos comandos do Codex, o compositor gerencia o retorno e Escape vale no documento. Teste pesquisa, troca de ações e menus sobrepostos. |
| [RailAction](Button.tsx) · [Navegação e painel](Actions.stories.tsx) | Na barra principal, use label, icon e current. Confira a seção ativa, o indicador de atenção e os destinos desabilitados. A barra reserva 44 px por destino e 22 px para o ícone de navegação. A marca abre o início com a imagem do produto. |
| [Dialog e ConfirmDialog](Dialog.tsx) · [Confirmação](Actions.stories.tsx) | Use ConfirmDialog com title, confirm, onClose e onConfirm para uma decisão binária. tone danger indica remoção. Passe mensagens em children e falha em error. Para mais opções use Dialog e [DialogFooter](Button.tsx), como em [Alterações não salvas](../files/UnsavedDialog.tsx). Cancelar vem primeiro nas confirmações simples. Enquanto a operação está em andamento, o título recebe o foco e o diálogo bloqueia outro envio, Escape e clique externo. Confira foco inicial e retorno, Escape, busy e quebra sem inversão da ordem. |
| [Page, EmptyState e Notice](Page.tsx) · [Composições](Layouts.stories.tsx) | Uma página tem título e ações. EmptyState explica a ausência e o próximo passo. Notice separa informação, aviso e falha com texto e role adequado. Compare [Configurações](../settings/Settings.tsx), [Conversa](../chat/Conversation.tsx) e [área de trabalho](../App.tsx). |
| [SettingsGroup e SettingsRow](../settings/SettingsRow.tsx) · [Preferências](Layouts.stories.tsx) | A linha associa nome, descrição, valor, erro e restauração. Confirme empilhamento no contêiner estreito, rótulos longos e busca sem resultados. |

## Tamanho e composição

| Região | Altura mínima | Desenho | Intervalo |
|---|---:|---:|---:|
| Ferramentas e árvore | 24 | 14 | 4 |
| Ações de cabeçalho (data-density="header") | 28 | 16 | conforme o grupo |
| Formulário comum | 32 | 16 | 8 |
| Rodapé de diálogo | 36 | 18 | 12 |

A unidade é px. Use size xs, sm, md ou lg somente para demonstrar a escala
ou quando o papel da ação difere do grupo. Um texto longo pode aumentar a
altura. Ações de ícone são quadradas. Button usa secondary por padrão,
primary para a decisão principal, danger para remoção, ghost para baixo
destaque e link para uma ação em texto. A tela cuida do posicionamento
externo. O componente controla a caixa e o desenho.

As abas arrastáveis, o fechamento com marca de edição, os itens de árvore
e de seleção, o envio e a interrupção do compositor mantêm controles próprios
por causa da semântica, eventos ou conteúdo interno. Reavalie ao mudar
essas interações. Preserve os eventos da janela e os atalhos dos editores.

## Como testar as composições

- Em [Trabalho](Layouts.stories.tsx), percorra as [abas reais](../tabs/WorkspaceTabs.tsx) com setas e feche todas com Delete. Reabra pelo navegador de arquivos. Redimensione o painel e atualize Git para ver espera e falha. Arraste, divisores e persistência dependem do Electron.
- Em [Conversa](Layouts.stories.tsx), envie uma mensagem. A primeira tentativa simula uma falha e mantém o texto. Tente novamente e acrescente mensagens até rolar o histórico. No aplicativo o compositor mantém o textarea próprio para menções, colagem de anexos, IME e histórico.
- Em [Preferências](Layouts.stories.tsx), corrija o tamanho de fonte, filtre e remova o filtro. Em [Confirmação](Actions.stories.tsx), cancele, abra novamente e confirme duas vezes. A primeira resposta simula falha recuperável.
- Em [Explorador](Actions.stories.tsx), compare busca aberta e fechada. O aplicativo devolve o foco à raiz da árvore e a história usa a ferramenta de busca como destino. Compare a navegação de [Menus](Actions.stories.tsx) no gatilho e no contexto.

Use controles nativos diretamente para cor, arquivo e a caixa de combinação ancorada de [projetos](../projects/Catalog.tsx). O seletor de formato de Markdown mantém botões próprios para mostrar negrito, itálico e outros estilos. Os editores e a grade virtual de dados têm métricas de linha próprias. As ações ao redor deles seguem a escala compartilhada.

Em [Controles da conversa](Actions.stories.tsx), [ToolToggle](../chat/rows/ToolToggle.tsx) reúne verbo, alvo e seta numa ação de 24 px. Confira expansão por teclado e clique na seta em chamadas, resultados avulsos e subagentes. O caminho de arquivo continua como ação irmã para abrir o arquivo sem expandir a linha.

No [catálogo de modelos](../chat/ModelCatalogPanel.tsx), os filtros herdam a densidade de cabeçalho. As linhas com descrição e favorito separado mantêm 44 px de altura mínima. Os níveis de esforço usam Button com role="radio", uma única parada de Tab e navegação por setas.

## Composição de menus

Use [MenuOption](Menu.tsx) dentro de MenuButton com a função padrão de
lista. Passe selected para o valor atual. Use MenuItem para executar uma
ação em um menu. Em [Menus](Actions.stories.tsx), escolha o limite com
as setas e Enter, reabra e confira o foco no valor escolhido. Compare com
o filtro de configurações, a origem de skills e o modo de acesso do chat.
Uma lista com busca usa SearchChoice. Para sugestões do compositor, o
textarea mantém o foco e aponta para a lista e a opção ativa por
aria-controls e aria-activedescendant enquanto a lista estiver aberta.

A [superfície](../styles/base.css) usa raised, line e shadow-pop. Reserve
8 px até a borda da janela. Os itens comuns têm altura mínima de 32 px.
Os grupos de contexto do explorador usam 28 px. Mantenha o ícone antes
do rótulo, a descrição em small dentro do mesmo span e o atalho em kbd
no fim. Use hr.menu-separator entre grupos de ações. Use o indicador
automático de seleção ou um ícone de confirmação após o span. Tab e
Escape fecham o menu de ações. As setas, Home e End pulam itens
desabilitados. Um painel com campos usa a função de diálogo e mantém
Tab disponível dentro do formulário.

## Histórico, respostas e abas

- [Disclosure](Button.tsx) em [Controles da conversa](Actions.stories.tsx)
  reúne resumo e seta para grupos e pensamentos. Use turn para a divisão
  entre turnos. Um pensamento sem conteúdo expansível é um estado textual.
- [Button](Button.tsx) com variant="option" em [Variantes](Actions.stories.tsx)
  aceita texto e descrição. Use aria-pressed quando a pergunta permitir
  marcar respostas. Uma sugestão de título aplica a escolha imediatamente.
- Em [Trabalho](Layouts.stories.tsx), a lista de abas referencia somente as
  abas por aria-owns. Fechar e renomear têm controles próprios na mesma
  faixa de rolagem. Verifique a ordem após arrastar e ao editar o nome.
- As cores dos provedores vêm de --provider-claude, --provider-opencode
  e --provider-copilot em [tokens.css](../styles/tokens.css). O nome do
  agente acompanha a marca.

## Limites dos controles locais

Aplique o componente público a ações independentes. Reavalie as exceções
ao alterar o comportamento que as justifica.

| Região | Motivo do controle local |
|---|---|
| Navegação e projetos | Marca com imagem, fundo clicável da gaveta, linhas reordenáveis, contadores, seleção de página e árvore de sessões |
| Chat | Envio, interrupção, medidor de contexto, menções, fila editável, navegação de subagentes e caminhos de ferramentas com ação independente |
| Modelos e Codex | Linha de modelo com favorito separado e listas com navegação e detalhe sincronizado |
| Explorador e Git | Abas com foco móvel, expansão de grupos, resultados com caminhos e linhas de arquivo com estado Git |
| Arquivos e atalhos | Ampliação da imagem, símbolos de formatação, opções de comandos no editor, teclas compostas, remoção de filtros e reordenação |
| Atualizações | Aviso com conteúdo de estado e destino diferente na página e no rodapé |

## Verificação na integração

O [workflow da interface](../../../../.github/workflows/ui.yml) roda nos
PRs que afetam a interface ou suas dependências e nos pushes para main.
Os comandos abaixo partem da raiz após npm ci.

1. Execute `npm run check`. O Biome verifica rótulos e restringe imports
   internos de ui fora da biblioteca. format e useAction são utilitários
   permitidos. Para a busca no conteúdo, importe useContentFind de ui.
2. Execute `npm run build:storybook` e `npm run test:ui` com Google Chrome
   instalado. O teste abre o catálogo local em porta temporária, verifica
   as histórias com axe-core e exercita interações em inglês a 320 px em
   alto contraste e em português a 1200 px no tema claro.
3. Após o build do aplicativo, execute `npm run test:ui:desktop` em sessão
   gráfica. Os testes usam perfis temporários. Para a validação dos nove
   temas, execute `npm run test:ui:themes`.
4. O agendamento semanal, a execução manual e o workflow de release também
   executam a suíte `npm run test:desktop` com os benchmarks. A publicação
   depende do sucesso dos trabalhos de interface. A revisão visual continua
   seguindo a [skill ui-review](../../../../.agents/skills/ui-review/SKILL.md).
