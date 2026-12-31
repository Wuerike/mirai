# Design System do Mirai

Para implementar uma mudança, siga o [guia de desenvolvimento](ui-development.md).
Consulte também os [padrões a evitar na interface](ui-anti-patterns.md).

## Contratos e exemplos

A [entrada pública](../../apps/ui/src/ui/index.ts) reúne as primitivas do renderer.
As histórias usam a [mesma entrada de estilos](../../apps/ui/src/styles.ts)
do aplicativo e dados locais. Os exemplos de tela demonstram estrutura e
estados. Consulte o [roteiro de revisão](ui-review.md#contexto-do-mirai)
para escolher entre Storybook e Electron.

| Contrato e exemplo | Uso e verificação |
|---|---|
| [Tokens](../../apps/ui/src/styles/tokens.css) · [Fundamentos](../../apps/ui/src/ui/Foundations.stories.tsx) | Use canvas para conteúdo, side para navegação, raised para controles e selected para seleção. Reserve accent para foco e ação. Em controles pressionados, mantenha o texto legível sobre selected, com o estado indicado também pelo fundo e pelo papel acessível. Combine avisos com texto. Use sans para leitura e mono para código. Compare as seis paletas em Aparência. |
| [Button e IconButton](../../apps/ui/src/ui/Button.tsx) · [Variantes](../../apps/ui/src/ui/Actions.stories.tsx) | Use texto para decisões e ícone para ações reconhecíveis. label obrigatório no ícone. title pode incluir o atalho. Enter e Espaço ativam. Tab mostra foco. Use aria-pressed em alternâncias. disabled ou loading impede ativação. type padrão button, submit explícito em [formulários](../../apps/ui/src/workspaces/WorkspaceForm.tsx). Preserve ref e eventos tipados. Em bloqueios breves durante o salvamento, deferDisabledFeedback adia a mudança de opacidade por 200 ms. A ação fica bloqueada imediatamente. |
| [LoadingStatus](../../apps/ui/src/ui/LoadingStatus.tsx) · [Catálogo de preferências](../../apps/ui/src/ui/Actions.stories.tsx) | Monte o indicador durante a consulta com um rótulo traduzido. Ele anuncia a espera após 200 ms e cancela o aviso se a consulta terminar antes. Em alto contraste, preserve a abertura do círculo mesmo com movimento reduzido. |
| [Toolbar](../../apps/ui/src/ui/Button.tsx) · [Explorador](../../apps/ui/src/ui/Actions.stories.tsx) | Grupo nomeado com Tab nativo. Use `wrap` no [editor Markdown](../../apps/ui/src/files/MarkdownEditor.tsx) para quebrar a barra em linhas e preservar a ordem dos comandos. A [busca de arquivos](../../apps/ui/src/explorer/ExplorerSearch.tsx) reúne o campo e o botão de fechar somente enquanto a busca está aberta. Confira a abertura pelo menu de contexto da aba Arquivos e pelo atalho de busca. |
| [SegmentedControl](../../apps/ui/src/ui/Button.tsx) · [Segmentos e Comentários](../../apps/ui/src/ui/Actions.stories.tsx) | Para alternar a visualização de [consultas](../../apps/ui/src/files/QueryView.tsx) ou filtrar [comentários](../../apps/ui/src/explorer/Checks.tsx), passe um nome de grupo e opções de valor único. Um botão permanece pressionado. Tab pula opções desabilitadas. Enter e Espaço ativam a opção em foco. |
| [Input](../../apps/ui/src/ui/Input.tsx) · [Preferências](../../apps/ui/src/ui/Layouts.stories.tsx) | Campo simples com label vinculado ou aria-label, texto livre, número, URL ou busca. Use aria-invalid com mensagem de erro. Preserve onChange e ref como em [Salvar arquivo](../../apps/ui/src/files/SaveUntitledDialog.tsx). |
| [Textarea](../../apps/ui/src/ui/Input.tsx) · [Conversa](../../apps/ui/src/ui/Layouts.stories.tsx) | Texto de várias linhas. Vincule label por id ou use aria-label. Em campos dentro de label, use wrapped. O formulário escolhe o atalho para enviar, como em [Commit](../../apps/ui/src/explorer/Changes.tsx). |
| [Check e Select](../../apps/ui/src/ui/Input.tsx) · [Escolhas](../../apps/ui/src/ui/Actions.stories.tsx) | Para uma decisão independente use Check, como na [limpeza automática](../../apps/ui/src/lifecycle/ArchivePanel.tsx). Para um único valor entre opções visíveis use type radio, mesmo name e labels diferentes. Use Select para listas curtas, como idioma e tema em [Aparência](../../apps/ui/src/settings/AppearanceSettings.tsx). O seletor de tema mostra três famílias sem campo de busca. Em cada par, exiba o nome da família seguido da variante clara ou escura, nessa ordem. Confira Tab, setas, Espaço e o estado desabilitado. Em preferências e no guia inicial, preserve a caixa de 16 × 16 px à esquerda do texto, inclusive quando o texto quebra. |
| [SearchChoice](../../apps/ui/src/ui/SearchChoice.tsx) · [Preferências](../../apps/ui/src/ui/Layouts.stories.tsx) | O botão mostra o valor selecionado. O painel abre com foco na busca, seguida pela lista, sem repetir o valor, contar opções ou exibir prévia. Se o filtro não encontrar opções, uma mensagem substitui a lista. Cada [Choice](../../apps/ui/src/ui/SearchChoice.tsx) tem value único, label e group opcional. Compare opção ativa, seleção e confirmação ao filtrar ou intercalar grupos. Use a busca para listas de tamanho variável, como as [branches de um projeto](../../apps/ui/src/projects/BranchPicker.tsx). Filtre até zerar opções, navegue com setas, confirme com Enter e cancele com Escape. Verifique a volta ao gatilho. A ordem da navegação e de aria-activedescendant segue a ordem dos grupos exibidos. A rolagem por teclado mantém a opção ativa com o ponteiro parado. |
| [MenuButton](../../apps/ui/src/ui/Menu.tsx) e [ContextMenu](../../apps/ui/src/ui/ContextMenu.tsx) com [MenuItem](../../apps/ui/src/ui/Menu.tsx) · [Menus](../../apps/ui/src/ui/Actions.stories.tsx) | Use menu para ações, listbox para valores e dialog para conteúdo interativo. O primeiro ancora no [gatilho de nova aba](../../apps/ui/src/tabs/NewTabMenu.tsx) e o segundo em coordenadas, como na [árvore de arquivos](../../apps/ui/src/explorer/FileTree.tsx). Teste nas bordas, setas, Home, End, Escape, clique externo e itens bloqueados. Tab fecha também um menu sem itens habilitados e o menu deve caber quando há restrições simultâneas nos dois eixos. Um destino explicitamente focado pela ação tem prioridade. |
| [AnchoredPanel](../../apps/ui/src/ui/AnchoredPanel.tsx) · [Navegação e painel](../../apps/ui/src/ui/Actions.stories.tsx) | Monte enquanto estiver aberto. Marque o foco inicial com data-panel-focus. O painel é não modal. Em [assinaturas](../../apps/ui/src/SubscriptionFooter.tsx) e [atualizações](../../apps/ui/src/updates/UpdateNotice.tsx), passe trigger e restaure o foco ao fechar por Escape ou botão. Clique externo preserva o destino. Nos comandos dos agentes, o compositor gerencia o retorno e Escape vale no documento. Teste pesquisa, troca de ações e menus sobrepostos. |
| [RailAction](../../apps/ui/src/ui/Button.tsx) · [Navegação e painel](../../apps/ui/src/ui/Actions.stories.tsx) | Na [barra principal](../../apps/ui/src/App.tsx), informe label, icon, current e panel. Clicar no ícone ativo, pressionar Enter ou Espaço recolhe ou reabre o painel sem trocar de página. Em janelas largas, escolher outra seção reabre o painel. Em janelas estreitas, o trilho de 48 px permanece visível. Cada ícone abre a seção em um painel flutuante sobre o conteúdo, sem deslocar as abas. Escape fecha o painel e devolve o foco ao acionador. A ação ativa compartilha o estado de expansão com a barra de título. Confira o indicador de atenção e os destinos desabilitados. A barra reserva 44 px por destino e 22 px por ícone, com Atividades no início e a marca na barra de título. |
| [Dialog e ConfirmDialog](../../apps/ui/src/ui/Dialog.tsx) · [Confirmação](../../apps/ui/src/ui/Actions.stories.tsx) | Use ConfirmDialog com title, confirm, onClose e onConfirm para uma decisão binária. tone danger indica remoção, como em [Projetos](../../apps/ui/src/projects/Catalog.tsx). Passe mensagens em children e falha em error. Para mais opções use Dialog e [DialogFooter](../../apps/ui/src/ui/Button.tsx), como em [Alterações não salvas](../../apps/ui/src/files/UnsavedDialog.tsx). Cancelar vem primeiro nas confirmações simples. Enquanto a operação está em andamento, o título recebe o foco e o diálogo bloqueia outro envio, Escape e clique externo. Confira foco inicial e retorno, Escape, busy e quebra sem inversão da ordem. |
| [Page, EmptyState e Notice](../../apps/ui/src/ui/Page.tsx) · [Composições](../../apps/ui/src/ui/Layouts.stories.tsx) | Uma página tem título e ações. EmptyState explica a ausência e o próximo passo. Notice separa informação, aviso e falha com texto e role adequado. Compare [Configurações](../../apps/ui/src/settings/Settings.tsx), [Conversa](../../apps/ui/src/chat/Conversation.tsx) e [área de trabalho](../../apps/ui/src/App.tsx). |
| [SettingsGroup e SettingsRow](../../apps/ui/src/settings/SettingsRow.tsx) · [Preferências](../../apps/ui/src/ui/Layouts.stories.tsx) | A linha associa nome, descrição, valor, erro e restauração. Mostre o nome uma vez e ligue o rótulo ao campo por id. Para campos com descrição, use `aria-describedby={settingDescription(id, hasError)}` e mantenha o erro vinculado só enquanto estiver visível. Nas abas com salvamento automático, reserve a mesma linha do cabeçalho para a orientação e o estado da gravação. Ao alterar o valor, mostre a ação lateral de restaurar sem acrescentar texto ou mudar a altura da linha. As seções de Configurações abrem no topo e compartilham uma coluna central de até 768 px. A linha do título reserva no mínimo 32 px, com ou sem menu. Alterne entre Atalhos e Arquivamento e confira se o título e as bordas dos cartões continuam alinhados ao aparecer a barra de rolagem. Confirme empilhamento no contêiner estreito, rótulos longos e busca sem resultados. |

A história Explorador usa Toolbar via ExplorerSearch. A história Confirmação
mostra Dialog e DialogFooter por meio de ConfirmDialog. Para a busca no
conteúdo, consulte os [cenários de useContentFind](#busca-no-conteúdo).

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
destaque e link para uma ação em texto. Ao editar a fila, Cancelar e Salvar herdam os 28 px do grupo. As ações de código e diagramas usam a escala compacta. A tela cuida do posicionamento
externo. O componente controla a caixa e o desenho.

As abas arrastáveis, o fechamento com marca de edição, os itens de árvore
e de seleção, o envio e a interrupção do compositor mantêm controles próprios
por causa da semântica, eventos ou conteúdo interno. Reavalie ao mudar
essas interações. Preserve os eventos da janela e os atalhos dos editores.

### Densidade e seletores de valor

Declare a densidade no grupo que reúne os controles. A biblioteca aplica
as medidas de cada densidade sem depender das classes das telas. No cabeçalho
de abas, o menu usa 28 px e a ação de fechar usa 24 px com a marca de edição.
O intervalo entre ações vem de `--control-gap`. Para o espaço interno entre
ícone e texto use `--button-content-gap`. Nos menus, `--menu-inset` define o
recuo do painel, `--menu-item-padding` o preenchimento de cada opção e
`--menu-item-gap` a separação entre seus elementos. Esses papéis são iguais
nas seis paletas.

Use `SegmentedControl` para escolher um valor entre opções visíveis, como
no uso da assinatura e no painel MCP. O grupo recebe `label`, `value`,
`options` e `onChange`. Cada opção oferece um nome visível, valor, dica
opcional (`title`), ícone opcional e estado `disabled`. Tab percorre os
botões disponíveis. Enter ou Espaço escolhe o valor indicado por
`aria-pressed`. Use `wrap` para permitir mais de uma linha e `fit` nas
barras de arquivos e diff. No contêiner `diff` de até 440 px, a opção
com ícone mantém o nome acessível e a dica ao ocultar o texto.
Confira a história **Segmentos** nas duas larguras.

Na história **Ações → Marca**, confira a andorinha monocromática nos seis temas.
Corpo e pena usam `--accent` e, em cores forçadas, `CanvasText`. Preserve os tamanhos
de 22 px na barra, 30 px no guia, 40 px nas atualizações e 48 px na página inicial.

Nos [ícones do sistema](../../apps/desktop/packaging/icons/), a caixa da
andorinha ocupa 86% do lado de um quadrado com raio de 24%. O fundo usa a
cor de destaque original do tema. Os dois tons de Midori trocam de posição
entre os modos claro e escuro. A segunda linha de **Ações → Marca** mostra
o PNG do tema em 16, 24, 32 e 64 px. A janela e o Dock selecionam o arquivo
do tema ao abrir e a cada troca de tema. Personalizar a cor de destaque
afeta apenas a andorinha dentro do Mirai. No Windows, os atalhos padrão
do Iniciar e da barra de tarefas acompanham o tema do perfil padrão da
instalação, inclusive após uma atualização. Preserve os atalhos com
argumentos ou ícones personalizados. No cabeçalho das notificações do
Windows, use o nome **Mirai** e o PNG oficial do tema em uso. O
desenvolvimento e a instalação têm identificadores de aplicativo
distintos, cada um com seu próprio ícone. Para incluir um tema, siga o
[guia de empacotamento](../../apps/desktop/packaging/README.md).

## Comportamento das composições

- Na [barra de título](../../apps/ui/src/WindowTitleBar.tsx), a marca usa
  [MiraiMark](../../apps/ui/src/ui/MiraiMark.tsx) em 22 px, centralizada na altura da barra e alinhada à coluna
  de ícones. A compensação óptica de 1 px para baixo e para a esquerda vale só na barra.
  Não recebe foco, dica ou realce ao passar o ponteiro.
  O título central é sempre **Mirai**. O fundo acompanha
  `--rail`. Arraste pelo título ou pelos espaços livres. Os dois botões
  antes dos controles da janela alternam a navegação e o explorador.
  O segundo fica desabilitado quando a tela não tem explorador. O desenho
  e `aria-expanded` indicam qual painel está aberto. Em [Trabalho](../../apps/ui/src/ui/Layouts.stories.tsx),
  teste Tab, Enter e Espaço. No Electron, confira o espaço dos controles
  nativos com zoom, a volta do foco com Escape em janelas estreitas e
  a preservação da aba do explorador ao reabrir.
- Em [Trabalho](../../apps/ui/src/ui/Layouts.stories.tsx), percorra as [abas reais](../../apps/ui/src/tabs/WorkspaceTabs.tsx) com setas e feche todas com Delete. Reabra pelo navegador de arquivos. Redimensione o painel e atualize Git para ver espera e falha. Arraste, divisores e persistência dependem do Electron.
- Em [Conversa](../../apps/ui/src/ui/Layouts.stories.tsx), envie uma mensagem. A primeira tentativa simula uma falha e mantém o texto. Tente novamente e acrescente mensagens até rolar o histórico. No aplicativo o compositor mantém o textarea próprio para menções, colagem de anexos, IME e histórico.
- Em [Preferências](../../apps/ui/src/ui/Layouts.stories.tsx), corrija o tamanho de fonte, filtre e remova o filtro. Em [Confirmação](../../apps/ui/src/ui/Actions.stories.tsx), cancele, abra novamente e confirme duas vezes. A primeira resposta simula falha recuperável.
- Em [Explorador](../../apps/ui/src/ui/Actions.stories.tsx), compare busca aberta e fechada. O aplicativo devolve o foco à raiz da árvore e a história usa a aba Arquivos como destino. Compare a navegação de [Menus](../../apps/ui/src/ui/Actions.stories.tsx) no gatilho e no contexto.

Use controles nativos diretamente para cor, arquivo e a caixa de combinação ancorada de [projetos](../../apps/ui/src/projects/Catalog.tsx). O seletor de formato de Markdown mantém botões próprios para mostrar negrito, itálico e outros estilos. Os editores e a grade virtual de dados têm métricas de linha próprias. As ações ao redor deles seguem a escala compartilhada.

Em [Controles da conversa](../../apps/ui/src/ui/Actions.stories.tsx), [Disclosure](../../apps/ui/src/ui/Button.tsx) com `tool` reúne verbo, alvo e seta numa ação de 24 px. Confira expansão por teclado e clique na seta em chamadas, resultados avulsos e subagentes. O caminho de arquivo continua como ação irmã para abrir o arquivo sem expandir a linha.

No [catálogo de modelos](../../apps/ui/src/chat/ModelCatalogPanel.tsx), os filtros herdam a densidade de cabeçalho. No compositor, no guia e em Sessões, a descrição ocupa uma linha e termina em reticências quando não cabe. As linhas com descrição e favorito separado mantêm 44 px de altura mínima. Os níveis de esforço usam Button com role="radio", uma única parada de Tab e navegação por setas. Quando a altura disponível junto ao compositor não comporta a lista, o catálogo usa a área da janela e permite rolar o painel. A opção focada deve ficar inteiramente visível.

Em [Catálogo](../../apps/ui/src/ui/Actions.stories.tsx), pesquise Mini e escolha um
nível de esforço durante a detecção. O nome do modelo aparece na linha
selecionada, sem se repetir no painel de esforço. Ao concluir a detecção,
a busca, o filtro e a escolha continuam ativos. Limpe a busca e filtre por
OpenCode. Escolha Plain e depois Fast para conferir os estados sem níveis
e com níveis de esforço.

Em [Catálogo com falhas](../../apps/ui/src/ui/Actions.stories.tsx), o seletor
reúne as consultas que falharam em um aviso com os nomes dos agentes visíveis.
Indique uma vez se há opções anteriores. **Tentar de novo** repete as consultas
listadas e **Ver detalhes** reúne os diagnósticos. Em **Todos** e ao filtrar
por agente, mostre uma vez cada orientação distinta para as falhas visíveis
de modelos e de esforço.

O [catálogo de preferências](../../apps/ui/src/settings/DefaultModelCatalog.tsx)
usa a busca, as linhas e os níveis de esforço do compositor.
O [seletor de agente](../../apps/ui/src/settings/SessionCatalog.tsx) agrupa os instalados
antes dos demais e ordena cada grupo pelo nome. Em painéis estreitos a lista
vira um menu. Ao selecionar um agente ausente, mostre apenas o estado de
detecção. Ofereça login quando o cliente exigir autenticação. Preserve o
padrão salvo até que o agente esteja pronto.
Na primeira detecção, mostre o carregamento até concluir a consulta. Ao
detectar novamente, mantenha a lista e o catálogo anteriores, com a seleção
bloqueada e o progresso no botão. Atualize os grupos juntos ao concluir.
Uma falha de detecção sinaliza apenas o agente afetado. Os agentes prontos
mantêm o catálogo e continuam selecionáveis.
O guia e Configurações → Sessões mostram o mesmo catálogo do agente escolhido
diretamente na página, sem estrelas ou filtro de favoritos. A área de modelos
usa o fundo do compositor no guia e o da página em Sessões, sem moldura
externa nos dois casos. Agentes ausentes têm
nome e marca em cinza, um sinal de menos e o estado no nome acessível.
Continuam selecionáveis para consultar o estado.
Quando a coluna ainda não tem dados, centralize o indicador na área livre
após 200 ms de espera. Preserve os dados disponíveis durante a atualização.
Na troca de modelo com esforço explícito, sinalize a consulta de compatibilidade
na coluna de esforço após o mesmo intervalo. Ao abrir o guia em Sessões,
mantenha a prévia visível ao fundo até o fechamento e descarte a prévia ao
voltar, mesmo se o agente ficou disponível no guia. Em Sessões, cada
coluna permite restaurar seu padrão quando a preferência foi modificada.
A seleção salva os padrões de novas sessões automaticamente. Mantenha a opção de seguir o padrão do provedor
mesmo quando o catálogo falhar. Na história Catálogo de preferências, alterne
entre Mini e Plain para conferir o retorno ao esforço padrão. Selecione
Pending para inspecionar o indicador na coluna de esforço.

A barra do [compositor](../../apps/ui/src/chat/Composer.tsx) mantém uma linha.
O modelo pode receber reticências. O nome acessível e o título preservam a seleção.
À direita ficam acesso, contexto da sessão quando disponível e envio ou interrupção.
Até 700 px de conversa, a marca substitui o nome do agente quando há modelo.
Até 555 px o acesso mostra só o escudo com marca de aprovação ou alerta de acesso total.
Até 415 px o esforço fica disponível no seletor. Confira em [Conversa](../../apps/ui/src/ui/Layouts.stories.tsx)
a troca de acesso e o retorno do foco com Escape.

O menu de modelos acompanha as bordas esquerda e direita do compositor, inclusive ao
redimensionar a conversa. Acima de 555 px, reserve 180 px para exibir
os nomes completos dos agentes. Até 555 px, use o menu de agentes.
Em conversas com mais de 555 px, a coluna Esforço
permanece visível e a lista de modelos mantém sua largura. Antes da seleção,
a coluna pede um modelo. Em conversas mais estreitas, o pedido aparece no
rodapé e a seção recolhe até a seleção. Para um modelo sem níveis, mostre
“Não disponível”.

Filtrar por outro agente descarta a escolha pendente e mantém a configuração
aplicada à conversa. Se o agente filtrado for o da conversa, o seletor volta
à configuração confirmada. Aplicar fica desabilitado até haver uma mudança.
Todos, Favoritos e a busca preservam a escolha. Ao selecionar outro modelo,
retire os níveis anteriores de imediato e indique a espera após 200 ms.
Uma resposta atrasada só pode atualizar as opções do seu modelo.

No aplicativo, cada agente fica disponível assim que confirma
a conta. Enquanto a detecção continua, a lista geral e os favoritos indicam
a espera e já permitem usar os resultados disponíveis.

Os [painéis dos agentes](../../apps/ui/src/ui/ComposerCommands.stories.tsx) `/mcp`,
`/skills` e `/status` acompanham as duas bordas do compositor até o limite
de 800 px. Consulte a [matriz por agente](agent-commands.md) para as ações disponíveis.
Um atalho local exato, inclusive um alias como `/usage`, recebe o destaque inicial antes de comandos mais longos. As setas permitem escolher outra opção.
O atalho `/model` abre o seletor do compositor em todos os agentes.
Ao atualizar um painel, preserve o foco no botão e bloqueie novas ativações
até a resposta. Mantenha as ações MCP disponíveis na tela durante a consulta,
desabilitadas até confirmar o novo catálogo.
Em MCP, diferencie configuração local de conexão confirmada. No Copilot,
mostre as ações de inserir comandos MCP somente quando a sessão anunciar
`mcp`. A lista de servidores configurados continua disponível sem o comando.
Ao reconectar o Codex, recarregue os servidores e descarte links de login
e resultados de ferramentas da conexão anterior.
A altura disponível vem da conversa. Até 32 rem de altura,
o cabeçalho omite a descrição e a lista permanece ao lado dos detalhes.
Acima disso, em conversas de até 38 rem de largura, a lista fica acima
dos detalhes e ocupa no máximo 45% da área compartilhada. Cada região
rola separadamente. Em `/status`, as seções ficam em uma coluna até 38 rem.

O [aviso de reconexão](../../apps/ui/src/ui/ConnectionError.stories.tsx)
acompanha a largura do compositor. Mostre a causa da última tentativa e
mantenha os detalhes técnicos recolhidos, com opção de copiar. Se o Codex
exigir autenticação, destaque a entrada na conta. Se o histórico estiver
indisponível, destaque Reconectar e ofereça Nova sessão como ação separada.
Mantenha falhas exclusivas do catálogo no seletor de modelos. Ao reconectar,
remova o aviso e preserve o rascunho.

## Composição de menus

Use [MenuOption](../../apps/ui/src/ui/Menu.tsx) dentro de MenuButton com a função padrão de
lista. Passe selected para o valor atual. Use MenuItem para executar uma
ação em um menu. Em [Menus](../../apps/ui/src/ui/Actions.stories.tsx), escolha o limite com
as setas e Enter, reabra e confira o foco no valor escolhido. Compare com
o [filtro de configurações](../../apps/ui/src/settings/Settings.tsx), a origem de skills e o modo de acesso do chat.
Uma lista com busca usa SearchChoice. Para sugestões do compositor, o
textarea mantém o foco e aponta para a lista e a opção ativa por
aria-controls e aria-activedescendant enquanto a lista estiver aberta.

A [superfície](../../apps/ui/src/styles/base.css) usa raised, line e shadow-pop. Reserve
8 px até a borda da janela. Os itens comuns têm altura mínima de 32 px.
Os grupos de contexto do explorador usam 28 px. Mantenha o ícone antes
do rótulo, a descrição em small dentro do mesmo span e o atalho em kbd
no fim. Use hr.menu-separator entre grupos de ações. Use o indicador
automático de seleção ou um ícone de confirmação após o span. Tab e
Escape fecham o menu de ações. Na história Menus, desabilite todas as
ações e confira que o menu de contexto recebe foco e fecha com Tab.
Reduza a janela com o menu aberto. Se nenhuma orientação couber junto
ao gatilho, o menu simples fica centralizado na área visível. As setas, Home e End pulam itens
desabilitados. Um painel com campos usa a função de diálogo e mantém
Tab disponível dentro do formulário.

## Histórico, respostas e abas

### Avisos de recuperação

Use [RecoveryLayer e Recovery](../../apps/ui/src/ui/Recovery.tsx) para uma
falha que surge enquanto a pessoa trabalha. A [janela](../../apps/ui/src/App.tsx),
o [explorador](../../apps/ui/src/explorer/RightSidebar.tsx) e cada
[Dialog](../../apps/ui/src/ui/Dialog.tsx) oferecem camadas próprias.
Use a camada mais próxima que preserve o acesso à recuperação.
Uma ação do menu Nova Aba, por exemplo, continua na área de trabalho mesmo
depois que o menu fecha. Mantenha os itens do menu e os cartões de
atividade livres de avisos. Um seletor que permanece aberto e controla
o foco pode oferecer sua própria camada.
A abertura, a leitura dos detalhes e a recuperação devem preservar a
posição de abas, campos, documentos e conversa.

- Use `Notice tone="error"` para erros e `tone="warn"` para avisos
  que pedem uma decisão. O octógono identifica o erro e o triângulo
  identifica o aviso. Mantenha os ícones visíveis em espaço reduzido e
  em alto contraste. Evite faixas laterais em mensagens de erro e aviso.
  Escreva o impacto por extenso para que a
  leitura seja independente da cor. Reserve o destaque da ação secundária
  para a recuperação e mantenha as variantes explícitas para ações
  principais e destrutivas.
- O indicador recolhido mostra a quantidade quando há várias pendências.
  Seu nome acessível inclui o total. Em **Composições → Recuperação
  simultânea**, confira o agrupamento, o indicador e a passagem do foco.
- Em **Diagnóstico**, separe o resumo da prévia selecionável. Mostre o
  resultado da cópia com texto e ícone no espaço do resumo. Preserve a
  seleção, a rolagem da prévia e a posição dos botões nas duas respostas.
- Trate estabilidade e acesso como requisitos simultâneos. Preserve a caixa
  do controle durante falha, troca de causa, recolhimento e recuperação.
  `RecoveryLayer` posiciona o aviso dentro da superfície ativa e protege
  o foco. Na escolha da posição, preserve a edição, as abas, o compositor
  e os controles necessários à correção. Reserve a altura dos painéis do
  compositor desde a abertura. Nos seletores, use `RecoveryLayer localSource`
  quando o painel já identificar a sessão. O catálogo de modelos pode usar
  o espaço ao lado do seletor se couber. Em superfícies cheias, mantenha
  o recolhimento acessível e limite a rolagem à lista de avisos.
  Verifique se a ação principal e o campo continuam visíveis e clicáveis
  antes de qualquer rolagem do teste e ao terminar a animação de entrada.
- Marque uma área essencial sem controle nativo com `data-recovery-protect`,
  como a indicação de alterações não salvas. Se o retângulo normal intercepta
  um controle, procure uma faixa livre dentro do mesmo painel. Só então
  compacte o aviso, preservando o ícone, o botão de 24 px
  e a largura disponível. Preserve a legibilidade dos textos e a folga do
  indicador. Um botão que volta a ficar habilitado também precisa de espaço.
- Agrupe títulos de origem consecutivos iguais, mantendo o nome acessível
  de cada mensagem. Preserve o nome da pasta quando houver várias na lista.
  Em um diálogo, dispense a segunda sombra. Uma falha que substitui o editor
  por texto somente para leitura usa `Recovery local` ao lado desse conteúdo
  para que todo o texto continue selecionável.
- Para uma gaveta, mantenha o dono montado e use `RecoveryLayer inherit`
  enquanto o destino for o painel externo. Ao abrir a gaveta, desative
  a herança. Use `RecoveryScope active={visivel}` para suspender os avisos
  de formulários mantidos em segundo plano, como Nova atividade.
- Monte `Recovery` só enquanto a falha existir. Inclua o contêiner inteiro
  com seus espaçamentos, `Notice` e detalhes. Mantenha o estado e a ação de
  recuperação na funcionalidade. Use referências aos controles de origem
  para devolver o foco, pois o aviso aparece em outra parte do DOM.
- Identifique o recurso com `<Recovery source={nome}>`, com o contexto
  herdado de `RecoverySource.Provider` ou com o título de `Notice`.
  Escreva o impacto confirmado e a próxima ação em PT e EN.
  Se o resultado for desconhecido, diga o que falta confirmar e ofereça
  uma consulta antes de repetir a operação. Reserve **Tentar de novo** para
  repetições seguras. **Ver detalhes** usa Button com variante ghost.
- Use `role="status"` para atualizações e `role="alert"` para recusas que
  exigem atenção imediata. Mantenha o vínculo por `aria-describedby` com
  o campo inválido. Preserve os nomes acessíveis mesmo com o painel recolhido.
- O painel abre sem tomar foco. Tab e Shift+Tab percorrem as ações.
  Se o aviso em foco sair da lista, foque a ação do aviso seguinte ou
  do anterior quando ele for o último da fila. Respeite o foco já
  transferido pelo usuário ou pela tarefa. Escape dentro do
  painel o recolhe e foca o indicador. Enter ou Espaço reabre os avisos
  pendentes. Fechar os detalhes com Escape só fecha o diálogo. O último
  aviso resolvido remove o indicador. Durante composição de texto, deixe
  Escape com o método de entrada. Se o controle de origem tiver desaparecido,
  prefira uma ação visível na mesma superfície. Verifique a ação focada ao
  mudar largura, altura ou quebra de linha, inclusive com zoom.
- Preserve a prioridade da tarefa ativa na ordem de montagem. Ao recolher,
  uma orientação diferente é anunciada e sinalizada no indicador.
  Inclua apenas as mensagens alteradas no anúncio, com a origem quando
  houver mais de um recurso. Mantenha
  os botões fora da frase anunciada. Para uma edição que perdeu a origem,
  ofereça `CopyAction` e um fechamento explícito. Não copie automaticamente.
- Dentro de Dialog, mantenha a recuperação no escopo modal. Preserve a
  centralização dos detalhes mesmo quando o diálogo for filho direto da
  lista de avisos. Escape em uma ação do aviso recolhe a camada sem
  cancelar a edição. Escape em um diálogo de detalhes volta ao aviso. Para um estado
  que ocupa o próprio lugar do conteúdo indisponível, use `Notice` local
  ou `Recovery local`. As histórias isoladas sem camada mostram a mensagem
  em seu contêiner. Confira a integração em **Composições → Recuperação
  Nova Aba**, **Recuperação do serviço** e **Recuperação em diálogo**.

#### Evidência de conclusão

Consulte o mesmo identificador na origem da operação. Uma leitura bem-sucedida
é uma etapa do diagnóstico. Ela só confirma a escrita se trouxer evidência
do efeito esperado. Fechar uma verificação inconclusiva deve ser uma decisão
explícita. Para nova ação, gere outro identificador.

| Domínio | Evidência e duração | Se faltar confirmação |
|---|---|---|
| Sincronização do projeto | `project.details` com `syncOperationId` correspondente ao projeto e ao diretório. O serviço conserva até 128 registros e protege operações em curso. | Confira a referência e as mudanças locais antes de decidir sobre outro pull. |
| Índice, commit e remoto | `git.status` com o identificador, checkout e intenção originais. Até 256 registros por serviço. O índice atual ou o commit precisam coincidir com o recibo. | Releia o índice, o histórico ou o remoto. Uma árvore idêntica por si só não confirma um envio nem prova que um descarte deixou de ocorrer. |
| Terminal | Aceite explícito da entrada na sessão viva. Até 512 entradas e um recibo separado para o comando revisado. | Confira a saída. Se outra janela consumiu a revisão, permita copiar a edição antes de fechar. |
| Atualização | `mirai:updates:status` na mesma janela. Até 128 registros, com os pendentes protegidos. | Confira a versão, o download ou o navegador. Uma oferta igual não comprova abertura de notas. |

Reiniciar o serviço ou destruir a janela pode eliminar a evidência em memória.
Na conversa e na criação de sessão, consulte a operação original e o histórico
do recurso antes de habilitar um novo envio. Nunca inclua o conteúdo original
na cópia de diagnóstico.

### Recuperação das abas

A [causa e a operação](../../apps/ui/src/tabs/tabRecovery.ts) definem onde
a pessoa pode agir. Mostre caminhos e pastas em Arquivos, comparações e
consultas Git em Alterações, sessões, subagentes e atividades na navegação.
Use o rodapé da lateral visível. Se o destino estiver fechado ou em outra
seção, ofereça na faixa um botão para abri-lo. Mantenha apenas uma cópia
do aviso. Seleção, organização, conflitos, gravação e resultados incertos
ficam na faixa. Uma validação do conjunto não identifica o arquivo culpado.

A [faixa](../../apps/ui/src/tabs/WorkspaceTabs.tsx) reserva o espaço do
indicador no fim de cada painel. O [aviso](../../apps/ui/src/tabs/TabRecoveryNotice.tsx)
abre sobre o conteúdo, sem mover as abas nem capturar foco. Escape dentro
do aviso o recolhe e devolve o foco ao indicador. Se a primeira leitura
falhar, apresente a recuperação no espaço da atividade.

Informe a ação e o efeito confirmado. Se o resultado for incerto, ofereça
**Verificar abas**. Só repita uma gravação depois de consultar o estado e
conferir edições pendentes. **Manter como está** aceita o resultado conhecido.
Mantenha o foco na ação durante a consulta e bloqueie ativações repetidas.
Se a verificação oferecer **Tentar de novo**, preserve o foco nesse botão.
Se o foco estiver no aviso ao resolver a última pendência, devolva o foco
à aba selecionada do mesmo painel. Respeite mudanças de foco durante a espera.

Em **Ver detalhes**, copie apenas a prévia revisada, sem o nome do recurso,
caminhos, conteúdo ou texto bruto da falha. Preserve o trecho selecionado
na prévia para cópia manual se a área de transferência estiver bloqueada. Confira a
[história Recuperação de abas](../../apps/ui/src/ui/Layouts.stories.tsx).

Em **Composições → Edição de abas**, use F2, apague o nome e pressione
Enter. [O aviso](../../apps/ui/src/tabs/TabNameEditor.tsx) fica ancorado no
campo, conserva o texto e descreve o problema ao leitor de tela. Escape
cancela e devolve o foco à aba. Se faltar confirmação, consulte o nome
da sessão ou do terminal antes de permitir outra gravação.

Na [confirmação](../../apps/ui/src/files/UnsavedDialog.tsx), confira o rascunho
antes de salvar ou descartar. Se a leitura falhar, mantenha a aba e ofereça
uma nova consulta. Se a revisão mudar, volte ao editor. Em conflito com o
disco, permita comparar e salvar uma cópia sem sobrescrever o original.
Mostre o aviso e as ações na janela que iniciou a operação. Na primeira
gravação, confira a troca da aba e o conteúdo do destino após perder a resposta.

Em **Composições → Recuperação de painéis**, confira o estado salvo após
mover uma aba, dividir, redimensionar ou reunir painéis. Só habilite uma
nova tentativa quando o estado anterior ainda corresponder à organização
atual. Uma troca de seleção não resolve a falha de movimento. Se a lista de
rascunhos falhar e houver documentos, indique que os marcadores podem
estar incompletos e permita repetir apenas essa consulta. Confira cada
documento antes de fechá-lo enquanto a lista estiver indisponível.

Em **Composições → Recuperação Nova Aba**, feche o menu ao escolher a ação.
Mostre a recusa no painel de avisos. Se a resposta se perder, verifique se a
sessão ou o terminal já existe antes de criar outro. Se o recurso existir e
a aba não abrir, a recuperação na faixa reutiliza o mesmo identificador.
O arquivo sem título também conserva a identidade ao tentar abrir de novo.

### Recuperação da janela

Em **Composições → Recuperação da janela**, use o indicador recolhível
junto à marca na barra de título para falhas de navegação, menu nativo e
persistência das larguras. Preserve a posição dos controles e o foco.
Os avisos de abas ficam vinculados à atividade de origem.

Trocar de atividade atualiza a tela imediatamente. Se a gravação falhar,
explique que outra atividade poderá voltar ao reabrir a janela. Consulte a
seleção salva antes de repetir uma gravação incerta. Uma resposta atrasada
deve respeitar a escolha mais recente. Se a atividade ficou indisponível,
oriente a pessoa a escolher outra.

Ao falhar a leitura da largura de uma lateral, use o valor padrão e ofereça
nova consulta. Se a escrita falhar, mantenha o tamanho escolhido e permita
salvar o valor mais recente. Trate cada lateral separadamente.

Para falhas transitórias, permita consultar os atalhos e sincronizar o foco
do menu nativo novamente. Se a janela estiver indisponível, oriente a pessoa
a conferir as alterações antes de reabrir o Mirai.
Quando não houver confirmação da execução de um comando, oriente a pessoa
a conferir o resultado antes de acioná-lo outra vez.

### Recuperação do início

Em **Composições → Recuperação do início**, diferencie a primeira consulta
em andamento da indisponibilidade do ambiente. Quando ela falhar, ofereça
**Tentar de novo** e **Ver detalhes** no centro da página inicial. Se o guia
estiver aberto, deixe essas ações dentro dele e mantenha a opção de pular.
Ao reconectar, retire o aviso e retome a tela de origem.

Use o indicador da janela se o Mirai não conseguir ler o perfil, consultar o
estado de primeiro uso ou gerar os arquivos de referência. Permita
repetir só a etapa que falhou. Preserve as configurações pessoais e omita
caminhos locais e mensagens técnicas do diagnóstico copiável.

### Acesso à pasta da atividade

Em **Composições → Pasta da atividade**, [a tela de recuperação](../../apps/ui/src/workspaces/ActivityFolderState.tsx)
ocupa o lugar das abas e do explorador. Antes de abrir a atividade ou seu
gerenciamento, consulte `workspace.checkFolder` no ambiente de origem.
A consulta só lê a pasta registrada. Mostre **Verificando a pasta da
atividade…** se a espera passar de 200 ms.

Se a pasta estiver ausente, sem acesso ou substituída, explique a causa,
mostre o caminho selecionável e indique como recuperar a pasta original.
Se a consulta for inconclusiva, ofereça nova verificação sem afirmar que
a pasta sumiu. **Ver detalhes** omite o caminho no diagnóstico.
Mantenha a navegação e as configurações disponíveis e suspenda as ações
da atividade, inclusive atalhos e menus da barra lateral.

Separe o caminho da explicação e da orientação. Mantenha o rótulo, o foco
e a posição de **Verificar novamente** durante a consulta. Se demorar
mais de 200 ms, mostre o indicador no espaço reservado junto ao caminho.

Com o ambiente conectado e a indisponibilidade confirmada, ofereça
**Arquivar atividade** como ação secundária. Confirme o encerramento dos
terminais e a desconexão das sessões. A prévia consulta apenas o perfil
e identifica os projetos sem inspeção. Este arquivamento preserva o
histórico e os rascunhos salvos, sem agendar exclusão ou limpeza de
árvores de trabalho.

Para confirmações com conteúdo longo, use `ConfirmDialog` com
`scrollable`, como em **Composições → Pasta da atividade**. Mantenha
o título e o rodapé visíveis e concentre a rolagem no conteúdo. Durante
a confirmação, passe `busy` até receber o resultado. O indicador ocupa
o espaço reservado ao lado do título e as ações mantêm a posição.
Se a tela for remontada, acompanhe o mesmo pedido por ambiente e atividade.
Quando faltar a resposta, consulte o recibo antes de habilitar outro envio.

No **Arquivo**, permita **Desarquivar** mesmo sem a pasta. Desarquivar
devolve a atividade à lista e mantém o bloqueio até que a pasta original
esteja disponível. Se o bloqueio continuar, devolva o foco a **Verificar
novamente**, respeitando uma mudança de foco feita pela pessoa.

Ao voltar à janela ou receber indício de perda de acesso, confira a raiz
antes de interromper a atividade. Uma falha isolada de arquivo ou projeto
permanece no recurso afetado. Preserve os processos em execução, a aba
selecionada e os rascunhos, inclusive edições locais pendentes. Ao retomar,
não envie mensagens, repita comandos ou grave edições no disco automaticamente.

### Recuperação do serviço

Quando o ambiente da atividade aberta desconectar, use a mesma tela de
recuperação na conversa e no gerenciamento. **Reconectar ambiente** retoma
a leitura dos eventos e verifica a pasta antes de liberar a atividade.
Para outros ambientes, mantenha um aviso por ambiente na camada da janela,
como em **Composições → Recuperação do serviço**. Preserve a altura do
rodapé e as atividades conectadas. No início sem atividade, apresente a
recuperação no centro da página.

**Verificar conexão** retoma a leitura dos eventos do ambiente afetado.
Continue do último ponto confirmado, valide cada página antes de avançar
e preserve os dados dos demais ambientes. A verificação não deve reenviar
mensagens nem repetir comandos. Remova o aviso desse ambiente quando a
conexão voltar.

### Recuperação do fechamento da janela

Se o Mirai não conseguir confirmar a gravação ao sair, mantenha a janela
aberta e mostre uma única caixa nativa vinculada a ela. Indique qual
pendência impede o fechamento e como voltar ao trabalho. O sistema
operacional controla a ordem visual e o foco da caixa.

**Voltar ao Mirai** é a ação padrão e o destino de Escape.
**Ver detalhes** abre a prévia do diagnóstico. **Cancelar** volta ao aviso
sem copiar o texto.
**Verificar e fechar** consulta o resultado de gravações incertas antes de
tentar novamente. Se ainda houver pendências, mantenha a janela disponível
e atualize a explicação.

### Recuperação das assinaturas

Em **Composições → Recuperação das assinaturas**, mantenha a orientação
junto ao agente afetado no painel do rodapé. Zero é um saldo válido.
Mostre um valor anterior como **Desatualizado** somente quando o serviço
confirmar que ele pertence à mesma conta. Se a consulta falhar sem essa
confirmação, indique **Uso indisponível**. Diferencie esses casos de uma
consulta concluída sem assinatura identificada.

Consulte os provedores prontos ao concluir a detecção e a cada 60 segundos,
mesmo com o painel fechado. Pule apenas os provedores com leitura em
andamento. Mantenha os valores durante a consulta e use a hora informada
pelo serviço, inclusive para uma leitura anterior confirmada. No painel
aberto, preserve a ordem, o foco e a escolha entre uso e saldo restante.
A contagem de renovação avança a cada 30 segundos sem consultar os agentes.

Permita consultar de novo apenas o agente afetado. Preserve os demais
resultados e a atualização geral do painel. Quando faltar autenticação,
ofereça **Configurar agentes**. Se a própria busca de agentes falhar,
mostre **Detectar novamente** no painel. Ao trocar de ambiente, descarte
respostas tardias do anterior.

### Recuperação do guia inicial

Em **Composições → Recuperação do guia**, mostre a falha de detecção
perto de **Detectar novamente**. Mantenha selecionáveis os agentes que já
responderam. A seleção de um agente indisponível abre a orientação para
ele e preserva a preferência anterior até a confirmação de disponibilidade.

Identifique no aviso a consulta de modelo ou esforço que falhou.
Preserve as escolhas salvas e ofereça uma nova consulta.
Mantenha a recuperação da gravação do idioma dentro do guia. Sem ambiente,
permita consultar novamente ou pular.

Se o guia fechar sem confirmação de que a pessoa pulou ou concluiu a
configuração, mostre a pendência na barra de título. Consulte o estado
salvo antes de repetir a gravação.

### Recuperação do modo de acesso

Em **Composições → Recuperação do acesso**, identifique no aviso o
modo de aprovação afetado. Diferencie o modo solicitado do padrão salvo para
novas sessões. Se a leitura também falhar, deixe as opções desmarcadas,
bloqueie **Avançar** e ofereça **Verificar modo salvo**. Essa consulta
deve preservar o perfil sem efetuar outra gravação.

Quando a leitura confirmar o modo anterior, permita mantê-lo sem gravar
ou tentar aplicar a escolha após nova verificação. Se o perfil tiver
mudado, peça que a pessoa reveja as opções antes de aplicar outra mudança.
Se o agente ficar indisponível, ofereça o retorno à seleção de agente.

### Recuperação dos projetos do guia

Em **Composições → Recuperação dos projetos do guia**, diferencie a falha
na consulta inicial do catálogo de uma lista vazia. Ofereça uma nova
consulta e a opção **Concluir sem projeto**. Mostre a recuperação do
seletor de pastas no formulário e a falha de leitura das branches na
linha da pasta afetada. Preserve as outras pastas e as escolhas de branch.

Quando a resposta de cadastro se perder, verifique o catálogo antes de
repetir a operação. Mantenha os projetos confirmados fora das próximas
tentativas. Se a atualização da lista falhar após o cadastro, ofereça
uma nova consulta pelo aviso do formulário. Aguarde a confirmação de todas
as pastas cadastradas antes de encerrar. Se faltar apenas confirmar o
encerramento do guia, use o aviso da barra de título.

### Recuperação dos agentes

Em **Composições → Recuperação dos agentes**, diferencie ausência de
clientes, detecção incompleta e autenticação pendente. Mantenha os agentes
disponíveis na lista e ofereça **Detectar novamente**. Quem estiver sem
agente pode continuar e configurar o acesso depois.

Se o login já estiver em andamento em outra conexão, identifique o agente
afetado e ofereça a consulta do estado. Preserve a autenticação da outra
conexão. Se faltar a resposta ao iniciar um login, consulte o estado antes
de tentar de novo. Retome somente o login da própria conexão. Quando a
consulta confirmar que não há login ativo, permita nova tentativa explícita.
Mantenha credenciais e conteúdo do terminal fora do diagnóstico.

### Recuperação do login

Em **Composições → Recuperação do login**, mostre o aviso sobre o
diálogo de autenticação. Pause a entrada se a leitura falhar ou se o
envio ficar sem confirmação. Ao retomar, consulte o estado da última
entrada. Continue do último ponto de leitura válido. Se o serviço recusar
essa posição, recarregue a saída disponível desde o início. Nunca reenvie
automaticamente texto digitado. Exclua do diagnóstico a entrada, a saída e os identificadores
da autenticação.

Ao cancelar ou pressionar Escape, aguarde a confirmação do encerramento.
Se a resposta se perder, verifique se o mesmo login continua ativo antes
de oferecer outra tentativa de fechamento. Preserve qualquer login de
outra conexão. Quando o cliente terminar sem autenticar, permita fechar o
terminal e iniciar outro login pela ação do agente.

### Recuperação do catálogo

Em **Composições → Recuperação do catálogo**, diferencie a primeira consulta
de uma atualização. Uma falha ao antecipar a leitura em segundo plano
fica silenciosa. Ao abrir **Projetos**, consulte a lista novamente. Se a
consulta falhar, mostre o aviso no topo da página. Reserve a indicação de
lista vazia para uma leitura concluída.

Quando houver uma lista anterior do mesmo ambiente, mantenha os projetos
visíveis e informe que os dados podem estar desatualizados. Se o guia já
confirmou o cadastro, explique que falta atualizar a lista principal.
Ofereça uma nova consulta sem repetir o cadastro. Em **Nova atividade**
e **Gerenciar atividade**, identifique o projeto afetado no aviso
do formulário. Preserve o título e as escolhas já feitas.

### Recuperação de pastas

Em **Composições → Recuperação de pastas**, mantenha o lote ao cancelar o
seletor. Se o seletor falhar, ofereça nova tentativa pelo aviso.
Nomeie a pasta ou a branch afetada no aviso. Permita
cadastrar as pastas válidas e corrigir as demais sem reenviar as que já
foram confirmadas.

**Verificar cadastro** compara a pasta e a branch com o catálogo do mesmo
ambiente. Se o cadastro tiver outra branch, preserve a escolha existente.
Enquanto o resultado estiver incerto, mantenha a entrada disponível para
verificação. Depois de confirmar o cadastro, trate a falha de atualização
da lista no aviso do catálogo.

### Recuperação do clone local

Em **Composições → Recuperação do clone**, identifique no aviso a pasta
em cadastro ou o projeto selecionado na atividade. Preserve o caminho
do clone e os demais projetos. Se a consulta falhar, ofereça uma nova
leitura das branches da mesma pasta.

Se a branch escolhida ou a preferida do projeto desaparecer, deixe a
escolha pendente. Mantenha o aviso até a pessoa selecionar outra branch,
restaurar a original e atualizar a lista ou remover a entrada. Ao corrigir
a seleção, aguarde uma ação explícita para cadastrar a pasta, criar a
atividade ou incluir o projeto.

### Recuperação do projeto

Em **Composições → Recuperação do projeto**, mostre o aviso de leitura
sob o cabeçalho. Se o clone estiver indisponível, bloqueie as ações que
dependem dele. Preserve o acesso às atividades vinculadas e as regras de
remoção do cadastro. Quando faltarem apenas alguns dados, sinalize os
campos afetados. Uma falha na consulta de alterações locais ou da última
busca não confirma que o clone esteja limpo ou que a busca nunca ocorreu.

Se faltar a confirmação de abertura do VS Code, oriente a conferir as
janelas do editor antes de tentar abrir outra. Mostre a recuperação da
branch padrão junto ao seletor. Se a resposta de gravação se perder,
confira o identificador, o caminho e a branch no catálogo. Preserve uma
mudança concorrente e aguarde uma escolha explícita.

### Recuperação da sincronização

Em **Composições → Recuperação da sincronização**, identifique no aviso
sob o cabeçalho se falhou **Git fetch** ou **Git pull**. Confira o
resultado da operação e a revisão local antes de oferecer outra tentativa.
Enquanto o resultado estiver incerto, permita consultar o estado sem
executar novamente o comando Git.

Se a branch ou o commit local tiver mudado, oriente a conferir o projeto.
Exija uma nova ação explícita para sincronizar. Em caso de divergência,
preserve os commits locais e a exigência de avanço direto no pull.
Mantenha endereços do remoto, nomes de branches, identificadores de
commits e a saída bruta do Git fora do diagnóstico.

### Recuperação de pull requests

Em **Composições → Recuperação de pull requests**, mostre a falha junto
ao título da lista. Reserve **Nenhum pull request aberto** para uma
resposta válida e vazia. Se uma atualização falhar por indisponibilidade
temporária, identifique a lista anterior do mesmo repositório como
desatualizada. Oculte esses dados se o acesso for recusado ou se o
projeto ou a origem mudar.

Ofereça uma nova consulta na seção. Disponibilize **Ver no GitHub** apenas
quando a origem for conhecida e válida. Confira se o endereço de cada
pull request corresponde ao repositório e ao número retornado. Descarte
respostas tardias de outro projeto.

### Recuperação do descadastro

Em **Composições → Recuperação do descadastro**, mantenha o aviso na seção
**Remover projeto**. Informe que a pasta e os arquivos continuam no disco.
Conte todas as atividades vinculadas ao projeto, inclusive as que não
aparecem na janela. Enquanto houver vínculos, bloqueie a remoção e ofereça
uma nova consulta.

Depois de uma recusa, peça nova confirmação antes de reenviar a remoção.
Se a resposta se perder, consulte o catálogo e confira o identificador e
o caminho do cadastro original. Preserve um novo cadastro da mesma pasta.
Se a remoção foi confirmada e a lista ficou desatualizada, repita apenas
a consulta.

### Recuperação da atividade

Em **Composições → Recuperação da atividade**, mantenha no formulário de
**Nova atividade** o título, os projetos e as branches escolhidas quando
uma consulta falhar. Identifique a prévia que falhou no aviso.
Descarte a resposta de uma prévia anterior quando o título mudar.

Se a criação ficar sem confirmação, consulte a operação no ambiente de
origem antes de permitir outra tentativa. Uma atividade com o mesmo título
pode pertencer a outra operação. Abra a atividade confirmada sem repetir
a criação. Se já houver uma reserva pendente, ofereça retomar a criação
com os dados originais. Se a consulta também falhar, mantenha o aviso
e a ação de verificação disponíveis.

### Recuperação da escrita

Em **Composições → Recuperação da escrita**, identifique a pasta afetada
no título do aviso. Em **Nova atividade**, verifique a raiz das
atividades. Em **Gerenciar atividade**, apresente o resultado da pasta da
atividade e o de cada árvore de trabalho com a identificação correspondente.

Indique em qual etapa falhou a verificação do arquivo temporário. Ofereça
uma nova verificação apenas para a pasta afetada e preserve o restante do
formulário. Oriente sobre a configuração da raiz somente quando a falha
ocorrer nela. A verificação preliminar não bloqueia a criação da
atividade, que confere o acesso durante a própria operação. Se a limpeza
falhar, verifique a identidade e o conteúdo do arquivo pendente antes de
tentar removê-lo novamente.

### Recuperação da lateral

Em **Composições → Recuperação da lateral**, preserve o título digitado
no campo de edição. Se a confirmação da renomeação falhar, consulte o
título da mesma atividade. Quando outra janela tiver alterado o título,
mostre o valor atual para comparação. Aguarde revisão e envio explícito
antes de substituir o valor salvo.

Identifique a atividade de origem no painel de avisos ao falhar a
criação de sessão ou terminal. Preserve a altura da linha na lateral. Se a gravação da ordem falhar, mantenha a ordem escolhida na
janela e permita salvá-la novamente. Se a leitura falhar, preserve o
conteúdo armazenado até conseguir consultá-lo.

### Recuperação do gerenciamento

Em **Composições → Recuperação do gerenciamento**, mostre a falha de
leitura no painel de avisos da atividade. Preserve a última
lista conhecida e bloqueie alterações até atualizar os vínculos.
Mantenha a seleção ao recusar uma inclusão. Se faltar uma branch, identifique o projeto no painel de avisos.

Mostre a falha de ordenação depois da lista. Ao perder a confirmação
de uma inclusão ou mudança de ordem, consulte os projetos da mesma
atividade. Se a consulta falhar, permita apenas verificar o resultado.
Quando outra janela alterar a lista, apresente a ordem atual para
revisão e aguarde nova ação explícita. Use o aviso de conexão do
ambiente quando o serviço estiver indisponível.

Mantenha a decisão de usar o commit local e a retomada de uma cópia
interrompida junto à pasta em preparação. Se a ação ficar sem
confirmação, atualize o estado da pasta antes de decidir novamente.

### Recuperação das sessões

Em **Composições → Recuperação das sessões**, preserve o texto digitado
e identifique a sessão afetada no aviso. Preserve o acesso às
demais sessões. Em caso de falha, consulte o título salvo para a mesma
sessão. Se ele coincidir com o pedido, encerre a edição. Se houver
divergência, mostre o título atual para comparação. Aguarde revisão e
novo envio explícito. Enquanto a consulta estiver indisponível,
permita verificar o resultado e fechar a edição com Escape.

O mesmo campo atende terminais. Ao conferir uma renomeação, localize
o terminal pelo identificador na lista da atividade e confirme o nome
atual antes de permitir outro envio.

Mantenha as falhas de decisão sobre uma sugestão junto à proposta na
conversa. Confira o recibo da decisão e a identidade da proposta antes
de permitir outra tentativa. Uma proposta já encerrada deve continuar
encerrada.

### Recuperação do encerramento

Em **Composições → Recuperação do encerramento**, identifique a
sessão e explique o que impede o encerramento. Consulte as pendências atuais e
ofereça um caminho para resolvê-las na conversa. Se o resultado for
incerto, permita verificar a mesma sessão antes de encerrar ou retomar.

Mantenha a verificação acessível no diálogo de sessões encerradas
quando a sessão sair da lista de abertas. Se a confirmação da retomada
falhar, preserve o diálogo até conferir o resultado ou até a pessoa
fechá-lo. Uma alteração concorrente exige revisão. Exiba os detalhes
da operação sem o conteúdo da conversa.

### Recuperação do arquivo

Em **Composições → Recuperação do arquivo**, indique um prazo inválido
ao lado do campo de dias. Se a prévia falhar, permita repetir apenas a
inspeção. Na confirmação, identifique cada projeto cuja pasta não pôde
ser verificada. Permita atualizar a lista, cancelar ou confirmar a
decisão. Se as pendências mudarem, exija nova revisão antes de arquivar.

Se faltar a confirmação do arquivamento ou da restauração, consulte o
recibo e o estado atual da atividade. Uma restauração só se aplica ao
arquivamento revisto pela pessoa. Se o estado estiver indisponível,
permita repetir a leitura e mantenha a restauração e a exclusão
indisponíveis.

### Recuperação da memória

Em **Composições → Recuperação da memória**, indique na seção de
memória se a atividade já foi arquivada. Quando a geração falhar,
explique como prosseguir em caso de interrupção, falta de autenticação
ou resumo vazio. Peça nova autorização antes de gerar outra vez.
Ofereça a opção de continuar sem memória.

Se faltar a confirmação de uma decisão, compare o identificador da
memória com o do pedido original. Enquanto o resultado estiver incerto, permita
apenas verificar. Preserve o texto editado ao recusar uma aprovação.
Se outra decisão já tiver sido salva, mostre o estado atual e mantenha
o texto local disponível para cópia. Exclua do diagnóstico o conteúdo
das conversas, o rascunho e a resposta bruta do agente.

### Recuperação da limpeza

Em **Composições → Recuperação da limpeza**, mantenha o aviso de
remoção junto ao projeto da atividade aberta ou à prévia de limpeza
da atividade arquivada. Mostre o resultado por pasta e explique por
que uma pasta foi preservada. Se a pasta mudar depois da prévia, peça
nova inspeção e confirmação explícita. Se faltar a resposta, verifique
o pedido original antes de oferecer outra remoção.

Identifique o ambiente e o prazo nos avisos da limpeza automática.
Preserve o valor digitado após uma recusa e permita compará-lo com
o prazo salvo. Se a resposta se perder, consulte o valor em vigor.
Se o agendador falhar, indique a verificação pendente e permita
consultar seu estado sem disparar uma limpeza. Mantenha acessíveis
a edição do prazo e a prévia manual. Exclua do diagnóstico caminhos,
títulos e mensagens brutas do Git.

### Recuperação da exclusão

Em **Composições → Recuperação da exclusão**, identifique a atividade e
a pasta no diálogo de confirmação. Explique que a exclusão imediata é
irreversível e inclui arquivos locais que a limpeza de pastas poderia
preservar. Cancelar deve fechar o diálogo sem enviar a operação.

Identifique a atividade no aviso de exclusão. Se a atividade sair da lista
antes da confirmação, mantenha a verificação disponível no painel
central. Consulte a atividade e o arquivamento originais. Se a exclusão
estiver em andamento ou sem confirmação, ofereça apenas a verificação
do estado e bloqueie a limpeza. Se a exclusão automática falhar
antes de começar, preserve a opção de restaurar. Após uma recusa ou
mudança de arquivamento, peça revisão e nova confirmação explícita.

### Recuperação das raízes

Em **Composições → Recuperação das raízes**, apresente a falha de
leitura da lista no topo do painel direito. Mantenha os rascunhos
acessíveis e identifique como desatualizada a última lista conhecida.
Quando apenas uma pasta falhar, ofereça nova consulta no aviso do projeto.
Mantenha as demais pastas disponíveis.

Mostre as ações de preparação junto à pasta afetada, com as mesmas
opções de Gerenciar atividade. Se a abertura do VS Code ou do
gerenciador de arquivos ficar sem confirmação, oriente a conferir
as janelas antes de decidir se quer abrir outra. Se a criação de terminal ficar sem resposta,
consulte o pedido original antes de abrir outra instância.

Se a gravação da visualização falhar, mantenha as escolhas na janela.
Ofereça nova tentativa de salvar a visualização da mesma atividade.
Se a leitura falhar, peça confirmação explícita antes de substituir
as preferências salvas por alterações feitas na janela.

### Recuperação da árvore

Em **Composições → Recuperação da árvore**, mostre a falha de leitura
no painel de avisos do explorador e identifique a raiz e a subpasta afetadas. Só indique
uma pasta vazia após uma leitura bem-sucedida. Se uma atualização
falhar, mantenha a lista anterior identificada como desatualizada.
Permita repetir a consulta sem perder as demais pastas abertas.

Se as atualizações automáticas pararem, avise na raiz afetada e
permita retomar a observação. Mantenha a consulta dos marcadores de
rascunho nas abas de documentos, separada da leitura das pastas.

Ao abrir um arquivo removido, consulte o estado do Git antes de exibir
a comparação. Se a leitura de um rascunho falhar antes do envio à
lixeira, interrompa a confirmação e permita conferir de novo ou cancelar.

### Recuperação de nomes

Em **Composições → Recuperação de nomes**, indique o problema sob o
campo de nome do arquivo ou da pasta. Explique se o nome é inválido,
reservado ou já está em uso. Mantenha o texto editável após uma recusa.
Enter envia o nome corrigido e Escape cancela a edição.

Se houver um rascunho pendente, peça que a pessoa salve ou resolva
a edição antes de renomear. Se a alteração ficar sem confirmação,
preserve o nome em um campo somente para leitura e ofereça a
verificação do pedido original.
Se a origem ou o destino mudar, ou se a consulta não encontrar o
pedido nem o recibo, permita revisar a pasta sem repetir a alteração.
Atualize as abas e o histórico de operações uma única vez depois
de confirmar o resultado.

### Recuperação de transferências

Em **Composições → Recuperação de transferências**, mostre a falha
no painel de avisos do explorador e identifique a raiz afetada.
Se a leitura da área de transferência falhar, impeça a colagem de uma
seleção anterior. Permita conferir a origem e o destino antes de
repetir uma operação recusada.

Se faltar a resposta, consulte o pedido original. Em uma transferência
parcial, atualize apenas os itens confirmados e oriente a selecionar
os restantes após revisar as pastas. Ao desfazer ou refazer, preserve
o trabalho que mudou desde a operação original. Mantenha as falhas de
criação e renomeação direta junto ao campo de nome.

### Recuperação da lixeira

Em **Composições → Recuperação da lixeira**, mantenha os avisos de
envio no diálogo de confirmação. Confira as versões dos itens e os
rascunhos abertos antes de prosseguir. Após uma recusa, ofereça nova
conferência e peça outra confirmação. Em caso de envio parcial, feche
apenas as abas dos itens confirmados e revise somente os restantes.

Se a resposta se perder, permita consultar o pedido original sem
reenviar os itens. Escape recolhe o aviso pendente para a raiz da
árvore, onde a verificação continua acessível. Se o item tiver mudado
desde a criação ou cópia, interrompa a ação de desfazer e explique o
motivo no painel de avisos do explorador.

### Recuperação da busca

Em **Composições → Recuperação da busca**, mantenha a consulta digitada
e os resultados das demais raízes ao recusar a leitura de uma pasta.
Exiba o aviso na raiz afetada e permita repetir a consulta nela. Se
apenas parte das subpastas puder ser lida, preserve os arquivos
encontrados e indique quantas subpastas ficaram inacessíveis.
Durante a busca, expanda as raízes temporariamente. Escape restaura
a expansão anterior e descarta respostas atrasadas.

Só afirme que uma raiz não tem correspondências quando a consulta
terminar sem falhas e sem corte na leitura. Diferencie o limite de
5.000 arquivos consultados por raiz do limite de 200 resultados
exibidos. Oriente a refinar o termo quando houver mais resultados.

### Recuperação de terminais

Em **Composições → Recuperação de terminais**, vincule o aviso de
consulta à atividade. Se uma atualização falhar, exiba
a lista anterior como desatualizada e suspenda as ações até a nova
leitura. Se a criação perder a confirmação, confira o recibo e a
presença do terminal na lista antes de iniciar outro processo.

Identifique o terminal nos avisos de nome e encerramento. Ao
encerrar, verifique o estado do processo antes de fechar a aba. Se o
processo continuar ativo, peça revisão antes de outro pedido. Se ele
estiver terminando ou a consulta falhar, permita verificar o estado
sem repetir o encerramento.

### Recuperação do terminal

Em **Composições → Recuperação do terminal**, mantenha a falha e as
ações no painel de avisos, com o nome da aba. Se a leitura parar, confira o processo antes
de retomar a saída. Preserve a posição da leitura quando possível.
Se a posição for inválida, recarregue a saída disponível e sinalize
eventual perda de histórico. Suspenda a entrada se o processo estiver
encerrando ou já tiver terminado.

Confira a entrega de teclas e comandos pelo identificador da operação.
Evite reenvios automáticos e preserve a revisão pendente. Uma falha de
cópia deve manter a seleção. Ao repetir o ajuste de tamanho, use as
dimensões atuais da aba. Omita comandos e saída do diagnóstico.

### Recuperação de documentos

Em **Composições → Recuperação de documentos**, explique a falha de
reserva de uma worktree na própria aba e aguarde a reserva antes de
liberar a edição. Ao falhar a leitura, ofereça nova consulta. Se o
arquivo sair do caminho original, mantenha o texto aberto, inclusive
as alterações locais. Permita conferir o caminho e salvar uma cópia.
Se a cópia perder a confirmação, confira o destino antes de repetir a
escrita. Se a resposta do salvamento se perder, confira a versão no
disco e preserve as versões em conflito até a pessoa decidir.

Ao fechar a aba, se duas tentativas de liberar a reserva falharem e a
consulta não confirmar a liberação, mantenha a pendência no painel
de avisos da atividade. Ao tentar de novo,
libere apenas essa reserva.

Quando o formato impedir a prévia, ofereça abrir a pasta no gerenciador
de arquivos. Identifique essa ação no aviso. O diagnóstico
deve omitir caminhos e conteúdo do arquivo.

### Recuperação do código

Em **Composições → Recuperação do código**, diferencie a leitura
inicial, a atualização do rascunho e a gravação no arquivo. Mantenha
o aviso na aba afetada. Preserve o texto, a seleção e a indicação de
edição pendente ao falhar uma gravação. Ao retomar a edição, devolva
o foco ao editor sem mover a seleção.

Antes de reenviar o rascunho, consulte a operação original e confira
a revisão e a versão de base. Se o arquivo tiver nome, verificar o
salvamento consulta o disco. Se a edição continuar pendente, aguarde
uma nova solicitação para salvar.

Se o Monaco falhar ao carregar, ofereça o texto para leitura e cópia
e permita carregar o editor de novo. Uma falha de realce de sintaxe
deve preservar a edição como texto simples.

### Recuperação do Markdown

Em **Composições → Recuperação do Markdown**, diferencie a falha ao
carregar ou iniciar o editor da falha em uma imagem. No corpo da aba,
ofereça carregar o editor novamente ou abrir o código com o texto
preservado. Mantenha as falhas de leitura e salvamento no aviso
compartilhado do documento.

Mostre o aviso da imagem no lugar dela, com ações acessíveis pelo
teclado. Preserve a edição do restante do texto. Consulte as imagens
locais pelo serviço e descarte respostas de referências antigas.
Se a referência sair da área permitida, ofereça revisar o código.
Omita caminhos, endereços e conteúdo do diagnóstico.

Se o Mermaid falhar, preserve o código do diagrama e ofereça editar
o bloco ou gerar a prévia novamente no mesmo local.

### Recuperação da imagem

Em **Composições → Recuperação da imagem**, explique no corpo da aba
se a leitura falhou, se o arquivo excede 30 MiB ou se o visualizador
recebeu dados que não conseguiu exibir. Ofereça nova leitura, detalhes
e a opção de localizar o arquivo quando o destino for válido. Ao
substituir a imagem, retire as dimensões e o tamanho anteriores até
confirmar os novos dados. Preserve a escolha entre ajustar à janela
e mostrar em tamanho real.

Se o gerenciador de arquivos falhar, mantenha a orientação junto ao
botão da pasta e preserve o aviso da imagem. Permita repetir a abertura
após uma recusa. Se faltar confirmação, peça que a pessoa confira as
janelas abertas antes de pedir a abertura de novo.

### Recuperação da consulta

Em **Composições → Recuperação da consulta**, mantenha o SQL no editor
e identifique a aba no aviso, sem mover o resultado. Se a consulta precisar de
correção, devolva o foco ao editor e indique a linha quando disponível.
Se os dados estiverem inacessíveis ou o formato for inválido, oriente
a conferir o arquivo e permita repetir a leitura. Omita o SQL, os nomes
de colunas, os valores das linhas e os caminhos do diagnóstico.

Diferencie uma consulta sem instruções de uma consulta válida com
zero linhas. Quando houver mais de 10.000 linhas, informe o limite de
exibição junto à contagem.

Se a pessoa editar a consulta durante a execução, descarte a resposta
anterior. Sinalize os resultados e o esquema desatualizados. Suspenda
novas execuções enquanto houver uma consulta em andamento. Se o arquivo
tiver edições pendentes, indique que a consulta usa os dados salvos.

### Recuperação de Salvar como

Em **Composições → Recuperação de Salvar como**, mantenha o texto do
documento sem título durante a escolha do destino. Se o nome for
inválido, reservado, ocupado ou já usado por uma aba aberta, explique
o motivo no aviso do diálogo e devolva o foco ao campo Nome.

No aviso, diferencie a lista de projetos da leitura da pasta. Repita
apenas a consulta afetada. Mantenha a pasta da atividade disponível se
a lista de projetos falhar. Preserve o nome, o projeto e a pasta ao
repetir a leitura. Permita voltar à pasta anterior.

Após perder a confirmação da gravação, verifique as abas e o conteúdo
do destino antes de permitir outra tentativa. Se o arquivo tiver sido
criado e a troca da aba falhar, preserve o rascunho e oriente a conferir
o arquivo. Se a revisão do rascunho mudar, volte ao editor.

Em **Composições → Divergência ao salvar como**, a aba já foi
substituída e a leitura do destino confirmou conteúdo diferente.
Preserve o texto local em modo de leitura. Permita comparar com o disco,
salvar uma cópia e voltar ao editor. Mantenha o foco inicial em Voltar.
Exija uma decisão explícita para liberar o texto e usar o arquivo em
disco. Bloqueie o descarte enquanto a cópia aguarda confirmação.
Uma falha de leitura mantém a verificação pendente.

### Recuperação de alterações pendentes

Em **Composições → Recuperação de alterações pendentes**, mantenha
as ações de recuperação na confirmação de fechamento. Se a leitura
do rascunho falhar, permita repetir a consulta ou cancelar. Cancelar
mantém a aba aberta com a edição pendente. Se o texto ou a revisão
tiver mudado, devolva a decisão ao editor.

Confira o resultado de salvar ou descartar antes de fechar a aba.
Para confirmar um descarte após perder a resposta, confira o recibo
do pedido original. Enquanto houver dúvida, ofereça verificar o estado
sem repetir a ação. Se o arquivo mudar no disco, permita comparar as
versões e salvar uma cópia. Mantenha o original e a edição local
disponíveis se a criação da cópia falhar.

### Recuperação de cópia

Em **Composições → Recuperação de cópia**, ofereça as mesmas ações
na aba e na confirmação de fechamento. Ao comparar, releia o arquivo
e mostre a versão do disco ao lado do rascunho. Se a leitura falhar,
ofereça nova consulta junto à ação de comparar. Mantenha a opção de
salvar uma cópia mesmo quando o arquivo original tiver sido movido.

Crie a cópia com nome disponível e preserve os arquivos existentes.
Se a resposta se perder, confira o recibo e o conteúdo do destino.
Mantenha a verificação pendente ao alternar entre a aba e o diálogo.
Distinga uma cópia alterada no disco de uma edição local posterior ao
pedido. Omita nomes, caminhos e texto do diagnóstico.

### Recuperação de trecho

Em **Composições → Recuperação de trecho**, identifique no aviso o
editor de origem. Confira a sessão e a conversa escolhidas antes de
acrescentar o trecho ao texto já digitado no campo de mensagem. Deixe
o envio ao agente a cargo da pessoa. Se o destino tiver mudado, peça
nova escolha. Preserve a seleção ao cancelar.

Se a inserção perder a confirmação, confira o rascunho antes de tentar
outra vez. Abra a conversa sem inserir o trecho novamente. Se a falha
for na abertura da aba, use a recuperação de abas. Trate a recusa de
cópia no menu de Markdown junto ao editor, com nova tentativa explícita.
Omita a seleção, o rascunho e os caminhos do diagnóstico.

### Recuperação da busca no conteúdo

Em **Composições → Recuperação da busca no conteúdo**, mantenha o
aviso sobre o conteúdo sem deslocar a barra de busca. Enquanto
o conteúdo carrega, indique a espera. Use 0/0 quando a busca terminar
sem correspondências. Se falhar a leitura ou a observação do conteúdo,
retire a contagem até a próxima busca válida.

Se apenas o realce falhar, preserve a contagem e a navegação até as
ocorrências. Ofereça repetir a busca e consultar detalhes sem expor o
termo ou o texto pesquisado. Em **Composições → Buscas independentes**,
restrinja os realces e a recuperação ao painel ativo. Escape deve
fechar apenas a busca atual e devolver o foco à origem.

### Recuperação do índice

Em **Composições → Recuperação do índice**, mantenha o aviso junto
ao projeto afetado em Alterações. Se a leitura do Git falhar, permita
consultar o estado novamente. Identifique os grupos anteriores como
desatualizados e suspenda as ações de escrita até recuperar a leitura.
Se a inspeção for parcial, indique que faltam dados antes de permitir
mudanças no índice. Preserve a mensagem de commit durante a recuperação.

Confira a versão ao preparar, retirar do índice ou descartar uma
alteração. Se faltar confirmação, consulte o resultado sem repetir a
ação. Se o arquivo tiver mudado, peça revisão e uma nova decisão. Para
descartar, solicite nova confirmação e explique quando o arquivo irá
para a lixeira. Omita caminhos, conteúdo e a saída do Git do diagnóstico.

### Recuperação do commit

Em **Composições → Recuperação do commit**, indique a falta de mensagem
no aviso da lateral e mantenha o foco no campo. Se o índice estiver vazio, peça
confirmação antes de preparar todas as alterações. Se o estado do projeto
mudar durante a confirmação, peça revisão antes de criar o commit.

Em caso de recusa, preserve a mensagem e indique se os arquivos já
foram preparados. Se faltar confirmação, consulte o recibo e o histórico
do Git antes de permitir outra tentativa. Quando o commit for confirmado,
limpe apenas a mensagem daquele pedido e preserve edições posteriores.
Omita a mensagem, os caminhos e a saída do Git do diagnóstico.

### Recuperação do remoto da atividade

Em **Composições → Recuperação do remoto da atividade**, mantenha o
aviso identificado pelo projeto em Alterações. Sem uma branch local
ou com conflitos, suspenda Pull e Push. Sem uma branch remota
configurada, desabilite Pull e indique que Push publica em `origin`.
Confira a branch, o destino e o estado local antes de agir.

Quando faltar confirmação, oculte as contagens de commits e suspenda
as ações de sincronização. Consulte a operação sem repetir o pedido.
Se o Git voltar a responder e faltar o recibo, peça que a pessoa
confira a branch remota antes de decidir novamente. Omita endereços,
nomes de branch, credenciais e saída do Git do diagnóstico.

### Recuperação do diff

Em **Composições → Recuperação do diff**, mostre o aviso sobre a comparação
sem mover a barra ou o conteúdo. Diferencie uma leitura recusada de uma comparação
sem alterações. Se a atualização falhar, identifique a última leitura
como desatualizada. Se faltar apenas uma seção do projeto, informe
qual falhou e mantenha visível a seção disponível.

Na comparação de arquivo, preserve o patch do Git quando faltarem as
versões completas ou o editor falhar. Permita repetir a leitura ou
carregar o editor novamente. Identifique arquivos binários e preserve
a distinção entre um lado ausente e um arquivo vazio. Se a gravação do
modo de visualização falhar, mantenha a escolha na janela e permita
salvar a preferência de novo.

### Recuperação da prévia da base

Em **Composições → Recuperação da prévia da base**, mantenha os avisos
de consulta e abertura da prévia junto à base do projeto em Alterações.
Ofereça repetir apenas a leitura afetada e consultar os detalhes.
Diferencie uma previsão indisponível de uma previsão sem conflitos.

Dentro da confirmação, se o projeto mudou, peça para atualizar a prévia.
Mostre as mudanças locais e as opções para preservá-las antes de pedir
nova confirmação. Se a resposta da integração se perder, consulte o
andamento sem repetir a operação. Mantenha a verificação acessível
junto ao projeto ao fechar o diálogo. Quando houver uma integração
pendente, encaminhe a pessoa à resolução.

### Recuperação do conflito

Em **Composições → Recuperação do conflito**, se não for possível consultar
a operação pendente, ofereça nova leitura no projeto em Alterações e na
aba de diff. Preserve a última operação conhecida do projeto.

Mostre a falha de leitura ou resolução no topo do editor. Se a leitura
falhar, permita consultar novamente antes de liberar a conclusão.
Preserve a edição manual por arquivo e revisão. Se o arquivo mudar,
ofereça o texto anterior para cópia e peça uma nova decisão sobre a
versão atual.

Ao concluir ou abortar o merge, mostre a recusa dentro da confirmação.
Mantenha o texto ao cancelar. Se faltar a resposta de uma ação,
verifique o andamento antes de oferecer uma nova decisão. A verificação
não deve repetir a gravação. Mantenha o conteúdo dos arquivos e as
mensagens brutas do Git fora dos detalhes.

### Recuperação da integração

Em **Composições → Recuperação da integração**, mantenha o acesso à
operação pendente em Alterações mesmo que a consulta do Git falhe.
No editor, indique os arquivos em colisão e o identificador do stash.
Só afirme que o trabalho está guardado quando a consulta confirmar a
presença do stash. Se a consulta falhar ou o stash estiver ausente,
permita verificar de novo e mantenha bloqueada a ação de preservá-lo.

Explique que encerrar e manter o stash deixa a recuperação dos arquivos
para depois. Peça confirmação e permita cancelar. Se a ação for recusada,
atualize o estado antes de oferecer nova confirmação. Se o resultado
estiver incerto, consulte o recibo sem repetir a operação. Mantenha
caminhos e identificadores do Git fora do diagnóstico.

### Recuperação da assistência em conflitos

Em **Composições → Recuperação da assistência em conflitos**, mantenha o
aviso dentro de Resolver com IA. Se a análise falhar ou a resposta for
inválida, preserve a pergunta, o histórico do agente e a edição manual.
Ofereça revisar a pergunta, consultar os detalhes e continuar no editor.
A revisão da pergunta aguarda uma nova ação para enviar.

Antes de aplicar uma sugestão, confira se o conflito ainda corresponde
à versão em revisão. Se a leitura falhar, permita rever a proposta sem
solicitar outra análise. Em uma aprovação em lote, aplique ao editor
apenas os trechos válidos e informe quantos ficaram desatualizados.
Preserve edições manuais em trechos alterados ou ambíguos. Salvar
a resolução no Git exige uma decisão separada.

### Recuperação das verificações

Em **Composições → Recuperação das verificações**, diferencie uma falha
na consulta do GitHub de uma verificação concluída com falha. Mantenha o
aviso junto ao projeto em Verificações. Ofereça repetir a consulta,
ver detalhes e, se o problema for o remoto, conferir o projeto.

Se faltarem comentários ou revisões, mantenha os resultados disponíveis
e identifique a parte que faltou. Preserve o filtro de pessoas e bots.
Em falha temporária, identifique os dados anteriores como desatualizados
e retire os indicadores de resultado atual. Oculte dados antigos ao
perder acesso ou mudar a origem. Distinga uma branch sem pull request
de um checkout com HEAD destacado.

Para um link relativo em comentário, ofereça abrir o pull request no
GitHub ou fechar o aviso para continuar a leitura.

### Recuperação do histórico da conversa

Em **Composições → Recuperação do histórico da conversa**, apresente a
falha junto ao pedido para o agente ler conversas anteriores da sessão.
Se o pedido for recusado, permita revisar a permissão antes de outra
decisão. Se faltar confirmação, ofereça verificar o estado e consultar
os detalhes. A verificação não concede acesso nem envia mensagens.
Mantenha o rascunho e preserve o escopo da conversa atual.

Mantenha as ações de detecção de agentes junto ao compositor. Ofereça
detectar novamente e configurar os agentes. Se houver outro disponível,
permita escolhê-lo. Mantenha o aviso de conexão no ambiente e as
decisões de título no cartão da sugestão.

### Recuperação da conexão do agente

Em **Composições → Reconexão → Histórico**, mostre a causa
atual acima do compositor. Se a nova tentativa falhar por outro motivo,
atualize a orientação e as ações. Quando o histórico estiver indisponível,
ofereça reconectar ou criar uma sessão. Se for necessário autenticar,
ofereça o login do agente no ambiente da conversa. Oriente a conferir a
configuração quando o cliente estiver indisponível ou incompatível.

Mantenha a conversa e o rascunho durante a recuperação. Se a resposta
da reconexão se perder, consulte o estado antes de permitir outra
tentativa. Preserve os detalhes da operação sem incluir texto bruto
do cliente, credenciais ou mensagens da conversa.

### Recuperação do histórico de mensagens

Em **Composições → Recuperação do histórico de mensagens**, diferencie
falha, interrupção e limite de uso no fim do turno. Mostre o horário de
retorno quando disponível. Preserve as respostas recebidas. Na conversa
ativa, permita revisar no compositor sem preencher, substituir ou enviar
o rascunho. Mantenha o texto bruto da falha fora do aviso e dos detalhes.

No painel de avisos, diferencie uma falha ao copiar de uma falha
no envio. Permita repetir a cópia sem enviar nada. Oriente conferir o
histórico antes de decidir sobre outro envio. Mantenha a recuperação
de um link associada à aba da conversa. Tentar abrir o arquivo de novo não executa a ferramenta.

### Recuperação do conteúdo rico

Em **Composições → Recuperação do conteúdo rico**, mantenha cada aviso
no bloco que originou a ação. Se o diagrama falhar, preserve o código
Mermaid e ofereça tentar gerar o diagrama novamente. Se um link local
falhar, permita repetir a abertura junto à resposta.

Em blocos de comandos, preserve o texto e a opção de copiar quando a
consulta das linguagens falhar. Repita apenas a ação afetada. Diferencie
revisar no terminal de executar. Se faltar confirmação da criação do
terminal, verifique o resultado antes de oferecer outra tentativa.
Mantenha o comando fora dos detalhes da falha.

### Recuperação de detalhes das ferramentas

Em **Composições → Recuperação de detalhes das ferramentas**, diferencie
na linha da ferramenta falha, recusa, interrupção e execução sem conclusão.
Ao expandir, mantenha a orientação junto ao resultado. Se falhar a
leitura da saída estendida, preserve o trecho já disponível e permita
repetir a consulta. Informe quando a saída armazenada atingiu o limite.

Se a comparação falhar, permita conferir a edição e recalcular o diff
localmente. Se faltar a posição de um trecho, indique essa limitação
na comparação. Mantenha o aviso de arquivo junto ao link da ferramenta.
Nenhuma dessas ações deve executar a ferramenta novamente.

### Recuperação de subagentes

Em **Composições → Recuperação de subagentes**, diferencie na lateral
e na aba da tarefa os estados de falha, interrupção e ausência de
conclusão. Preserve o histórico registrado para a tarefa. Quando a
referência da aba estiver indisponível, indique isso no cabeçalho
e permita voltar à conversa de origem quando ela estiver disponível.
Se faltar o vínculo com a chamada que iniciou a tarefa, indique a
indisponibilidade na lista. Reserve o resumo para tarefas concluídas.

Na conversa de origem, mantenha os detalhes da falha junto à delegação.
O retorno à conversa preserva o rascunho. Consultar os detalhes ou
revisar a conversa não deve iniciar outra tarefa nem enviar mensagens.

### Recuperação do compositor

Ao enviar, mostre a mensagem na conversa e libere o campo para o próximo
rascunho no mesmo momento. Bloqueie um novo envio até a confirmação.
Se o recibo chegar antes do histórico, retire o estado de envio e mantenha
a mensagem visível até chegar a mensagem ou a atualização da fila com o
mesmo identificador de operação. A tela inicial não deve reaparecer.
Mantenha o rascunho salvo até o recibo ou a próxima edição. Se o envio
falhar, devolva o texto ao campo somente se não houve outra edição.

Em **Composições → Recuperação do compositor**, diferencie uma falha
ao guardar o rascunho de uma falha ao enviar. Se a gravação local
falhar, mantenha o texto no campo e ofereça tentar guardá-lo de novo.
No aviso da conversa, permita revisar o conteúdo após uma recusa
confirmada. Se houver dúvida sobre o envio, consulte o recibo da
operação antes de liberar uma nova decisão. Preserve edições posteriores.

Se falhar a interrupção, identifique a conversa no aviso.
Confira o turno original. A verificação não deve enviar outra mensagem
nem interromper um turno posterior. Mantenha o texto da conversa e do
rascunho fora dos detalhes.

### Recuperação de anexos

Em **Composições → Recuperação de anexos**, mantenha o texto e as imagens
aceitas quando a pessoa colar ou arrastar um arquivo incompatível. Avise
junto aos anexos se o arquivo ultrapassar 50 MB, se o conjunto exceder
64 MB ou se houver mais de 20 imagens. Permita remover uma imagem
ilegível antes do envio. Preserve os anexos do rascunho na janela
durante uma recusa de envio.

Em uma mensagem já enviada, mostre a falha junto à imagem afetada.
Permita repetir a leitura apenas dessa imagem, sem reenviar a mensagem.
Mantenha nomes, conteúdo e identificadores dos anexos fora dos detalhes.

### Recuperação de sugestões

Em **Composições → Recuperação de sugestões**, indique no menu de
`@` ou `/` qual consulta falhou. Preserve as opções das outras fontes.
Diferencie uma consulta sem correspondências de uma lista incompleta
por falha ou limite de leitura. Se o agente ou a conexão mudar durante
a consulta de comandos, descarte a resposta antiga.

Permita acessar o aviso pelo teclado com F6 e voltar ao texto sem perder
a digitação. Durante a leitura ou uma falha sem opção selecionável,
Enter não deve enviar a mensagem. Ao consultar uma menção no histórico,
mostre a falha junto à referência e permita conferir a origem de novo.

### Recuperação da fila

Em **Composições → Recuperação da fila**, identifique a conversa no aviso
e preserve o texto no campo de edição. Se outra janela remover a mensagem, conserve a edição
para cópia e impeça que a alteração seja aplicada a outro item.

Indique no aviso qual ação da fila foi recusada. Diferencie uma fila pausada de uma ação com resultado incerto.
Ao pausar por falha na entrega, indique se é preciso conferir um anexo
ou a conexão e o histórico. Revisar abre a fila sem retomar o envio.
Verificar deve apenas consultar o que ocorreu. Preserve os demais itens
e a ordem da fila. Os detalhes devem omitir o conteúdo da mensagem.

### Recuperação do modo da sessão

Em **Composições → Recuperação do modo**, mostre o acesso vigente
no compositor. Durante um turno, indique separadamente a escolha para o
próximo. Permita cancelar o agendamento. Uma troca agendada não altera
as permissões do turno em curso.

Se a troca for recusada, informe qual modo continua ativo e permita
revisar a escolha. Se faltar confirmação, ofereça a verificação do
resultado sem reaplicar a mudança. Preserve a mensagem digitada e
mantenha o conteúdo do rascunho fora dos detalhes. Ao detectar argumentos
inválidos de um comando de painel, permita revisar o texto no compositor.

### Recuperação do modelo da sessão

Em **Composições → Recuperação do modelo**, sinalize a falha de
consulta na lista do agente afetado. Identifique os dados anteriores
e mantenha acessíveis os outros agentes. Se a consulta de esforço
falhar, ofereça nova leitura na coluna correspondente. Mudar para
o padrão do agente exige uma escolha explícita.

Mostre o aviso de favoritos acima das estrelas. Se o armazenamento
contiver dados inválidos, preserve-os e permita consultar todos os
modelos. Ao reiniciar a lista por escolha da pessoa, confirme a cópia
local dos dados originais antes de salvar a lista vazia. Após falha de
gravação, releia os favoritos sem repetir a alteração.

No aviso do seletor, permita revisar uma configuração recusada ou
alterada em outra janela. Uma verificação de resultado incerto deve
consultar a escolha efetiva sem repetir a gravação. Mantenha o acesso
a essa verificação pelo compositor após fechar o seletor. Se o problema
estiver na configuração inicial, ofereça ali uma nova consulta ou a
abertura do seletor.

### Recuperação da troca de agente

Em **Composições → Recuperação da troca**, indique na revisão a
origem, o destino e a escolha entre resumo e histórico. Mostre a
falha de preparação ou de cancelamento na camada do seletor. Se o
seletor já estiver fechado, mantenha o aviso na área de trabalho.
A verificação da prévia deve consultar a tentativa original sem
confirmar ou enviar o contexto.

Se o resumo falhar ou o histórico exceder o limite do destino,
permita revisar outro método ou agente antes de confirmar. Se a
entrega continuar incerta, mantenha a troca bloqueada e ofereça
verificação no destino sem reenvio. Se o destino recusar a retomada,
permita revisar uma conversa nova antes de autorizar outra transferência.
Omita o contexto da conversa e a resposta bruta do provedor nos detalhes.

### Recuperação de aprovações

Em **Composições → Recuperação de aprovações**, mostre o aviso junto
ao pedido na conversa ou na aba do subagente. Enquanto a decisão estiver
sem confirmação, impeça nova resposta ao mesmo pedido. Mantenha o aviso
acessível na área de solicitações mesmo se o cartão sair da lista.

Verificar deve consultar a tentativa original. Se o pedido continuar
ativo, permita revisar a ação e a justificativa antes de uma nova decisão.
Se o pedido expirar, desaparecer ou já tiver resposta, permita dispensar
o aviso. Omita o comando, a decisão, a justificativa e os identificadores
nos detalhes do erro.

### Recuperação de perguntas

Em **Composições → Recuperação de perguntas**, avise no cartão quando
faltar uma resposta obrigatória. Preserve as opções
marcadas e o texto livre por conversa e pedido. Se uma resposta
imediata por dígito falhar, mantenha a opção selecionada para revisão
antes de permitir outro envio.

Se faltar confirmação, permita apenas consultar a resposta original.
Ao expirar o pedido ou chegar uma resposta concorrente, encerre a
possibilidade de responder àquele cartão. Preserve o rascunho local
em modo de leitura para cópia antes de dispensar o aviso. Omita
enunciados, alternativas e texto digitado nos detalhes do erro.

### Recuperação do status

Em **Composições → Recuperação do status**, mostre os avisos na seção
afetada de `/status`. Uma falha ao obter a conta deve preservar os
demais dados válidos da sessão. Na seção de uso, diferencie uma leitura
sem cotas, dados anteriores identificados pelo serviço e uma falha de
consulta. Não reapresente a identidade ou o saldo anterior após perder
a conexão.

Repita apenas a consulta afetada. Se a cópia do diagnóstico falhar,
ofereça nova tentativa no rodapé. Mantenha caminhos, credenciais e
identificadores da sessão fora do diagnóstico. Ao fechar o painel,
devolva o foco ao compositor.

### Recuperação de habilidades

Em **Composições → Recuperação de habilidades**, mostre a falha de
consulta junto ao catálogo de `/skills`. Diferencie filtro sem resultados,
leitura incompleta e restrição de comandos pelo modo de acesso. Preserve
o filtro ao repetir a consulta. Em uma leitura parcial, mantenha os
itens válidos disponíveis. Se a atualização falhar e a lista anterior
continuar visível, sinalize a desatualização e bloqueie a inserção e
a cópia. Retire a lista se a resposta for inválida ou o agente mudar.

Se a cópia do caminho falhar, mantenha a seleção e ofereça nova tentativa.
Os detalhes do erro devem omitir o caminho. Inserir uma habilidade deve
voltar ao compositor sem enviar a mensagem.

### Recuperação do catálogo MCP

Em **Composições → Recuperação do catálogo MCP**, apresente falhas da
consulta ou leituras incompletas no topo de `/mcp`. Se a conexão falhar,
identifique a lista anterior e preserve a seleção sem permitir ações nos
dados desatualizados. Limpe os dados se o contexto da conexão for inválido.

Nos detalhes do servidor, diferencie falha de conexão, cancelamento
e estado desconhecido. Ofereça nova leitura e detalhes sem mensagens
brutas do servidor. Identifique também servidores desativados, ainda
não iniciados ou com autenticação pendente. Uma leitura apenas do perfil
não comprova a conexão. Após falha de recarga, verificar deve consultar
a lista sem repetir a recarga.

### Recuperação do login MCP

Em **Composições → Recuperação do login MCP**, mostre a falha de
autorização junto ao servidor selecionado. Ofereça o endereço de
autorização apenas na conexão de origem, com HTTPS ou HTTP local.
Remova o link quando a conexão mudar. Confira a identidade do servidor
antes de aceitar a confirmação.

Em **Configuração**, diferencie uma alteração recusada, uma confirmação
pendente e uma falha de recarga após gravar. Verificar deve consultar o
catálogo sem repetir a alteração. Em **Recursos**, mostre o aviso junto
ao recurso afetado e permita repetir apenas a leitura. O diagnóstico
deve omitir endereços, caminhos e conteúdo dos recursos.

### Recuperação da ferramenta MCP

Em **Composições → Recuperação da ferramenta MCP**, restrinja a execução
a ferramentas de leitura em servidores que permitem a ação. Se os
argumentos não formarem um objeto JSON válido, indique a correção junto
ao campo e mantenha o texto disponível. Confira também as restrições
do esquema publicado antes da execução.

Se a leitura falhar, identifique a ferramenta no aviso. Direcione o
foco para Revisar na falha correspondente. Ao revisar, expanda a
ferramenta se necessário e foque o campo de argumentos. Preserve
os argumentos por servidor e ferramenta ao trocar de seção no painel.
Revisar não deve executar a leitura. Retire o resultado antigo ao editar
ou após uma falha. Descarte respostas de outra conexão. Omita argumentos,
resultados e erros brutos do servidor no diagnóstico.

### Recuperação dos ajustes

Em **Composições → Recuperação dos ajustes**, mostre a falha de gravação
no painel de avisos e vincule a orientação ao campo afetado. Preserve o valor
pendente ao navegar entre seções. Diferencie a rejeição de um valor,
a falha ao gravar e a falta de confirmação após a gravação.

Se o resultado for incerto, releia o perfil antes de repetir uma escrita.
Uma edição concorrente exige revisão da preferência afetada. Mostre a
falha de restauração no painel de avisos. Ao restaurar uma página, todos
os ajustes ou uma preferência que amplie o acesso, peça nova confirmação
após conferir o estado salvo. Omita conteúdo do perfil, caminhos e mensagens brutas de sistema
nos detalhes.

### Recuperação da fonte

Em **Composições → Recuperação da fonte**, vincule a orientação ao
campo de tamanho ou família da fonte. Para o editor e o terminal,
aceite tamanhos inteiros de 8 a 64 px. Mantenha a edição inválida ao
trocar de seção e preserve o valor salvo até a correção.

**Restaurar valor anterior** e Escape no campo desfazem a edição local
sem gravar no perfil. Mantenha o foco no campo. Se o valor salvo mudar
durante a digitação, preserve o texto e peça revisão. A ação de restaurar
o padrão é independente e pode alterar o arquivo de preferências.

### Recuperação dos padrões de sessão

Em **Composições → Recuperação dos padrões de sessão**, mostre as falhas
de detecção junto à ação de detectar agentes. Em **Sessões**, diferencie
a falha de consulta do catálogo de uma escolha salva que deixou de
estar disponível. Indique o modelo ou esforço afetado na coluna
correspondente. Atualizar o catálogo não deve substituir os padrões
salvos por outro modelo ou nível de esforço.

Identifique no aviso o agente, modelo ou esforço cuja gravação falhou.
Mantenha os avisos de acesso e de exibição de ferramentas junto a cada
campo. Se o resultado for incerto, consulte o perfil sem repetir a
gravação. Mantenha o campo, o valor e as ações **Conferir** e **Ver
detalhes** visíveis juntos no aviso de exibição de ferramentas.
Antes de oferecer outra tentativa, confira a disponibilidade
da escolha para o agente atual.

### Recuperação de atalhos

Em **Composições → Recuperação de atalhos**, diferencie no editor uma
combinação vazia, uma condição inválida e uma atribuição duplicada.
Se outro comando já usar as teclas no mesmo contexto, identifique a
atribuição afetada antes de permitir uma reatribuição explícita.
Mantenha o atalho anterior até confirmar a gravação.

Exiba a falha de gravação no editor ativo. Para ações sobre a lista,
mantenha o aviso junto à lista sem repetir a mesma mensagem no editor.
Uma consulta de resultado incerto deve verificar as preferências e os
atalhos antes de liberar outra alteração. Omita o conteúdo dos arquivos
e os caminhos locais nos detalhes.

Ao falhar a leitura dos grupos expandidos, ofereça nova consulta e
permita salvar os grupos atuais apenas por escolha explícita. Se a
gravação falhar, preserve a visualização na janela.

### Recuperação da aparência

Em **Composições → Recuperação da aparência**, mostre a falha de
gravação junto à preferência de idioma, tema ou cor. Para a posição
das atividades, use o aviso no topo da página. Identifique a escolha
solicitada e mantenha no controle o valor confirmado. Após recusa,
permita tentar de novo ou cancelar. Se o
resultado for incerto, ofereça a consulta do valor salvo sem nova escrita.

Enquanto houver alteração pendente, impeça mudanças incompatíveis de
tema ou cor. Se a preferência já estiver salva e o menu ou a barra de
título não refletir a escolha, ofereça no aviso da janela uma nova
tentativa de aplicar o ajuste ao componente afetado.

Se faltar o tema salvo, aplique o padrão temporariamente. Só grave
após confirmação e preserve as cores personalizadas. Se a prévia das
cores falhar, use um único aviso no grupo e permita reler todas as cores.

### Recuperação do prazo

Em **Composições → Recuperação do prazo**, explique no aviso vinculado ao
campo por que o prazo de exclusão é inválido. Aceite dias inteiros a partir
de 1, desde que a data de vencimento seja válida. Valide ao digitar
e grave com Enter ou ao sair do campo. Preserve a edição inválida ao
trocar de seção. Escape ou a ação de recuperar o prazo atual desfaz
a edição local sem gravar.

Se o perfil mudar durante a edição, permita usar o valor atual ou
revisar a alteração. Mostre a falha de gravação no aviso com o
prazo solicitado e acesso aos detalhes. Após recusa, permita repetir
ou cancelar. Se faltar confirmação, consulte o perfil antes de liberar
outra gravação. Separe a restauração do padrão de 15 dias da opção
de recuperar o valor atual.

### Recuperação da configuração avançada

Em **Composições → Recuperação da configuração avançada**, identifique
o arquivo que não abriu e ofereça nova leitura e detalhes junto à ação
de abertura. Mantenha as referências padrão em modo de leitura.

No aviso do editor de JSONC, diferencie erro de sintaxe, formato inadequado,
preferência inválida e atalho inválido. Leve à posição do problema quando
disponível. Preserve a edição ao navegar entre seções. Peça confirmação
antes de descartar o texto alterado. Após recusa de
gravação, permita corrigir o texto ou tentar salvar novamente. Se faltar
confirmação, mantenha o texto somente para leitura até verificar o
resultado. Omita caminhos e conteúdo dos arquivos nos diagnósticos.

### Recuperação de edições simultâneas

Em **Composições → Recuperação de edições simultâneas**, mostre o
conflito acima da seção de origem. Para cada preferência ou regra de
atalho, compare o valor anterior, a edição local e o valor do arquivo.
Oculte por padrão os valores de preferências desconhecidas e de regras
com argumentos. Permita exibi-los e ocultá-los no próprio item. Preserve
as escolhas ao trocar de seção e mostre a quantidade de itens decididos.
Só habilite a aplicação após uma decisão explícita
para cada item. Se o arquivo mudar novamente, solicite nova revisão.

Mantenha a falha de gravação no painel de resolução, com detalhes
seguros. Em caso de incerteza, verifique o resultado antes de permitir
outra escrita ou descarte. Peça confirmação antes de descartar a edição
inteira e preserve as escolhas ao cancelar.

### Recuperação da importação

Em **Composições → Recuperação da importação**, apresente a falha
de leitura em Avançado junto à prévia. Permita reler o arquivo ou
escolher outro. Indique a posição do erro de sintaxe quando disponível.
Separe itens incompatíveis de conflitos que exigem escolha. Oculte dados
desconhecidos, mantenha as substituições desmarcadas inicialmente e só
habilite a aplicação quando houver alguma mudança selecionada.

Se aplicar ou desfazer falhar, preserve a seleção e identifique a ação
pendente. Ofereça nova tentativa após recusa confirmada. Enquanto o
resultado for incerto, permita verificar sem repetir a escrita.
Direcione conflitos posteriores no perfil à resolução de edições
simultâneas. Preserve a prévia e a opção de desfazer apenas na janela
atual. Omita caminhos e conteúdo do arquivo nos detalhes.

### Recuperação da exportação

Em **Composições → Recuperação da exportação**, apresente a quantidade
de itens omitidos junto à prévia. Se não houver itens exportáveis,
mantenha a gravação indisponível. Ao falhar a leitura ou mudar a origem,
ofereça uma nova prévia. O cancelamento da escolha de destino preserva
a prévia sem gerar alerta.

Após recusa de gravação, permita escolher o destino novamente. Se faltar
confirmação, consulte o resultado sem repetir a escrita. Se o arquivo
divergir, oriente a conferência do destino. Mantenha o aviso junto à
prévia e omita dados do perfil e caminhos nos detalhes.

### Recuperação das atualizações

Em **Composições → Recuperação das atualizações**, use a linha de
estado em Configurações para distinguir a versão atual, a ausência de
pacote verificável e as falhas de consulta. Diferencie rede, certificado,
resposta inválida e limite de consultas. Se houver horário de liberação,
mostre-o no idioma da janela e aguarde o prazo antes de liberar nova
consulta.

Se falhar a leitura inicial ou a inscrição nos eventos de atualização,
ofereça nova leitura e inscrição. Suspenda as ações de uma oferta antiga.
Se faltar a resposta de uma consulta manual, verifique o estado antes
de emitir outra consulta. Disponibilize detalhes da operação sem dados
do perfil, endereços ou mensagens técnicas brutas.

### Recuperação da instalação

Em **Composições → Recuperação da instalação**, mantenha o mesmo aviso
nos detalhes da atualização pelo rodapé e em Configurações. Se faltar
confirmação de uma ação, consulte o identificador da operação sem
repeti-la. Se o estado mudar, peça revisão. Preserve a pendência ao
alternar entre os dois locais.

Diferencie falhas de download, verificação, preparação e instalação.
Separe a atualização do estado da repetição de uma ação. Explique
pendências antes de liberar a instalação e ofereça detalhes seguros.
Se o aplicativo não reabrir, identifique o pacote na caixa nativa.
Permita abrir a página da versão e, se o navegador falhar, informe
o endereço para abertura manual.

### Recuperação da revisão de comando

Em **Composições → Recuperação da revisão de comando**, mostre a falha
ao criar o terminal no aviso da conversa. No terminal,
apresente o problema de envio sem deslocar o conteúdo. Recuse texto vazio ou com
caracteres de controle indevidos antes de enviar. Se a revisão ainda
estiver disponível após a recusa, devolva o foco ao campo para corrigir
o texto. Exija nova confirmação com Enter.

Se o resultado for incerto, verifique a entrega sem reenviar o comando.
Preserve a edição ao trocar de aba. Se a revisão já tiver sido usada
por outra operação, mantenha o texto somente para leitura até dispensar
o aviso. Permita copiar a edição e evite atribuir a entrega ao pedido
local sem o recibo correspondente. Omita o comando nos detalhes.

### Recuperação do menu de blocos

Em **Composições → Recuperação do menu de blocos**, feche a lista de
sugestões quando o filtro após `/` não encontrar opções. Preserve o
texto e deixe as setas, Enter e Tab disponíveis ao editor. Escape
fecha a lista sem remover a consulta.

Se a inserção falhar, mostre o aviso no corpo do editor Markdown com
detalhes seguros e acesso ao código. Permita reabrir a lista se o
texto e o cursor ainda corresponderem à escolha original. Se o documento
ou a seleção mudou, devolva o foco ao editor para revisão. Faça o
mesmo quando faltar confirmação de uma alteração já aplicada. Evite
inserir novamente o bloco por conta própria.

### Recuperação da restauração de atalhos

Em **Composições → Recuperação da restauração de atalhos**, informe
qual comando recuperará a combinação e qual atribuição será retirada.
Inclua a condição de uso quando aplicável. Foque Cancelar inicialmente
e exija confirmação explícita para reatribuir.
Escape cancela sem gravar e devolve o foco ao controle de restauração.

Após recusa, preserve as duas atribuições e permita revisar a escolha.
Se faltar a confirmação, consulte os documentos de preferências e
atalhos sem repetir a gravação. Se uma regra mudar durante a decisão,
exija nova revisão. Preserve os atalhos independentes do outro comando.
Se o diálogo fechar com confirmação pendente, mantenha a verificação
acessível na lista ou no editor da combinação.

### Recuperação da edição de atalhos

Em **Composições → Recuperação da edição de atalhos**, identifique
no diálogo o comando em edição e o próximo comando. Antes de salvar,
permita voltar à captura com **Continuar editando** ou Escape.
**Descartar** abre o próximo comando sem gravar. Para salvar, exija
uma combinação válida e livre de conflitos. Oriente a correção ou a reatribuição no editor.

Após recusa de gravação, mantenha o diálogo e a edição original.
Permita tentar novamente ou revisar. Se faltar confirmação, bloqueie a
troca de comando e ofereça a verificação no diálogo. Se o diálogo for
fechado, cancele a troca e mantenha a pendência acessível no editor
ou acima da lista quando o editor estiver oculto. Se o perfil mudar,
solicite revisão antes de gravar. Omita as combinações e os documentos
nos detalhes.

### Redimensionamento da área de trabalho

**O gesto define o que pode mudar.** Arrastar um divisor redistribui a
largura entre os componentes visíveis. Redimensionar a janela pode mudar
quais componentes ficam visíveis. Fechar ou abrir um painel é uma escolha
explícita. A barra de ícones permanece acessível nos três casos.

Na barra de título, cada botão indica a próxima ação. Use “Mostrar barra
lateral esquerda” ou “Mostrar barra lateral direita” quando o painel estiver
oculto. Troque “Mostrar” por “Recolher” quando estiver visível, inclusive
se estiver flutuando. A dica repete o nome acessível e acrescenta o atalho
configurado entre parênteses. A história Trabalho permite alternar ambos.

#### Restaurar layout

O primeiro botão do grupo à direita da barra de título e o atalho
configurável `Ctrl+Alt+0` restauram a composição da atividade atual.
A ação fecha os painéis flutuantes, reúne os grupos em uma faixa na
ordem de leitura e mantém a aba ativa. A restauração também desfaz uma
divisão temporariamente oculta pela largura da janela. Não fecha abas,
não altera o tamanho da janela e não pede confirmação.

A navegação volta a 400 px e o explorador a 300 px. Ambos ficam
habilitados para retornar automaticamente. Em uma sessão, de 500 a
899 px aparecem o trilho e a conversa. De 900 a 1.203 px cabe também a
navegação. A partir de 1.204 px as duas laterais ficam visíveis.
A dica do botão acompanha o atalho escolhido nas configurações.

#### Orçamento horizontal

As medidas abaixo usam pixels CSS. As larguras salvas das laterais excluem
a barra de ícones. O mínimo da conversa exclui as bordas.

| Região | Medida |
| --- | --- |
| Margens externas | 4 px de cada lado |
| Barra de ícones | 48 px, sempre visível |
| Navegação esquerda | 220 a 560 px, inicialmente 400 px |
| Espaço entre navegação e área central | 4 px, inclusive com a navegação recolhida |
| Uma coluna | 438 px úteis e duas bordas de 1 px, total de 440 px |
| Duas colunas | 440 + 4 + 440 = 884 px |
| Explorador direito | 240 a 560 px, inicialmente 300 px, mais 4 px de separação quando fixo |

A janela mínima de 500 × 480 px deixa 440 px para uma coluna, 438 px
úteis para a conversa e 414 px para o compositor. Duas colunas exigem
944 px de janela com as duas laterais recolhidas. Em grupos empilhados,
[usePaneSize](../../apps/ui/src/tabs/paneSize.ts) também reserva em cada
coluna a largura medida da barra externa de rolagem. Com uma barra de
10 px, por exemplo, o limite passa a 964 px. Esses valores se aplicam à
área de sessões. Outras telas, como Preferências, têm sua própria reserva.

#### Quando o usuário move um divisor com os painéis fixos

1. Reserve o trilho, as margens e os espaços entre os painéis visíveis.
   Preserve a largura da lateral oposta e a quantidade de grupos.
2. A lateral em uso pode crescer pela folga entre a largura central atual
   e o mínimo central, até seu teto de 560 px. O divisor para no limite.
   Mover o ponteiro de volta, ainda pressionado, permite reduzir a lateral.
3. Ao estreitar uma lateral, entregue toda a folga ao centro. Se o
   explorador estava recolhido por falta de espaço, ele permanece recolhido
   ao soltar o mouse e ao estreitar mais a janela. O usuário pode reabri-lo
   pelo comando do explorador. Ampliar a janela ou mudar o número de
   colunas também reavalia o espaço disponível.
4. Para ampliar uma lateral além desse limite, o usuário pode fechar a
   outra lateral ou reunir grupos e voltar a arrastar. Ocultar um painel
   libera o espaço sem aumentar sozinho o painel que estava em uso.

Os [divisores laterais](../../apps/ui/src/SidebarResizer.tsx) aceitam setas
horizontais em passos de 16 px. Home move o divisor para a esquerda e End
para a direita. Assim, Home amplia o explorador e reduz a navegação.
Duplo clique solicita a largura inicial. Todos os caminhos respeitam o
mesmo limite, inclusive quando o valor inicial já não cabe. O foco de
teclado permanece no divisor. O máximo anunciado por `aria-valuemax`
corresponde ao máximo que o usuário consegue atingir naquele momento.

O [divisor central](../../apps/ui/src/tabs/PaneDivider.tsx) redistribui
somente a área dos grupos. Uma proporção de 60/40 pode aparecer como
50/50 no mínimo. Arrastar ou pressionar uma seta sem deslocamento visível
preserva a proporção anterior. Um movimento efetivo grava a nova escolha.
Duplo clique no centro pede explicitamente uma divisão igual.

#### Como mudar a orientação de duas abas

Três pontos no centro de cada divisor indicam onde arrastar para ajustar
o tamanho. Os pontos seguem o eixo do divisor. A área de arraste se
estende por toda a borda. Ao receber foco ou durante o arraste, o divisor
mostra uma linha de destaque, como nas laterais.

Para mudar a disposição, arraste **a aba pelo título** e solte na borda
da área de conteúdo de qualquer um dos dois painéis.

| Disposição inicial | Borda de destino | Posição da aba arrastada |
| --- | --- | --- |
| Lado a lado | Superior ou inferior | Acima ou abaixo da outra aba |
| Uma acima da outra | Esquerda ou direita | À esquerda ou à direita da outra aba |

Quando a aba é a única do grupo de origem, a prévia atravessa os dois
painéis. A operação reaproveita os grupos, mantém a aba arrastada ativa
e conserva a proporção de cada eixo. Soltar no centro do outro painel
continua reunindo as abas. Escape cancela o gesto. Se a origem ainda
tiver outras abas, continuam valendo as regras de criação de um terceiro
ou quarto painel.

#### Como ajustar uma lateral flutuante

Quando um painel não cabe na composição, o botão da barra de título ou
o atalho abre a lateral sobre a área de trabalho. O mesmo vale para a
navegação aberta pelo trilho. Arraste a borda que fica voltada para o
centro. O divisor permanece acima do fundo escurecido. O divisor da outra
lateral fica indisponível enquanto ela estiver por trás dessa camada.

- **Durante o arraste**, só a largura da lateral flutuante muda. A borda
  acompanha o ponteiro a partir da largura visível, inclusive se a largura
  salva for maior do que a janela permite. Apenas abrir e fechar o painel
  preserva a preferência anterior.
- **Ao soltar**, guarde a largura escolhida. Se ela couber junto dos
  componentes visíveis, encaixe o painel e remova o fundo escurecido.
  Cada chat mantém pelo menos 438 px úteis. A outra lateral fixa mantém
  a largura e uma divisão ativa mantém seus grupos.
- **Se ainda faltar espaço**, mantenha o painel aberto e flutuante.
  É possível continuar ajustando ou fechar com Escape. A próxima
  abertura usa a nova largura.
- **Pelo teclado ou com duplo clique**, aplique o ajuste e verifique o
  encaixe imediatamente. Setas, Home, End e restauração seguem os mesmos
  sentidos e larguras iniciais dos divisores fixos.
- **Se ambas estavam recolhidas**, o explorador ajustado pelo usuário
  pode encaixar primeiro. Ele permanece visível enquanto couber. Quando
  os dois painéis couberem juntos ou o explorador for fechado, volta a
  valer a prioridade normal da janela.

Por exemplo, em 1.600 px com a navegação de 400 px e duas sessões lado
a lado, sobram 256 px além das duas colunas mínimas. O explorador de
300 px abre flutuando. Reduza-o para 252 px e solte. Ele encaixa com
4 px de separação e deixa 438 px úteis em cada chat. Com 253 px ele
continuaria flutuando. Em uma janela de 500 px nenhuma das laterais
pode encaixar. Os limites visíveis são 404 px à esquerda e 440 px à
direita, preservando o acesso ao trilho.

#### Quando a largura da janela muda

Com duas colunas simples, laterais nas larguras iniciais e ambas
habilitadas, os pontos de transição são os seguintes.

| Janela | Navegação | Área central | Explorador |
| --- | --- | --- | --- |
| A partir de 1.648 px | Fixa | Duas colunas | Fixo |
| 1.344 a 1.647 px | Fixa | Duas colunas | Recolhido |
| 944 a 1.343 px | Recolhida | Duas colunas | Recolhido |
| 500 a 943 px | Recolhida | Faixa única de abas | Recolhido |

Ao compactar, recolha primeiro o explorador, depois a navegação e por fim
reúna as abas. Ao ampliar, restaure primeiro a divisão, depois a navegação
e por fim o explorador. Calcule os limites a partir das larguras escolhidas.
Um painel fechado manualmente fica fora dessa conta e continua fechado
ao ampliar a janela. Por exemplo, sem a navegação, duas colunas e um
explorador de 300 px cabem em 1.248 px. Um painel aberto temporariamente
sobre o conteúdo não consome largura da conversa.

A faixa única mantém em evidência a aba selecionada. Selecionar outra
aba atualiza seu grupo de origem. Ao recuperar espaço, restaure os grupos,
as abas e as proporções sem substituir as preferências pelos valores
temporários da janela compacta.

#### Como verificar o contrato

- Em [Ações → Redimensionamento](../../apps/ui/src/ui/Actions.stories.tsx),
  pressione Home no divisor direito. O explorador para em 332 px. A
  conversa fica com 438 px úteis. A seta para a direita no divisor
  esquerdo mantém a navegação em 400 px.
- No Electron, abra duas sessões lado a lado em 1.680 px. Amplie a direita
  de 300 para 332 px e tente mais 1 px. Ambos os chats continuam com
  438 px. Inverta o arraste e confirme que a lateral acompanha o ponteiro.
- Com as larguras iniciais, reduza a janela para 1.600 px e estreite a
  esquerda de 400 para 340 px. Cada chat passa de 566 para 596 px. Reabra
  o explorador manualmente e confira os 444 px de cada chat.
- Configure uma proporção desigual. Passe por 944, 943 e 500 px e volte
  à largura original. Confira a seleção, a proporção e o foco. Repita com
  uma lateral fechada manualmente e em alto contraste.

### Conversa e histórico

Nos diagramas Mermaid responsivos do chat, mantenha o SVG montado e
o texto interno na escala de origem ao redimensionar a janela ou os
painéis. Ajuste o desenho inteiro à largura disponível e reserve a altura
proporcional no histórico. Alternar entre código e diagrama continua
disponível. Ao voltar à aba, reutilize o SVG já pronto para a mesma
mensagem, posição, código e tema, sem exibir o código durante a troca.
Blocos idênticos em posições diferentes têm IDs distintos. O cache em
memória guarda até 48 desenhos. A prévia editável de arquivos Markdown
usa o fluxo do editor.

- Em [Conversa](../../apps/ui/src/ui/Layouts.stories.tsx), cada mensagem tem um balão ajustado ao texto. As enviadas ficam à direita sobre `--chat-user-bg`. As respostas e mensagens de outras sessões ficam à esquerda sobre `--raised`, com o autor dentro do balão. Código em bloco, tabelas, diagramas e fórmulas em destaque podem usar toda a largura da coluna. A rolagem horizontal fica no conteúdo largo. Ferramentas e avisos mantêm linhas próprias.
- A linha da atividade e a [conversa](../../apps/ui/src/chat/Conversation.tsx) não exibem estimativas de custo, mesmo em sessões reabertas. O uso de contexto fica no compositor e as cotas das assinaturas ficam no rodapé.
- O [rodapé de assinaturas](../../apps/ui/src/SubscriptionFooter.tsx) acompanha o ambiente dos agentes. Trocar de atividade no mesmo ambiente mantém os valores, as leituras em andamento e o prazo da [próxima consulta](#recuperação-das-assinaturas), mesmo se a pasta estiver indisponível. Use o destino atual sem detectar os agentes novamente. Cada distribuição WSL tem seu próprio ambiente. Interrompa as consultas ao desconectar e retome com uma leitura imediata ao reconectar.
- [Disclosure](../../apps/ui/src/ui/Button.tsx) em [Controles da conversa](../../apps/ui/src/ui/Actions.stories.tsx)
  reúne resumo e seta para [grupos](../../apps/ui/src/chat/rows/Folds.tsx) e pensamentos. Use turn para a divisão
  entre turnos. Um pensamento sem conteúdo expansível é um estado textual.
- [Button](../../apps/ui/src/ui/Button.tsx) com variant="option" em [Variantes](../../apps/ui/src/ui/Actions.stories.tsx)
  aceita texto e descrição. Use aria-pressed quando a pergunta permitir
  marcar respostas. Uma sugestão de título aplica a escolha imediatamente.
- Em [Trabalho](../../apps/ui/src/ui/Layouts.stories.tsx), a lista de abas referencia somente as
  abas por aria-owns. Fechar e renomear têm controles próprios na mesma
  faixa de rolagem. O botão Nova aba fica logo após a última aba e permanece
  visível fora da área rolável. Um título truncado ocupa somente a largura
  visível da aba. Verifique a ordem após arrastar e ao editar o nome.
  Use **Abrir 20 abas** para conferir a prioridade de largura da ativa.
  As demais encolhem antes de a faixa rolar. A roda percorre a faixa sem
  trocar a seleção. Cada painel lista as abas ocultas ou cortadas, agrupadas
  por lado. O título abre a aba e o X fecha sem ativá-la, com a mesma
  confirmação de alterações pendentes da faixa. Na lista, ↑ e ↓ percorrem
  as linhas, ← e → alternam entre título e X e Escape volta ao acionador.
  Quando todas as abas cabem, o acionador desaparece.
- Na [árvore de arquivos](../../apps/ui/src/explorer/FileTree.tsx), cada guia
  fica no centro do recuo do ancestral, alinhada à seta da pasta pai.
  A coluna da seta da própria linha fica livre mesmo com escala fracionária.
- As [abas do explorador](../../apps/ui/src/explorer/ExplorerTabs.tsx) compartilham
  o contorno das centrais. A aba ativa se une ao fundo do explorador.
  As três abas são fixas. O botão na barra de título recolhe a lateral inteira e
  reabri-la devolve o foco à aba ativa. Verifique as setas, Home e End.
  Na história [Explorador](../../apps/ui/src/ui/Actions.stories.tsx), reduza a
  largura até o mínimo de 240 px. A aba ativa mantém o ícone e o nome
  completo. Só as abas inativas podem ocultar o nome.
  Distribua a largura livre entre as três abas e alinhe os ícones de 17 px
  entre si. Preserve os títulos, nomes acessíveis,
  contagem e estado de verificações.
  O conteúdo começa logo abaixo das abas. O menu de contexto de Arquivos
  oferece busca e recolhimento das pastas. Confira clique direito e Shift+F10.
- As cores dos provedores vêm de --provider-claude, --provider-opencode
  e --provider-copilot em [tokens.css](../../apps/ui/src/styles/tokens.css). O nome do
  agente acompanha a marca.

## Avisos de sessão

Uma sessão fora de vista avisa quando o turno termina com a fila vazia,
falha ou o agente pede uma resposta ou aprovação. Interromper o turno ou
continuar a fila não gera aviso. Na abertura, o histórico de cada ambiente
fica em silêncio. Os avisos duram até a leitura na janela atual.

A linha inteira da sessão e o cabeçalho da atividade piscam continuamente.
Com movimento reduzido, o contorno e o fundo ficam estáticos. Abrir a
atividade interrompe o destaque do cabeçalho e preserva a última aba.
A sessão que gerou o aviso continua piscando até ficar visível. Em uma
divisão, considere todas as conversas exibidas. Na faixa compacta, considere
apenas a aba selecionada. Ler uma pergunta ou aprovação preserva o pedido
até que seja resolvido. Se o pedido mais recente expirar, mantenha o destaque
de outro pedido ainda pendente e não lido, sem repetir o aviso do sistema.

Em **Configurações → Sessões → Notificações do sistema**, a preferência
do perfil determina quando enviar um aviso ao sistema.

- **Desativadas** mantém apenas os destaques nas listas.
- **Mirai fora de foco** é o padrão. Avisa com a janela em segundo plano
  ou minimizada.
- **Atividade fora de foco** também avisa quando a atividade da sessão
  está fora de vista, inclusive ao trabalhar em outra atividade.
- **Sessão fora de foco** também avisa ao ver outra sessão da mesma
  atividade. As conversas visíveis lado a lado ficam em silêncio com
  o Mirai em foco.

O aviso mostra os nomes da atividade e da sessão. Um lote resume apenas
as sessões que atendem à preferência. Clicar restaura a janela e abre a
primeira sessão do aviso. O cabeçalho da atividade para de piscar e as
demais sessões não lidas mantêm o destaque. Trocar a preferência preserva os
destaques nas listas e não repete eventos antigos. O sistema controla o som.

Confira o [roteiro de avisos](ui-review.md#avisos-de-sessão).

## Busca no conteúdo

Importe [useContentFind](../../apps/ui/src/ContentFind.tsx) do módulo
compartilhado. No painel ativo de [Markdown](../../apps/ui/src/files/MarkdownEditor.tsx)
e na [conversa](../../apps/ui/src/chat/TimelineView.tsx), confira Ctrl/Cmd+F,
Enter, Shift+Enter e Escape. Preserve o foco dos diálogos abertos.
Use Composições → Buscas independentes para conferir o isolamento entre painéis e exercite os dois fluxos no Electron.

Em conversas virtualizadas, abrir a barra mantém a virtualização. Uma consulta
monta as linhas necessárias progressivamente e indica espera até os resultados
estarem disponíveis. Limpar a consulta ou fechar a barra restaura a virtualização.

## Limites dos controles locais

Aplique o componente público a ações independentes. Reavalie as exceções
ao alterar o comportamento que as justifica.

| Região | Motivo do controle local |
|---|---|
| Navegação e projetos | Fundo clicável da gaveta, linhas reordenáveis, contadores, seleção de página e árvore de sessões |
| Chat | Envio, interrupção, medidor de contexto, menções, fila editável, navegação de subagentes e caminhos de ferramentas com ação independente |
| Modelos e Codex | Linha de modelo com favorito separado e listas com navegação e detalhe sincronizado |
| Explorador e Git | Abas com foco móvel, expansão de grupos, resultados com caminhos e linhas de arquivo com estado Git |
| Arquivos e atalhos | Ampliação da imagem, símbolos de formatação, opções de comandos no editor, teclas compostas, remoção de filtros e reordenação |
| Atualizações | Aviso com conteúdo de estado e destino diferente na página e no rodapé |

## Tokens e layout

A escala em [tokens.css](../../apps/ui/src/styles/tokens.css) dá as medidas. Os papéis
semânticos dão a finalidade. As regras de [base.css](../../apps/ui/src/styles/base.css)
aplicam a densidade e controlam a geometria interna dos componentes.

- Para novos estilos de tela, use papéis públicos adequados à região. Os
  usos diretos existentes de `--space-*` exigem revisão antes de servir
  como exemplo. Se faltar um papel, identifique a finalidade, quem a define,
  os consumidores e o valor em cada tema aplicável.
- Selecione `data-density` no grupo conforme a [tabela de tamanhos](#tamanho-e-composição).
  Evite redefinir `--control-height`, `--control-icon` ou estilos internos
  por classe da tela. Preserve a caixa do controle e ajuste o contêiner.
  Verifique a caixa e o peso óptico do desenho antes de deslocar um ícone.
- Compare a distância entre ações, o espaço interno de cada botão e o recuo
  do menu. Se precisarem variar separadamente, dê a cada finalidade seu
  próprio papel mesmo quando a medida inicial coincidir. Altere um valor
  temporariamente e confirme quais caixas realmente mudam.
- Para alinhamentos recorrentes, procure Toolbar, DialogFooter ou SettingsRow.
  Extraia uma nova composição quando consumidores reais compartilharem
  as mesmas regras de distribuição, quebra e foco. Trate as diferenças
  exclusivas da funcionalidade junto dela.
- Aplique paletas por [Aparência](../../apps/ui/src/settings/appearance.ts) e pelos papéis
  de cor compartilhados. Preserve cores individuais, seleção e persistência.
  Ao mudar opções salvas, confira perfil novo e anterior após reabrir.
- Em [Trabalho](../../apps/ui/src/ui/Layouts.stories.tsx), a faixa de abas, os
  cabeçalhos da navegação e do explorador e a barra da janela estreita
  compartilham `--panel-header`. A aba ativa acompanha `--canvas`. A lista
  de sessões usa `--side` e o explorador usa `--explorer-bg`, inclusive no
  cabeçalho fixo de cada repositório. O compositor usa `--composer-bg`.
- Em [Atividades](../../apps/ui/src/ui/Layouts.stories.tsx), a atividade aberta
  usa `--navigation` no cabeçalho e `--on-navigation` no texto e nos ícones.
  O grupo de sessões usa `--activity-surface`. A sessão atual usa `--side`
  no fundo e `--navigation` no título e no ícone. Recolher mantém o destaque.
  Em **Gerenciar atividade** e **Nova atividade**, o grupo mantém posição,
  destaque e estado de expansão. O título conserva o peso e as ações ficam
  visíveis. A engrenagem ou o botão **+** indica a página atual. Clicar no
  título volta à atividade com as sessões expandidas.
  Passar o ponteiro sobre a atividade, sessão ou terminal selecionado mantém
  o fundo e a cor do texto. Os botões de ação têm destaque próprio.
- Em **Aparência e idioma**, `mirai.activities.openPosition` mantém a
  atividade na lista por padrão (`list`). No topo (`top`), a atividade
  aberta aparece antes de **Outras atividades** e rola com a lista.
  Ao trocar de atividade, a anterior volta à posição manual. Arrastar
  ou usar Alt+↑/↓ nas demais preserva a posição reservada à atividade aberta.
- Ao trocar de atividade pela lista, mantenha o título selecionado visível
  abaixo do cabeçalho fixo. Preserve a imagem anterior até as abas de destino
  aparecerem, por até 100 ms. A imagem desaparece em 140 ms, sem deslocar
  as linhas individualmente. Com movimento reduzido, a troca é imediata.
- Use `--accent` em ações e foco, `--on-accent` sobre o botão preenchido e
  `--accent-ink` para texto em destaque, como menções. A mensagem enviada
  usa `--chat-user-bg`.
- Use `--navigation` para identificar a seção, a aba ou a opção atual.
  A cor escolhida em **Navegação e seleção** (`mirai.colors.navigation`)
  define também a borda suave (`--navigation-line`), o fundo do item
  selecionado (`--selected`) e a seleção de texto (`--selection`) na
  conversa, no editor e no terminal. Em uma lista, o foco pode estar em
  outra opção e continua usando **Ações e foco** (`mirai.colors.accent`).
- Em [Fundamentos](../../apps/ui/src/ui/Foundations.stories.tsx), compare as cores
  de Git, `--faint`, `--accent-ink` e `--navigation` sobre `--side`,
  `--explorer-bg`, `--hover` e `--selected`.
  Nas seis paletas de fábrica, mantenha contraste mínimo de 4,5:1 nessas
  combinações. Cada estado do Git tem sua cor e uma letra que o identifica.

## Evolução da API

Ao alterar a [API](../../apps/ui/src/ui/index.ts), mantenha o vínculo entre exportação, contrato,
história e consumidor. Registre finalidade, alternativas, limites, combinações
válidas, propriedades, eventos, teclado, nome, foco e estados. Demonstre os
casos relevantes em pouco espaço, com textos extremos e nas densidades e
paletas afetadas. Confirme que o tipo protege combinações inválidas e que
os atributos repassados preservam a interação e o encapsulamento.

## Integração da base

Em Alterações, mantenha a origem da atividade identificada ao lado da ação de atualização. A prévia usa Dialog com ações que permanecem acessíveis ao rolar listas longas. A aba de diff do projeto recebe a resolução em andamento. Identifique cada lado conforme a etapa, permita comparar trechos e editar o resultado. Use ConfirmDialog para concluir ou abortar e devolva o foco ao cancelar.
