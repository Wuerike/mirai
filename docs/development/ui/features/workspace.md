# Janela, painéis e abas

Este contrato cobre barra de título, posição das laterais, abertura, edição e persistência de abas.

[Implementação](../../../../apps/ui/src/App.tsx) · [Histórias](../../../../apps/ui/src/tabs/WorkspaceTabs.stories.tsx) · [Revisão](../review/scenarios/workspace.md) · [Padrão de recuperação](../patterns/recovery.md)

## Barra de título e faixa de abas

- Na [barra de título](../../../../apps/ui/src/WindowTitleBar.tsx), a marca usa
  [MiraiMark](../../../../apps/ui/src/ui/MiraiMark.tsx) em 22 px, centralizada na altura da barra e alinhada à coluna
  de ícones. A compensação óptica de 1 px para baixo e para a esquerda vale só na barra.
  Não recebe foco, dica ou realce ao passar o ponteiro.
  O título central é sempre **Mirai**. O fundo acompanha
  `--rail`. Arraste pelo título ou pelos espaços livres. Os dois últimos botões
  antes dos controles da janela alternam a navegação e o explorador.
  O do explorador fica desabilitado quando a tela não tem explorador. O desenho
  e `aria-expanded` indicam qual painel está aberto. Em [Trabalho](../../../../apps/ui/src/tabs/WorkspaceTabs.stories.tsx),
  teste Tab, Enter e Espaço. No Electron, confira o espaço dos controles
  nativos com zoom, a volta do foco com Escape em janelas estreitas e
  a preservação da aba do explorador ao reabrir.

- Em [Trabalho](../../../../apps/ui/src/tabs/WorkspaceTabs.stories.tsx), a lista de abas referencia somente as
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

## Redimensionamento da área de trabalho

**O gesto define o que pode mudar.** Arrastar um divisor redistribui a
largura entre os componentes visíveis. Redimensionar a janela pode mudar
quais componentes ficam visíveis. Fechar ou abrir um painel é uma escolha
explícita. A barra de ícones permanece acessível nos três casos.

Na barra de título, cada botão indica a próxima ação. Use “Mostrar barra
lateral esquerda” ou “Mostrar barra lateral direita” quando o painel estiver
oculto. Troque “Mostrar” por “Recolher” quando estiver visível, inclusive
se estiver flutuando. A dica repete o nome acessível e acrescenta o atalho
configurado entre parênteses. A história Trabalho permite alternar ambos.

### Restaurar layout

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

### Orçamento horizontal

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
[usePaneSize](../../../../apps/ui/src/tabs/paneSize.ts) também reserva em cada
coluna a largura medida da barra externa de rolagem. Com uma barra de
10 px, por exemplo, o limite passa a 964 px. Esses valores se aplicam à
área de sessões. Outras telas, como Preferências, têm sua própria reserva.

### Quando o usuário move um divisor com os painéis fixos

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

Os [divisores laterais](../../../../apps/ui/src/SidebarResizer.tsx) aceitam setas
horizontais em passos de 16 px. Home move o divisor para a esquerda e End
para a direita. Assim, Home amplia o explorador e reduz a navegação.
Duplo clique solicita a largura inicial. Todos os caminhos respeitam o
mesmo limite, inclusive quando o valor inicial já não cabe. O foco de
teclado permanece no divisor. O máximo anunciado por `aria-valuemax`
corresponde ao máximo que o usuário consegue atingir naquele momento.

O [divisor central](../../../../apps/ui/src/tabs/PaneDivider.tsx) redistribui
somente a área dos grupos. Uma proporção de 60/40 pode aparecer como
50/50 no mínimo. Arrastar ou pressionar uma seta sem deslocamento visível
preserva a proporção anterior. Um movimento efetivo grava a nova escolha.
Duplo clique no centro pede explicitamente uma divisão igual.

### Como mudar a orientação de duas abas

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

### Como ajustar uma lateral flutuante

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

### Quando a largura da janela muda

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

