# Explorador

Este contrato cobre árvore, busca e operações com arquivos na lateral.

[Implementação](../../../../apps/ui/src/explorer/FileTree.tsx) · [Histórias](../../../../apps/ui/src/explorer/FileTree.stories.tsx) · [Revisão](../review/scenarios/explorer.md) · [Padrão de recuperação](../patterns/recovery.md)

## Árvore e abas

- Na [árvore de arquivos](../../../../apps/ui/src/explorer/FileTree.tsx), cada guia
  fica no centro do recuo do ancestral, alinhada à seta da pasta pai.
  A coluna da seta da própria linha fica livre mesmo com escala fracionária.
- As [abas do explorador](../../../../apps/ui/src/explorer/ExplorerTabs.tsx) compartilham
  o contorno das centrais. A aba ativa se une ao fundo do explorador.
  As três abas são fixas. O botão na barra de título recolhe a lateral inteira e
  reabri-la devolve o foco à aba ativa. Verifique as setas, Home e End.
  Na história [Explorador](../../../../apps/ui/src/explorer/ExplorerTabs.stories.tsx), reduza a
  largura até o mínimo de 240 px. A aba ativa mantém o ícone e o nome
  completo. Só as abas inativas podem ocultar o nome.
  Distribua a largura livre entre as três abas e alinhe os ícones de 17 px
  entre si. Preserve os títulos, nomes acessíveis,
  contagem e estado de verificações.
  O conteúdo começa logo abaixo das abas. O menu de contexto de Arquivos
  oferece busca e recolhimento das pastas. Confira clique direito e Shift+F10.

## Recuperação das raízes

[Composições → Recuperação das raízes](../../../../apps/ui/src/explorer/FileTree.stories.tsx) · [Como verificar](../review/scenarios/explorer.md#recuperação-das-raízes)

Apresente a falha de leitura da lista no topo do painel direito. Mantenha os
rascunhos acessíveis e identifique como desatualizada a última lista conhecida.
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

## Recuperação da árvore

[Composições → Recuperação da árvore](../../../../apps/ui/src/explorer/FileTree.stories.tsx) · [Como verificar](../review/scenarios/explorer.md#recuperação-da-árvore)

Mostre a falha de leitura no painel de avisos do explorador e identifique a raiz
e a subpasta afetadas. Só indique uma pasta vazia após uma leitura bem-sucedida.
Se uma atualização falhar, mantenha a lista anterior identificada como
desatualizada. Permita repetir a consulta sem perder as demais pastas abertas.

Se as atualizações automáticas pararem, avise na raiz afetada e
permita retomar a observação. Mantenha a consulta dos marcadores de
rascunho nas abas de documentos, separada da leitura das pastas.

Ao abrir um arquivo removido, consulte o estado do Git antes de exibir
a comparação. Se a leitura de um rascunho falhar antes do envio à
lixeira, interrompa a confirmação e permita conferir de novo ou cancelar.

## Recuperação de nomes

[Composições → Recuperação de nomes](../../../../apps/ui/src/explorer/FileTree.stories.tsx) · [Como verificar](../review/scenarios/explorer.md#recuperação-de-nomes)

Indique o problema sob o campo de nome do arquivo ou da pasta. Explique se o
nome é inválido, reservado ou já está em uso. Mantenha o texto editável após uma
recusa. Enter envia o nome corrigido e Escape cancela a edição.

Se houver um rascunho pendente, peça que a pessoa salve ou resolva
a edição antes de renomear. Se a alteração ficar sem confirmação,
preserve o nome em um campo somente para leitura e ofereça a
verificação do pedido original.
Se a origem ou o destino mudar, ou se a consulta não encontrar o
pedido nem o recibo, permita revisar a pasta sem repetir a alteração.
Atualize as abas e o histórico de operações uma única vez depois
de confirmar o resultado.

## Recuperação de transferências

[Composições → Recuperação de transferências](../../../../apps/ui/src/explorer/FileTree.stories.tsx) · [Como verificar](../review/scenarios/explorer.md#recuperação-de-transferências)

Mostre a falha no painel de avisos do explorador e identifique a raiz afetada.
Se a leitura da área de transferência falhar, impeça a colagem de uma seleção
anterior. Permita conferir a origem e o destino antes de repetir uma operação
recusada.

Se faltar a resposta, consulte o pedido original. Em uma transferência
parcial, atualize apenas os itens confirmados e oriente a selecionar
os restantes após revisar as pastas. Ao desfazer ou refazer, preserve
o trabalho que mudou desde a operação original. Mantenha as falhas de
criação e renomeação direta junto ao campo de nome.

## Recuperação da lixeira

[Composições → Recuperação da lixeira](../../../../apps/ui/src/explorer/FileTree.stories.tsx) · [Como verificar](../review/scenarios/explorer.md#recuperação-da-lixeira)

Mantenha os avisos de envio no diálogo de confirmação. Confira as versões dos
itens e os rascunhos abertos antes de prosseguir. Após uma recusa, ofereça nova
conferência e peça outra confirmação. Em caso de envio parcial, feche apenas as
abas dos itens confirmados e revise somente os restantes.

Se a resposta se perder, permita consultar o pedido original sem
reenviar os itens. Escape recolhe o aviso pendente para a raiz da
árvore, onde a verificação continua acessível. Se o item tiver mudado
desde a criação ou cópia, interrompa a ação de desfazer e explique o
motivo no painel de avisos do explorador.

## Recuperação da busca

[Composições → Recuperação da busca](../../../../apps/ui/src/explorer/FileTree.stories.tsx) · [Como verificar](../review/scenarios/explorer.md#recuperação-da-busca)

Mantenha a consulta digitada e os resultados das demais raízes ao recusar a
leitura de uma pasta. Exiba o aviso na raiz afetada e permita repetir a consulta
nela. Se apenas parte das subpastas puder ser lida, preserve os arquivos
encontrados e indique quantas subpastas ficaram inacessíveis. Durante a busca,
expanda as raízes temporariamente. Escape restaura a expansão anterior e
descarta respostas atrasadas.

Só afirme que uma raiz não tem correspondências quando a consulta
terminar sem falhas e sem corte na leitura. Diferencie o limite de
5.000 arquivos consultados por raiz do limite de 200 resultados
exibidos. Oriente a refinar o termo quando houver mais resultados.
