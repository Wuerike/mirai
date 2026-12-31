# Revisão de explorador

Use os cenários afetados por mudanças em árvore, busca e operações com arquivos
na lateral. Veja o [contrato da área](../../features/explorer.md) e as
[condições de revisão](../environments.md#cenários-de-recuperação).

## Abas do explorador

Em [Explorador](../../../../../apps/ui/src/explorer/ExplorerTabs.stories.tsx),
compare busca aberta e fechada. O aplicativo devolve o foco à raiz da árvore e a
história usa a aba Arquivos como destino. Compare a navegação de
[Menus](../../../../../apps/ui/src/ui/Menu.stories.tsx) no gatilho e no
contexto.

## Recuperação das raízes

`node --test apps/desktop/test/roots-recovery.mjs`

Recuse a consulta dos projetos. Em pastas descartáveis, impeça o acesso a uma
delas e navegue em outra. Restaure a primeira pasta e confira a recuperação.
Escolha o commit local, corrija uma falha de cópia e retome a preparação. Abra o
menu com Shift+F10 e confira o retorno do foco após recuperar a abertura do
gerenciador de arquivos. Recuse a abertura do editor e a criação de terminal pelo
menu da raiz. Interrompa a resposta da criação, consulte o pedido e confira que o
terminal só abriu uma vez. Recuse a gravação da visualização e confira a
recuperação após salvar de novo e reiniciar o aplicativo.

Em Arquivos, expanda duas pastas aninhadas no Electron. A 100%, 125% e 150%,
confira uma guia por ancestral e nenhuma sobre a seta da pasta atual.

## Recuperação da árvore

`node --test apps/desktop/test/tree-recovery.mjs`

Compare uma raiz inacessível com uma pasta vazia. Recuse a leitura de uma subpasta
e depois a atualização de uma lista conhecida. Interrompa a observação de
alterações, modifique a pasta e confira o conteúdo depois de retomar a observação
e reiniciar o aplicativo. Recuse a leitura do estado de um arquivo removido e a
conferência do rascunho de uma aba aberta antes da lixeira. Cancele com Escape e
confira que o arquivo permanece no disco.

## Recuperação de nomes

`node --test apps/desktop/test/names-recovery.mjs`

Tente criar a pasta `worktrees` na raiz da atividade. Recuse a criação de uma
pasta e tente um nome de arquivo já ocupado. Corrija o nome no campo. Pressione F2
para renomear um arquivo em edição. Confira o rascunho, salve o texto e interrompa
a resposta após a alteração no disco. Confira a aba, o arquivo original e o novo
nome ao reiniciar.

## Recuperação de transferências

`node --test apps/desktop/test/transfer-recovery.mjs`

Altere uma pasta recém-criada e tente desfazer. Recuse a leitura da área de
transferência, tente copiar uma pasta para dentro dela mesma e mova um arquivo
para um destino ocupado. Simule falta de espaço após copiar o primeiro de dois
arquivos. Interrompa a resposta de uma movimentação e confira o resultado. Desfaça
e refaça a ação. Compare a origem e o destino ao reiniciar o aplicativo.

## Recuperação da lixeira

`node --test apps/desktop/test/trash-recovery.mjs`

Modifique uma pasta, um arquivo e uma cópia antes de tentar desfazer cada criação.
Confira o conteúdo preservado. Simule uma recusa e um envio parcial à lixeira.
Revise os itens restantes antes de confirmar. Interrompa a resposta, recolha o
aviso com Escape e confira o resultado na raiz da árvore. Compare as pastas ao
reiniciar.

## Recuperação da busca

`node --test apps/desktop/test/search-recovery.mjs`

Recuse a consulta em uma raiz e confira os resultados de outra. Compare a busca
completa sem correspondências com a leitura parcial sem resultados. Confira os
limites da listagem e da apresentação. Repita a consulta sem redigitar o termo.
Verifique se respostas atrasadas ou com caminhos inválidos afetam a lista. Abra um
arquivo e confira a aba após reiniciar.
