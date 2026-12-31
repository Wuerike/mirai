# Atividades e sessões

Este contrato cobre pasta, criação, ordenação, gerenciamento, avisos de sessão e arquivamento.

[Implementação](../../../../apps/ui/src/workspaces/ActivityManagement.tsx) · [Histórias](../../../../apps/ui/src/workspaces/Activities.stories.tsx) · [Revisão](../review/scenarios/activities.md) · [Padrão de recuperação](../patterns/recovery.md)

## Seleção e ordem da lista

- Em [Atividades](../../../../apps/ui/src/workspaces/Activities.stories.tsx), a atividade aberta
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

## Avisos de sessão

[Composições → Notificações do sistema](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/activities.md#avisos-de-sessão)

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

## Acesso à pasta da atividade

[Composições → Pasta da atividade](../../../../apps/ui/src/workspaces/Activities.stories.tsx) · [Como verificar](../review/scenarios/activities.md#pasta-da-atividade)

[A tela de recuperação](../../../../apps/ui/src/workspaces/ActivityFolderState.tsx)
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

## Recuperação da atividade

[Composições → Recuperação da atividade](../../../../apps/ui/src/workspaces/Activities.stories.tsx) · [Como verificar](../review/scenarios/activities.md#recuperação-da-atividade)

Mantenha no formulário de **Nova atividade** o título, os projetos e as branches
escolhidas quando uma consulta falhar. Identifique a prévia que falhou no aviso.
Descarte a resposta de uma prévia anterior quando o título mudar.

Se a criação ficar sem confirmação, consulte a operação no ambiente de
origem antes de permitir outra tentativa. Uma atividade com o mesmo título
pode pertencer a outra operação. Abra a atividade confirmada sem repetir
a criação. Se já houver uma reserva pendente, ofereça retomar a criação
com os dados originais. Se a consulta também falhar, mantenha o aviso
e a ação de verificação disponíveis.

## Recuperação da escrita

[Composições → Recuperação da escrita](../../../../apps/ui/src/workspaces/Activities.stories.tsx) · [Como verificar](../review/scenarios/activities.md#recuperação-da-escrita)

Identifique a pasta afetada no título do aviso. Em **Nova atividade**, verifique
a raiz das atividades. Em **Gerenciar atividade**, apresente o resultado da
pasta da atividade e o de cada árvore de trabalho com a identificação
correspondente.

Indique em qual etapa falhou a verificação do arquivo temporário. Ofereça
uma nova verificação apenas para a pasta afetada e preserve o restante do
formulário. Oriente sobre a configuração da raiz somente quando a falha
ocorrer nela. A verificação preliminar não bloqueia a criação da
atividade, que confere o acesso durante a própria operação. Se a limpeza
falhar, verifique a identidade e o conteúdo do arquivo pendente antes de
tentar removê-lo novamente.

## Recuperação da lateral

[Composições → Recuperação da lateral](../../../../apps/ui/src/workspaces/Activities.stories.tsx) · [Como verificar](../review/scenarios/activities.md#recuperação-da-lateral)

Preserve o título digitado no campo de edição. Se a confirmação da renomeação
falhar, consulte o título da mesma atividade. Quando outra janela tiver alterado
o título, mostre o valor atual para comparação. Aguarde revisão e envio
explícito antes de substituir o valor salvo.

Identifique a atividade de origem no painel de avisos ao falhar a criação de
sessão ou terminal. Preserve a altura da linha na lateral. Se a gravação da
ordem falhar, mantenha a ordem escolhida na janela e permita salvá-la novamente.
Se a leitura falhar, preserve o conteúdo armazenado até conseguir consultá-lo.

## Recuperação do gerenciamento

[Composições → Recuperação do gerenciamento](../../../../apps/ui/src/workspaces/Activities.stories.tsx) · [Como verificar](../review/scenarios/activities.md#recuperação-do-gerenciamento)

Mostre a falha de leitura no painel de avisos da atividade. Preserve a última
lista conhecida e bloqueie alterações até atualizar os vínculos. Mantenha a
seleção ao recusar uma inclusão. Se faltar uma branch, identifique o projeto no
painel de avisos.

Mostre a falha de ordenação depois da lista. Ao perder a confirmação
de uma inclusão ou mudança de ordem, consulte os projetos da mesma
atividade. Se a consulta falhar, permita apenas verificar o resultado.
Quando outra janela alterar a lista, apresente a ordem atual para
revisão e aguarde nova ação explícita. Use o aviso de conexão do
ambiente quando o serviço estiver indisponível.

Mantenha a decisão de usar o commit local e a retomada de uma cópia
interrompida junto à pasta em preparação. Se a ação ficar sem
confirmação, atualize o estado da pasta antes de decidir novamente.

## Recuperação das sessões

[Composições → Recuperação das sessões](../../../../apps/ui/src/workspaces/Activities.stories.tsx) · [Como verificar](../review/scenarios/activities.md#recuperação-das-sessões)

Preserve o texto digitado e identifique a sessão afetada no aviso. Preserve o
acesso às demais sessões. Em caso de falha, consulte o título salvo para a mesma
sessão. Se ele coincidir com o pedido, encerre a edição. Se houver divergência,
mostre o título atual para comparação. Aguarde revisão e novo envio explícito.
Enquanto a consulta estiver indisponível, permita verificar o resultado e fechar
a edição com Escape.

O mesmo campo atende terminais. Ao conferir uma renomeação, localize
o terminal pelo identificador na lista da atividade e confirme o nome
atual antes de permitir outro envio.

Mantenha as falhas de decisão sobre uma sugestão junto à proposta na
conversa. Confira o recibo da decisão e a identidade da proposta antes
de permitir outra tentativa. Uma proposta já encerrada deve continuar
encerrada.

## Recuperação do encerramento

[Composições → Recuperação do encerramento](../../../../apps/ui/src/workspaces/Activities.stories.tsx) · [Como verificar](../review/scenarios/activities.md#recuperação-do-encerramento)

Identifique a sessão e explique o que impede o encerramento. Consulte as
pendências atuais e ofereça um caminho para resolvê-las na conversa. Se o
resultado for incerto, permita verificar a mesma sessão antes de encerrar ou
retomar.

Mantenha a verificação acessível no diálogo de sessões encerradas
quando a sessão sair da lista de abertas. Se a confirmação da retomada
falhar, preserve o diálogo até conferir o resultado ou até a pessoa
fechá-lo. Uma alteração concorrente exige revisão. Exiba os detalhes
da operação sem o conteúdo da conversa.

## Recuperação do arquivo

[Composições → Recuperação do arquivo](../../../../apps/ui/src/lifecycle/ArchivePanel.stories.tsx) · [Como verificar](../review/scenarios/activities.md#recuperação-do-arquivo)

Indique um prazo inválido ao lado do campo de dias. Se a prévia falhar, permita
repetir apenas a inspeção. Na confirmação, identifique cada projeto cuja pasta
não pôde ser verificada. Permita atualizar a lista, cancelar ou confirmar a
decisão. Se as pendências mudarem, exija nova revisão antes de arquivar.

Se faltar a confirmação do arquivamento ou da restauração, consulte o
recibo e o estado atual da atividade. Uma restauração só se aplica ao
arquivamento revisto pela pessoa. Se o estado estiver indisponível,
permita repetir a leitura e mantenha a restauração e a exclusão
indisponíveis.

## Recuperação da memória

[Composições → Recuperação da memória](../../../../apps/ui/src/lifecycle/ArchivePanel.stories.tsx) · [Como verificar](../review/scenarios/activities.md#recuperação-da-memória)

Indique na seção de memória se a atividade já foi arquivada. Quando a geração
falhar, explique como prosseguir em caso de interrupção, falta de autenticação
ou resumo vazio. Peça nova autorização antes de gerar outra vez. Ofereça a opção
de continuar sem memória.

Se faltar a confirmação de uma decisão, compare o identificador da
memória com o do pedido original. Enquanto o resultado estiver incerto, permita
apenas verificar. Preserve o texto editado ao recusar uma aprovação.
Se outra decisão já tiver sido salva, mostre o estado atual e mantenha
o texto local disponível para cópia. Exclua do diagnóstico o conteúdo
das conversas, o rascunho e a resposta bruta do agente.

## Recuperação da limpeza

[Composições → Recuperação da limpeza](../../../../apps/ui/src/lifecycle/ArchivePanel.stories.tsx) · [Como verificar](../review/scenarios/activities.md#recuperação-da-limpeza)

Mantenha o aviso de remoção junto ao projeto da atividade aberta ou à prévia de
limpeza da atividade arquivada. Mostre o resultado por pasta e explique por que
uma pasta foi preservada. Se a pasta mudar depois da prévia, peça nova inspeção
e confirmação explícita. Se faltar a resposta, verifique o pedido original antes
de oferecer outra remoção.

Identifique o ambiente e o prazo nos avisos da limpeza automática.
Preserve o valor digitado após uma recusa e permita compará-lo com
o prazo salvo. Se a resposta se perder, consulte o valor em vigor.
Se o agendador falhar, indique a verificação pendente e permita
consultar seu estado sem disparar uma limpeza. Mantenha acessíveis
a edição do prazo e a prévia manual. Exclua do diagnóstico caminhos,
títulos e mensagens brutas do Git.

## Recuperação da exclusão

[Composições → Recuperação da exclusão](../../../../apps/ui/src/lifecycle/ArchivePanel.stories.tsx) · [Como verificar](../review/scenarios/activities.md#recuperação-da-exclusão)

Identifique a atividade e a pasta no diálogo de confirmação. Explique que a
exclusão imediata é irreversível e inclui arquivos locais que a limpeza de
pastas poderia preservar. Cancelar deve fechar o diálogo sem enviar a operação.

Identifique a atividade no aviso de exclusão. Se a atividade sair da lista
antes da confirmação, mantenha a verificação disponível no painel
central. Consulte a atividade e o arquivamento originais. Se a exclusão
estiver em andamento ou sem confirmação, ofereça apenas a verificação
do estado e bloqueie a limpeza. Se a exclusão automática falhar
antes de começar, preserve a opção de restaurar. Após uma recusa ou
mudança de arquivamento, peça revisão e nova confirmação explícita.
