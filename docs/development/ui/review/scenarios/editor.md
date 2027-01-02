# Revisão de editor e busca no conteúdo

Use os cenários afetados por mudanças em leitura, edição, cópia, gravação,
pesquisa e prévias de arquivos. Veja o
[contrato da área](../../features/editor.md) e as
[condições de revisão](../environments.md#cenários-de-recuperação).

## Arquivos abertos e conflitos ao salvar

`node --test apps/desktop/test/open-documents.mjs`

Edite um texto longo e um Markdown. Alterne entre as abas e confira posição,
seções recolhidas, desfazer e refazer. Volte a cada arquivo sem novo aviso de
carregamento. Altere um arquivo no disco com a aba em segundo plano e confira
a atualização. Repita com uma edição local e confira o rascunho sem aviso até
salvar. Em **Composições → Conflito ao salvar**, compare as versões com a
janela estreita e ampla. Feche com Escape e confira o foco. No aplicativo,
altere o arquivo novamente durante a comparação. Confira se a autorização
anterior perdeu a validade. Salve outra vez, escolha sobrescrever e confira
o arquivo no disco e o indicador de edições pendentes.

## Links e seções

`node --test apps/desktop/test/editor-navigation.mjs`

Em **Composições → Seções e links**, compare os títulos em 320 px e
na largura normal. Alterne pelo título e pela seta com Enter e Espaço.
O exemplo exibe o caminho escolhido abaixo do editor.
Use Tab para chegar a config.json e Enter para abrir `config(v2).json`.
Recolha API e busque `{}` com Ctrl+F. Confira a contagem, o realce e o
retorno do foco com Escape.

No Electron, abra um link dentro de um título com o botão central e
depois com o principal. Confira o foco, a quantidade de abas e a volta
ao documento por um link no código. Exercite Ctrl+K com 0, J e um nível,
soltando e mantendo Ctrl. Confira as subseções, a edição do texto visível
e o conteúdo do arquivo salvo.

Com a seta de uma subseção em foco, recolha tudo e expanda tudo sem
sair do teclado. Confira o foco na seta do título visível. Busque uma
palavra exclusiva de uma subseção recolhida e confirme que as outras
seções continuam recolhidas. No código, abra `other(v2).md` pelo link
e por Alt+Enter com o cursor sobre ele. Confira a mesma aba nos dois casos.

No fim de um título recolhido, pressione Delete. Repita com Shift+↓
antes de Delete. No início do título seguinte, teste Backspace. Confira
que o primeiro comando de exclusão revela a seção e que o arquivo salvo
preserva o título, os parágrafos e as subseções.

## Recuperação de documentos

`node --test apps/desktop/test/file-view-recovery.mjs`

Recuse a reserva e a leitura inicial. Mova um arquivo aberto antes e depois de
editar o texto. Confira a cópia após interromper a resposta da criação e verifique
a edição depois de restaurar o arquivo. Simule a perda da confirmação de
salvamento e confira que houve um único envio. Abra um binário e recuse a abertura
da pasta. Teste a liberação da reserva ao sair da aba e confira o resultado ao
reabrir o aplicativo.

## Recuperação do código

`node --test apps/desktop/test/code-editor-recovery.mjs`

Recuse a leitura e a escrita de um rascunho sem título. Interrompa a resposta após
gravar e recuse a primeira verificação. Confira o texto, a seleção, o foco e a
quantidade de envios. Simule uma falha ao iniciar o Monaco e confira o texto antes
e depois de carregar o editor de novo. Em arquivo com nome, recuse o salvamento e
confira o conteúdo anterior no disco. Verifique o estado antes de salvar
novamente. Reabra o aplicativo e confira o texto salvo e o rascunho sem título.

## Recuperação do Markdown

`node --test apps/desktop/test/markdown-recovery.mjs`

Interrompa o carregamento do editor e confira a alternativa em código. Compare uma
imagem local ausente com um arquivo de imagem inválido. Corrija a imagem, repita a
leitura e confira o restante do documento. Confira as ações de um diagrama
inválido e o estado de um arquivo binário com extensão Markdown. Recuse a leitura
e o salvamento de um documento. Recupere a edição e verifique o texto após
reiniciar.

## Recuperação da imagem

`node --test apps/desktop/test/image-recovery.mjs`

Compare a recusa da leitura com uma resposta inconsistente e um SVG inválido.
Teste a recusa e a perda de confirmação ao localizar a pasta. Corrija a imagem no
disco, confira as dimensões e alterne entre ajuste à janela e tamanho real. Mova o
arquivo e confira se a prévia e os metadados antigos desaparecem. Devolva a imagem
à pasta e verifique a retomada automática em tamanho real. Confira a imagem após
reiniciar.

## Recuperação da consulta

`node --test apps/desktop/test/query-recovery.mjs`

Recuse a leitura do CSV e confira a recuperação. Consulte uma coluna inexistente e
confira o SQL preservado. Compare uma consulta só com comentário, um resultado
vazio e um resultado acima de 10.000 linhas. Repita o atalho durante a execução,
altere a consulta e confira se o editor ignora a resposta antiga. Teste uma
resposta inconsistente e arquivos JSON e Parquet inválidos. Verifique o
diagnóstico e a retomada após reiniciar.

## Recuperação de Salvar como

`node --test apps/desktop/test/save-as-recovery.mjs`

Recuse a atualização do rascunho e a lista de destinos. Recupere os dois projetos
e teste um nome inválido, um reservado, um ocupado e um arquivo já aberto. Recuse
a leitura de uma subpasta e confira o nome, a pasta e o projeto. Recuse a gravação
e interrompa a resposta da tentativa seguinte. Confira a verificação sem nova
escrita, o texto e a aba depois de reiniciar.

## Divergência ao salvar como

Compare os textos e salve uma cópia a 320 px em PT e EN. No Electron, depois da
troca de aba e antes da verificação, altere o destino externamente. Volte ao
editor, reabra a decisão e confira o conteúdo da cópia e do destino. Confirme que
a gravação original ocorreu uma única vez e que uma cópia sem confirmação impede
descartar o texto local.

## Recuperação de alterações pendentes

`node --test apps/desktop/test/unsaved-recovery.mjs`

Recuse a leitura ao fechar a aba, depois o salvamento e o descarte. Cancele e
confira o texto no editor. Altere o arquivo no disco e compare as versões. Recuse
a criação da cópia e tente outra vez. Interrompa a confirmação do salvamento e a
primeira consulta do resultado. Atualize o rascunho com o mesmo texto durante a
confirmação. Interrompa a resposta do descarte, pressione Escape e tente fechar a
aba de novo. Confira a pendência, a quantidade de envios e o texto ao reabrir o
documento.

## Recuperação de cópia

`node --test apps/desktop/test/draft-recovery.mjs`

Edite o rascunho, altere o arquivo no disco e tente salvar. Recuse a leitura ao comparar e
depois confira as duas versões. Recuse a criação da cópia. Na nova tentativa,
interrompa a resposta e a consulta do resultado. Verifique a cópia na confirmação
de fechamento. Mova o original e teste a cópia com nome ocupado. Altere uma cópia
antes de confirmar o resultado e confira se outra cópia usa um nome disponível.
Reabra o aplicativo e confira os arquivos e rascunhos.

## Recuperação de trecho

`node --test apps/desktop/test/snippet-recovery.mjs`

Selecione um trecho e escolha uma conversa com texto digitado. Simule uma sessão
encerrada. Recuse a leitura e a gravação do rascunho. Interrompa a confirmação
após gravar e altere o rascunho antes de verificar. Confira a seleção, a edição
mais recente e uma única inserção do trecho. Recuse a cópia pelo menu do Markdown.
Reabra o aplicativo e confira o rascunho e a ausência de envio ao agente.

## Recuperação da busca no conteúdo

Compare duas buscas em **Composições → Buscas independentes**. Interrompa a
leitura em apenas um painel e confira a posição e os realces do outro.

Execute `node --test apps/desktop/test/find-recovery.mjs` em sessão gráfica
isolada. Use Ctrl+F no Markdown e na conversa. Compare uma busca sem
correspondências, uma leitura recusada e uma falha de realce. Navegue com Enter e
Shift+Enter. Feche com Escape e confira o foco, a edição do documento e o rascunho
da conversa. Reinicie e repita a busca no documento com edição pendente.

## Recuperação do menu de blocos

`node --test apps/desktop/test/markdown-block-recovery.mjs`

Digite `/zzzz`, apague as letras e confira a lista. Feche com Escape, reabra e
selecione um título com as setas. Simule recusa e mudança da seleção antes de
inserir. Confira a posição do cursor, a ausência de blocos duplicados e o texto
salvo após reiniciar.