Confira os [limites de redimensionamento](../review/scenarios/workspace.md#redimensionamento).

## Recuperação das abas

[Composições → Recuperação de abas](../../../../apps/ui/src/tabs/WorkspaceTabs.stories.tsx) · [Como verificar](../review/scenarios/workspace.md#recuperação-de-abas)

A [causa e a operação](../../../../apps/ui/src/tabs/tabRecovery.ts) definem onde
a pessoa pode agir. Mostre caminhos e pastas em Arquivos, comparações e
consultas Git em Alterações, sessões, subagentes e atividades na navegação.
Use o rodapé da lateral visível. Se o destino estiver fechado ou em outra
seção, ofereça na faixa um botão para abri-lo. Mantenha apenas uma cópia
do aviso. Seleção, organização, conflitos, gravação e resultados incertos
ficam na faixa. Uma validação do conjunto não identifica o arquivo culpado.

A [faixa](../../../../apps/ui/src/tabs/WorkspaceTabs.tsx) reserva o espaço do
indicador no fim de cada painel. O [aviso](../../../../apps/ui/src/tabs/TabRecoveryNotice.tsx)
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
na prévia para cópia manual se a área de transferência estiver bloqueada.

[Composições → Edição de abas](../../../../apps/ui/src/tabs/WorkspaceTabs.stories.tsx) · [Como verificar](../review/scenarios/workspace.md#edição-de-abas)

Use F2, apague o nome e pressione Enter.
[O aviso](../../../../apps/ui/src/tabs/TabNameEditor.tsx) fica ancorado no
campo, conserva o texto e descreve o problema ao leitor de tela. Escape cancela
e devolve o foco à aba. Se faltar confirmação, consulte o nome da sessão ou do
terminal antes de permitir outra gravação.

Na [confirmação](../../../../apps/ui/src/files/UnsavedDialog.tsx), confira o rascunho
antes de salvar ou descartar. Se a leitura falhar, mantenha a aba e ofereça
uma nova consulta. Se a revisão mudar, volte ao editor. Em conflito com o
disco, permita comparar e salvar uma cópia sem sobrescrever o original.
Mostre o aviso e as ações na janela que iniciou a operação. Na primeira
gravação, confira a troca da aba e o conteúdo do destino após perder a resposta.

[Composições → Recuperação de painéis](../../../../apps/ui/src/tabs/WorkspaceTabs.stories.tsx) · [Como verificar](../review/scenarios/workspace.md#recuperação-de-painéis)

Confira o estado salvo após mover uma aba, dividir, redimensionar ou reunir
painéis. Só habilite uma nova tentativa quando o estado anterior ainda
corresponder à organização atual. Uma troca de seleção não resolve a falha de
movimento. Se a lista de rascunhos falhar e houver documentos, indique que os
marcadores podem estar incompletos e permita repetir apenas essa consulta.
Confira cada documento antes de fechá-lo enquanto a lista estiver indisponível.

[Composições → Recuperação Nova Aba](../../../../apps/ui/src/tabs/WorkspaceTabs.stories.tsx) · [Como verificar](../review/scenarios/workspace.md#recuperação-nova-aba)

Feche o menu ao escolher a ação. Mostre a recusa no painel de avisos. Se a
resposta se perder, verifique se a sessão ou o terminal já existe antes de criar
outro. Se o recurso existir e a aba não abrir, a recuperação na faixa reutiliza
o mesmo identificador. O arquivo sem título também conserva a identidade ao
tentar abrir de novo.

## Recuperação da janela

[Composições → Recuperação da janela](../../../../apps/ui/src/ui/Window.stories.tsx) · [Como verificar](../review/scenarios/workspace.md#recuperação-da-janela)

Use o indicador recolhível junto à marca na barra de título para falhas de
navegação, menu nativo e persistência das larguras. Preserve a posição dos
controles e o foco. Os avisos de abas ficam vinculados à atividade de origem.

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

## Recuperação do fechamento da janela

[Como verificar o fechamento nativo](../review/scenarios/workspace.md#fechamento-nativo)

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
