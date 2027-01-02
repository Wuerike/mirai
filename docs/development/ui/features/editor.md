# Editor e busca no conteúdo

Este contrato cobre leitura, edição, cópia, gravação, pesquisa e prévias de arquivos.

[Implementação](../../../../apps/ui/src/files/MarkdownEditor.tsx) · [Histórias](../../../../apps/ui/src/files/Editor.stories.tsx) · [Revisão](../review/scenarios/editor.md) · [Padrão de recuperação](../patterns/recovery.md)

## Links e seções

[Composições → Seções e links](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#links-e-seções)

O clique em um link local abre o arquivo na mesma área da atividade ou
do projeto e leva o foco ao destino. O botão do meio mantém a aba e o
foco atuais. Reutilize a aba de um arquivo já aberto. Resolva o caminho
a partir da pasta do documento, ignorando consulta e fragmento. No código,
sublinhe links Markdown, atributos `href` e `src` entre aspas e caminhos
explícitos como `./guia.md` e `../dados.csv`.
Preserve os parênteses do caminho, inclusive em nomes como `guia(v2).md`.
No Markdown visual, Tab e Shift+Tab percorrem os links e Enter abre o
link em foco. Com o cursor no texto, Enter continua editando o documento.
No código, Alt+Enter abre o caminho sob o cursor quando não há seleção.

No Markdown visual ou em código, clique no título ou na seta para alternar a seção
até o próximo título do mesmo nível ou superior. Um link dentro do título
tem prioridade. Reabrir a seção mantém as subseções recolhidas.
O ProseMirror monta o botão da seta como decoração fora do texto salvo.
Use esse botão local enquanto o editor precisar controlar o DOM do título.
Se um atalho substituir a seta em foco, devolva o foco à nova seta ou
à do título que passou a ocultá-la.

No modo visual, Delete no fim do título recolhido e Backspace no início
do título seguinte revelam a seção antes de unir blocos. Shift+↓ e Shift+↑
param nessas bordas. Se uma seleção atravessar conteúdo recolhido, mostre
os blocos selecionados antes de permitir a edição.

Com foco no editor, pressione Ctrl+K e depois 0 para recolher tudo,
J para expandir tudo ou um número para recolher o nível correspondente.
Pode manter Ctrl pressionado. No macOS use Cmd. Os títulos do Markdown
vão de 1 a 6. Nos demais arquivos de texto use a seta na margem do código
ou escolha o nível de indentação de 1 a 9.

## Busca no conteúdo

Importe [useContentFind](../../../../apps/ui/src/ContentFind.tsx) do módulo
compartilhado. No painel ativo de [Markdown](../../../../apps/ui/src/files/MarkdownEditor.tsx)
e na [conversa](../../../../apps/ui/src/chat/TimelineView.tsx), confira Ctrl/Cmd+F,
Enter, Shift+Enter e Escape. Preserve o foco dos diálogos abertos.
Confira o isolamento entre painéis e exercite os dois fluxos no Electron.

No Markdown visual, conte também as ocorrências em seções recolhidas.
Revele o resultado ativo expandindo apenas os títulos que o ocultam.
Mantenha o foco no campo de busca até a pessoa sair da busca.

Em conversas virtualizadas, abrir a barra mantém a virtualização. Uma consulta
monta as linhas necessárias progressivamente e indica espera até os resultados
estarem disponíveis. Limpar a consulta ou fechar a barra restaura a virtualização.

Veja também a história
[Buscas independentes](../../../../apps/ui/src/ui/ContentFind.stories.tsx) e a
[conversa](chat.md).

## Arquivos abertos e conflitos ao salvar

[Composições → Conflito ao salvar](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#arquivos-abertos-e-conflitos-ao-salvar)

Carregue o documento na primeira visita à aba. Enquanto a aba continuar aberta
na atividade, mantenha o texto, o histórico de edição e a observação do arquivo.
Ao voltar, restaure a posição e as seções recolhidas sem exibir o aviso de
carregamento nem solicitar outra leitura só pela troca de aba.

Se o arquivo mudar no disco, atualize o texto sem edições pendentes, mesmo
em segundo plano. Quando houver edições locais, mantenha o rascunho intacto
e apresente o conflito ao salvar. Permita comparar as diferenças, salvar
uma cópia ou sobrescrever o arquivo. Fechar a comparação preserva as duas
versões. A autorização para sobrescrever vale apenas para a versão do disco
e a revisão do rascunho conferidas. Se o arquivo mudar novamente, peça outra
decisão. Nenhuma preferência permite sobrescrever automaticamente.

## Recuperação de documentos

[Composições → Recuperação de documentos](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#recuperação-de-documentos)

Explique a falha de reserva de uma worktree na própria aba e aguarde a reserva
antes de liberar a edição. Ao falhar a leitura, ofereça nova consulta. Se o
arquivo sair do caminho original, mantenha o texto aberto, inclusive as
alterações locais. Permita conferir o caminho e salvar uma cópia. Se a cópia
perder a confirmação, confira o destino antes de repetir a escrita. Se a
resposta do salvamento se perder, confira a versão no disco e preserve as
versões em conflito até a pessoa decidir.

Ao fechar a aba, se duas tentativas de liberar a reserva falharem e a
consulta não confirmar a liberação, mantenha a pendência no painel
de avisos da atividade. Ao tentar de novo,
libere apenas essa reserva.

Quando o formato impedir a prévia, ofereça abrir a pasta no gerenciador
de arquivos. Identifique essa ação no aviso. O diagnóstico
deve omitir caminhos e conteúdo do arquivo.

## Recuperação do código

[Composições → Recuperação do código](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#recuperação-do-código)

Diferencie a leitura inicial, a atualização do rascunho e a gravação no arquivo.
Mantenha o aviso na aba afetada. Preserve o texto, a seleção e a indicação de
edição pendente ao falhar uma gravação. Ao retomar a edição, devolva o foco ao
editor sem mover a seleção.

Antes de reenviar o rascunho, consulte a operação original e confira
a revisão e a versão de base. Se o arquivo tiver nome, verificar o
salvamento consulta o disco. Se a edição continuar pendente, aguarde
uma nova solicitação para salvar.

Se o Monaco falhar ao carregar, ofereça o texto para leitura e cópia
e permita carregar o editor de novo. Uma falha de realce de sintaxe
deve preservar a edição como texto simples.

## Recuperação do Markdown

[Composições → Recuperação do Markdown](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#recuperação-do-markdown)

Diferencie a falha ao carregar ou iniciar o editor da falha em uma imagem. No
corpo da aba, ofereça carregar o editor novamente ou abrir o código com o texto
preservado. Mantenha as falhas de leitura e salvamento no aviso compartilhado do
documento.

Mostre o aviso da imagem no lugar dela, com ações acessíveis pelo
teclado. Preserve a edição do restante do texto. Consulte as imagens
locais pelo serviço e descarte respostas de referências antigas.
Se a referência sair da área permitida, ofereça revisar o código.
Omita caminhos, endereços e conteúdo do diagnóstico.

Se o Mermaid falhar, preserve o código do diagrama e ofereça editar
o bloco ou gerar a prévia novamente no mesmo local.

## Recuperação da imagem

[Composições → Recuperação da imagem](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#recuperação-da-imagem)

Explique no corpo da aba se a leitura falhou, se o arquivo excede 30 MiB ou se o
visualizador recebeu dados que não conseguiu exibir. Ofereça nova leitura,
detalhes e a opção de localizar o arquivo quando o destino for válido. Ao
substituir a imagem, retire as dimensões e o tamanho anteriores até confirmar os
novos dados. Preserve a escolha entre ajustar à janela e mostrar em tamanho
real.

Se o gerenciador de arquivos falhar, mantenha a orientação junto ao
botão da pasta e preserve o aviso da imagem. Permita repetir a abertura
após uma recusa. Se faltar confirmação, peça que a pessoa confira as
janelas abertas antes de pedir a abertura de novo.

## Recuperação da consulta

[Composições → Recuperação da consulta](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#recuperação-da-consulta)

Mantenha o SQL no editor e identifique a aba no aviso, sem mover o resultado. Se
a consulta precisar de correção, devolva o foco ao editor e indique a linha
quando disponível. Se os dados estiverem inacessíveis ou o formato for inválido,
oriente a conferir o arquivo e permita repetir a leitura. Omita o SQL, os nomes
de colunas, os valores das linhas e os caminhos do diagnóstico.

Diferencie uma consulta sem instruções de uma consulta válida com
zero linhas. Quando houver mais de 10.000 linhas, informe o limite de
exibição junto à contagem.

Se a pessoa editar a consulta durante a execução, descarte a resposta
anterior. Sinalize os resultados e o esquema desatualizados. Suspenda
novas execuções enquanto houver uma consulta em andamento. Se o arquivo
tiver edições pendentes, indique que a consulta usa os dados salvos.

## Recuperação de Salvar como

[Composições → Recuperação de Salvar como](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#recuperação-de-salvar-como)

Mantenha o texto do documento sem título durante a escolha do destino. Se o nome
for inválido, reservado, ocupado ou já usado por uma aba aberta, explique o
motivo no aviso do diálogo e devolva o foco ao campo Nome.

No aviso, diferencie a lista de projetos da leitura da pasta. Repita
apenas a consulta afetada. Mantenha a pasta da atividade disponível se
a lista de projetos falhar. Preserve o nome, o projeto e a pasta ao
repetir a leitura. Permita voltar à pasta anterior.

Após perder a confirmação da gravação, verifique as abas e o conteúdo
do destino antes de permitir outra tentativa. Se o arquivo tiver sido
criado e a troca da aba falhar, preserve o rascunho e oriente a conferir
o arquivo. Se a revisão do rascunho mudar, volte ao editor.

[Composições → Divergência ao salvar como](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#divergência-ao-salvar-como)

A aba já foi substituída e a leitura do destino confirmou conteúdo diferente.
Preserve o texto local em modo de leitura. Permita comparar com o disco, salvar
uma cópia e voltar ao editor. Mantenha o foco inicial em Voltar. Exija uma
decisão explícita para liberar o texto e usar o arquivo em disco. Bloqueie o
descarte enquanto a cópia aguarda confirmação. Uma falha de leitura mantém a
verificação pendente.

## Recuperação de alterações pendentes

[Composições → Recuperação de alterações pendentes](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#recuperação-de-alterações-pendentes)

Mantenha as ações de recuperação na confirmação de fechamento. Se a leitura do
rascunho falhar, permita repetir a consulta ou cancelar. Cancelar mantém a aba
aberta com a edição pendente. Se o texto ou a revisão tiver mudado, devolva a
decisão ao editor.

Confira o resultado de salvar ou descartar antes de fechar a aba.
Para confirmar um descarte após perder a resposta, confira o recibo
do pedido original. Enquanto houver dúvida, ofereça verificar o estado
sem repetir a ação. Se o arquivo mudar no disco, permita comparar as
versões, salvar uma cópia ou sobrescrever a versão conferida. Mantenha o original e a edição local
disponíveis se a criação da cópia falhar.

## Recuperação de cópia

[Composições → Recuperação de cópia](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#recuperação-de-cópia)

Ofereça as mesmas ações na aba e na confirmação de fechamento. Ao comparar,
releia o arquivo e mostre a versão do disco ao lado do rascunho. Até 480 px,
mostre as diferenças em uma coluna e identifique cada versão com os sinais
de remoção e adição. Se a leitura
falhar, ofereça nova consulta junto à ação de comparar. Mantenha a opção de
salvar uma cópia mesmo quando o arquivo original tiver sido movido.

Crie a cópia com nome disponível e preserve os arquivos existentes.
Se a resposta se perder, confira o recibo e o conteúdo do destino.
Mantenha a verificação pendente ao alternar entre a aba e o diálogo.
Distinga uma cópia alterada no disco de uma edição local posterior ao
pedido. Omita nomes, caminhos e texto do diagnóstico.

## Recuperação de trecho

[Composições → Recuperação de trecho](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#recuperação-de-trecho)

Identifique no aviso o editor de origem. Confira a sessão e a conversa
escolhidas antes de acrescentar o trecho ao texto já digitado no campo de
mensagem. Deixe o envio ao agente a cargo da pessoa. Se o destino tiver mudado,
peça nova escolha. Preserve a seleção ao cancelar.

Se a inserção perder a confirmação, confira o rascunho antes de tentar
outra vez. Abra a conversa sem inserir o trecho novamente. Se a falha
for na abertura da aba, use a recuperação de abas. Trate a recusa de
cópia no menu de Markdown junto ao editor, com nova tentativa explícita.
Omita a seleção, o rascunho e os caminhos do diagnóstico.

## Recuperação da busca no conteúdo

[Composições → Recuperação da busca no conteúdo](../../../../apps/ui/src/ui/ContentFind.stories.tsx) · [Como verificar](../review/scenarios/editor.md#recuperação-da-busca-no-conteúdo)

Mantenha o aviso sobre o conteúdo sem deslocar a barra de busca. Enquanto o
conteúdo carrega, indique a espera. Use 0/0 quando a busca terminar sem
correspondências. Se falhar a leitura ou a observação do conteúdo, retire a
contagem até a próxima busca válida.

Se apenas o realce falhar, preserve a contagem e a navegação até as
ocorrências. Ofereça repetir a busca e consultar detalhes sem expor o
termo ou o texto pesquisado. Em **Composições → Buscas independentes**,
restrinja os realces e a recuperação ao painel ativo. Escape deve
fechar apenas a busca atual e devolver o foco à origem.

## Recuperação do menu de blocos

[Composições → Recuperação do menu de blocos](../../../../apps/ui/src/files/Editor.stories.tsx) · [Como verificar](../review/scenarios/editor.md#recuperação-do-menu-de-blocos)

Feche a lista de sugestões quando o filtro após `/` não encontrar opções.
Preserve o texto e deixe as setas, Enter e Tab disponíveis ao editor. Escape
fecha a lista sem remover a consulta.

Se a inserção falhar, mostre o aviso no corpo do editor Markdown com
detalhes seguros e acesso ao código. Permita reabrir a lista se o
texto e o cursor ainda corresponderem à escolha original. Se o documento
ou a seleção mudou, devolva o foco ao editor para revisão. Faça o
mesmo quando faltar confirmação de uma alteração já aplicada. Evite
inserir novamente o bloco por conta própria.
