# Revisão de projetos

Use os cenários afetados por mudanças em pastas, clone, catálogo, sincronização
e remoção do cadastro. Veja o [contrato da área](../../features/projects.md) e
as [condições de revisão](../environments.md#cenários-de-recuperação).

## Recuperação do catálogo

`node --test apps/desktop/test/catalog-recovery.mjs`

Recuse a pré-carga no início e a consulta ao abrir **Projetos**. Repita a recusa
com uma lista já disponível e confira se ela permanece visível. Confira a
recuperação em **Nova atividade** e **Gerenciar atividade** sem perder o
preenchimento. Cadastre um projeto pelo guia e recuse a atualização da lista
principal. Recupere a consulta e confira o cadastro depois de reiniciar.

## Recuperação de pastas

`node --test apps/desktop/test/folder-recovery.mjs`

Cancele o seletor e depois simule uma falha ao abri-lo. Selecione uma pasta válida
e outra sem repositório. Cadastre a primeira, corrija a segunda e confira a lista
ao reiniciar. Simule uma resposta perdida e um cadastro concorrente com outra
branch. Verifique se o cadastro confirmado preserva a branch escolhida pela outra
conexão. No Linux, execute `node --test apps/desktop/test/linux-folders.mjs` para
conferir a seleção múltipla e o cancelamento simulados no portal e no Zenity.

## Recuperação do clone

`node --test apps/desktop/test/clone-recovery.mjs`

Remova a branch escolhida no repositório de teste antes de cadastrar. Confira o
caminho e a seleção ao consultar novamente. Simule falha na leitura em **Nova
atividade** e **Gerenciar atividade**. Verifique se a ausência da branch preferida
exige uma escolha explícita.

## Recuperação do projeto

`node --test apps/desktop/test/project-detail-recovery.mjs`

Compare um clone indisponível com uma consulta parcial. Confira os controles de
abertura do editor e de alteração da branch. Simule perda da resposta de abertura
do VS Code e de gravação da branch padrão. Confira se a verificação evita repetir
essas ações e se a preferência gravada continua disponível após reiniciar.

## Recuperação da sincronização

`node --test apps/desktop/test/project-sync-recovery.mjs`

Interrompa o acesso ao remoto de teste durante **Git fetch** e **Git pull**.
Simule a perda da resposta de um pull concluído. Confira o commit local e a
quantidade de comandos executados antes e depois da verificação. Teste também
históricos divergentes.

## Recuperação de pull requests

`node --test apps/desktop/test/project-pulls-recovery.mjs`

Compare uma consulta sem dados anteriores, uma atualização que preserva a lista
anterior e uma resposta válida sem itens. Confira se a recusa de acesso oculta os
dados anteriores e se links de outro site são rejeitados. Repita a consulta e
reinicie.

## Recuperação do descadastro

`node --test apps/desktop/test/project-remove-recovery.mjs`

Vincule uma e depois várias atividades de teste entre a abertura da confirmação e
a tentativa de remoção. Confira se o cadastro permanece. Simule a perda da
resposta e uma consulta recusada. Verifique o catálogo ao reiniciar e confira a
pasta no disco.
