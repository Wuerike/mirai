# Design System do Mirai

Para implementar uma mudança, siga o [guia de desenvolvimento](ui-development.md).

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
- O [rodapé de assinaturas](../../apps/ui/src/SubscriptionFooter.tsx) acompanha o ambiente dos agentes. Trocar de atividade no mesmo ambiente mantém os valores e as leituras em andamento, sem detectar agentes novamente. Cada distribuição WSL tem seu próprio ambiente. Atualizar pelo painel ou detectar agentes novamente consulta os dados atuais.
- [Disclosure](../../apps/ui/src/ui/Button.tsx) em [Controles da conversa](../../apps/ui/src/ui/Actions.stories.tsx)
  reúne resumo e seta para [grupos](../../apps/ui/src/chat/rows/Folds.tsx) e pensamentos. Use turn para a divisão
  entre turnos. Um pensamento sem conteúdo expansível é um estado textual.
- [Button](../../apps/ui/src/ui/Button.tsx) com variant="option" em [Variantes](../../apps/ui/src/ui/Actions.stories.tsx)
  aceita texto e descrição. Use aria-pressed quando a pergunta permitir
  marcar respostas. Uma sugestão de título aplica a escolha imediatamente.
- Em [Trabalho](../../apps/ui/src/ui/Layouts.stories.tsx), a lista de abas referencia somente as
  abas por aria-owns. Fechar e renomear têm controles próprios na mesma
  faixa de rolagem. O botão Nova aba fica logo após a última aba e permanece
  visível fora da área rolável. Verifique a ordem após arrastar e ao editar o nome.
  Use **Abrir 20 abas** para conferir a prioridade de largura da ativa.
  As demais encolhem antes de a faixa rolar. A roda percorre a faixa sem
  trocar a seleção. Cada painel lista as abas ocultas ou cortadas, agrupadas
  por lado. O título abre a aba e o X fecha sem ativá-la, com a mesma
  confirmação de alterações pendentes da faixa. Na lista, ↑ e ↓ percorrem
  as linhas, ← e → alternam entre título e X e Escape volta ao acionador.
  Quando todas as abas cabem, o acionador desaparece.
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

## Busca no conteúdo

Importe [useContentFind](../../apps/ui/src/ui/ContentFind.tsx) pela API
pública. No painel ativo de [Markdown](../../apps/ui/src/files/MarkdownEditor.tsx)
e na [conversa](../../apps/ui/src/chat/TimelineView.tsx), confira Ctrl/Cmd+F,
Enter, Shift+Enter e Escape. Preserve o foco dos diálogos abertos.
Como o hook ainda não tem história própria, exercite os dois fluxos no Electron.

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
