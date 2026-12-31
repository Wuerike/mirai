# Revisão de Git e diff

Use os cenários afetados por mudanças em índice, commit, remoto, diff,
verificações e integração da base. Veja o
[contrato da área](../../features/git.md) e as
[condições de revisão](../environments.md#cenários-de-recuperação).

## Atualização da base Git

Em [Ações → Abortar merge](../../../../../apps/ui/src/explorer/GitActions.stories.tsx),
cancele a confirmação pelo teclado, reabra e conclua o aborto.

Em perfil descartável, abra Alterações com um projeto local e outro com commits
remotos. Cancele a prévia e confira o índice. Atualize com stash e provoque
conflito. Confira a aba de diff em 500 × 480, teclado, rolagem e foco após
cancelar o aborto. Reabra a atividade, combine trechos e conclua. Confira que um
conflito do stash troca os rótulos e mantém o commit integrado. Repita o aborto
em outro projeto.

Com agente simulado, abra Resolver com IA, compare as duas versões, aprove um
trecho, edite outro no Monaco e aplique o lote. Confira o aviso de sugestão
desatualizada e a preservação da edição manual.

## Recuperação do índice

`node --test apps/desktop/test/changes-recovery.mjs`

Recuse a primeira leitura do Git, simule uma leitura parcial e recuse a
atualização de um estado conhecido. Interrompa a resposta após preparar um
arquivo. Compare o índice com os grupos exibidos antes e depois de verificar a
operação. Recuse a retirada do índice e o descarte. Altere o arquivo durante a
confirmação e confira a preservação da nova versão. Cancele o envio de um arquivo
novo à lixeira. Reabra o aplicativo e confira o índice.

## Recuperação do commit

`node --test apps/desktop/test/commit-recovery.mjs`

O teste cobre a mensagem vazia com Ctrl+Enter, a edição durante a
confirmação de preparar tudo, a recusa antes e depois de preparar os
arquivos e a resposta perdida. Compara o índice e o histórico após a
verificação e a reabertura.

Na história, confira se a mensagem de resultado incerto orienta a
verificação e mantém as duas ações legíveis. No Electron, observe o foco
no campo e a edição posterior à tentativa conforme o
[contrato de commit](../../features/git.md#recuperação-do-commit).

## Recuperação do remoto da atividade

`node --test apps/desktop/test/remote-recovery.mjs`

Recuse a leitura inicial. Confira a opção de publicar a branch e interrompa a
resposta após um Push concluído. Compare o histórico e a quantidade de envios
antes e depois de verificar. Recuse o Pull e confira a retomada por avanço direto.
Troque o destino remoto e confira a revisão antes de uma nova decisão. Reabra a
atividade e confira a branch. Com HEAD destacado, confira se Pull e Push estão
desabilitados.

## Recuperação do diff

`node --test apps/desktop/test/diff-recovery.mjs`

Recuse a leitura inicial e a atualização da comparação. Indisponibilize apenas a
seção do índice e confira o patch local. Compare versões completas indisponíveis
com uma falha do editor. Recuse a gravação do modo lado a lado, recupere a
preferência e confira o modo ao reiniciar. Compare um binário e um arquivo sem
alterações.

## Recuperação da prévia da base

`node --test apps/desktop/test/base-preview-recovery.mjs`

Recuse a consulta da base e a abertura da prévia. Altere um arquivo após abrir a
confirmação e confira se a nova prévia exige outra decisão. Interrompa a resposta
da integração e a primeira consulta de andamento. Confira a quantidade de
integrações ao retomar e verifique a base e as alterações locais ao reabrir a
atividade.

## Recuperação do conflito

`node --test apps/desktop/test/conflict-recovery.mjs`

Recuse a consulta da operação na aba de diff e depois a leitura do conflito. Após
recuperar, edite o resultado, recuse o pedido para abortar e volte com Escape.
Confira o texto antes e depois de uma alteração externa. Interrompa a resposta da
resolução e a consulta seguinte. Verifique o índice e a quantidade de gravações.
Recuse a conclusão e confira a recuperação e o histórico ao reiniciar.

## Recuperação da integração

`node --test apps/desktop/test/integration-recovery.mjs`

Interrompa a restauração com um arquivo novo em colisão. Confira o conteúdo no
disco e no stash. Simule um stash ausente e confirme que a ação de preservação
fica indisponível. Cancele a confirmação com Escape. Recuse o encerramento e
depois interrompa a resposta e a verificação. Confira a quantidade de envios e
verifique o conteúdo das duas versões após reiniciar.

## Recuperação da assistência em conflitos

`node --test apps/desktop/test/guidance-recovery.mjs`

Simule agente indisponível, resposta inválida e perda da resposta. Ao revisar a
pergunta, confira o texto e a quantidade de envios. Recuse a leitura de
confirmação de uma proposta. Altere manualmente um trecho antes de aplicar a
sugestão e confira a edição, o arquivo e o índice. Verifique o estado da
integração ao reiniciar.

## Recuperação das verificações

`node --test apps/desktop/test/checks-recovery.mjs`

Simule ausência da CLI, falha de login e remoto inválido. Compare uma branch sem
pull request, HEAD destacado e uma verificação concluída com falha. Confira as
revisões indisponíveis e o aviso junto ao link relativo. Filtre os comentários por
bots, interrompa a consulta e confira os indicadores da lateral. Recuse o acesso e
confira a retirada dos dados antigos antes de recuperar a consulta.
