# Git e diff

Este contrato cobre índice, commit, remoto, diff, verificações e integração da base.

[Implementação](../../../../apps/ui/src/explorer/Changes.tsx) · [Histórias](../../../../apps/ui/src/explorer/Changes.stories.tsx) · [Revisão](../review/scenarios/git.md) · [Padrão de recuperação](../patterns/recovery.md)

## Integração da base

[Ações → Abortar merge](../../../../apps/ui/src/explorer/GitActions.stories.tsx) · [Como verificar](../review/scenarios/git.md#atualização-da-base-git)

Em Alterações, mantenha a origem da atividade identificada ao lado da ação de
atualização. A prévia usa Dialog com ações que permanecem acessíveis ao rolar
listas longas. A aba de diff do projeto recebe a resolução em andamento.
Identifique cada lado conforme a etapa, permita comparar trechos e editar o
resultado. Use ConfirmDialog para concluir ou abortar e devolva o foco ao
cancelar.

O [aviso de Alterações](../../../../apps/ui/src/explorer/ChangesIssue.tsx)
distingue recusa e falta de confirmação. Consulte a
[evidência da operação](../../operation-confirmation.md).

## Recuperação do índice

[Composições → Recuperação do índice](../../../../apps/ui/src/explorer/Changes.stories.tsx) · [Como verificar](../review/scenarios/git.md#recuperação-do-índice)

Mantenha o aviso junto ao projeto afetado em Alterações. Se a leitura do Git
falhar, permita consultar o estado novamente. Identifique os grupos anteriores
como desatualizados e suspenda as ações de escrita até recuperar a leitura. Se a
inspeção for parcial, indique que faltam dados antes de permitir mudanças no
índice. Preserve a mensagem de commit durante a recuperação.

Confira a versão ao preparar, retirar do índice ou descartar uma
alteração. Se faltar confirmação, consulte o resultado sem repetir a
ação. Se o arquivo tiver mudado, peça revisão e uma nova decisão. Para
descartar, solicite nova confirmação e explique quando o arquivo irá
para a lixeira. Omita caminhos, conteúdo e a saída do Git do diagnóstico.

## Recuperação do commit

[Composições → Recuperação do commit](../../../../apps/ui/src/explorer/Changes.stories.tsx) · [Como verificar](../review/scenarios/git.md#recuperação-do-commit)

Indique a falta de mensagem no aviso da lateral e mantenha o foco no campo. Se o
índice estiver vazio, peça confirmação antes de preparar todas as alterações. Se
o estado do projeto mudar durante a confirmação, peça revisão antes de criar o
commit.

Em caso de recusa, preserve a mensagem e indique se os arquivos já
foram preparados. Se faltar confirmação, consulte o recibo e o histórico
do Git antes de permitir outra tentativa. Quando o commit for confirmado,
limpe apenas a mensagem daquele pedido e preserve edições posteriores.
Omita a mensagem, os caminhos e a saída do Git do diagnóstico.

## Recuperação do remoto da atividade

[Composições → Recuperação do remoto da atividade](../../../../apps/ui/src/explorer/Changes.stories.tsx) · [Como verificar](../review/scenarios/git.md#recuperação-do-remoto-da-atividade)

Mantenha o aviso identificado pelo projeto em Alterações. Sem uma branch local
ou com conflitos, suspenda Pull e Push. Sem uma branch remota configurada,
desabilite Pull e indique que Push publica em `origin`. Confira a branch, o
destino e o estado local antes de agir.

Quando faltar confirmação, oculte as contagens de commits e suspenda
as ações de sincronização. Consulte a operação sem repetir o pedido.
Se o Git voltar a responder e faltar o recibo, peça que a pessoa
confira a branch remota antes de decidir novamente. Omita endereços,
nomes de branch, credenciais e saída do Git do diagnóstico.

## Recuperação do diff

[Composições → Recuperação do diff](../../../../apps/ui/src/explorer/Changes.stories.tsx) · [Como verificar](../review/scenarios/git.md#recuperação-do-diff)

Mostre o aviso sobre a comparação sem mover a barra ou o conteúdo. Diferencie
uma leitura recusada de uma comparação sem alterações. Se a atualização falhar,
identifique a última leitura como desatualizada. Se faltar apenas uma seção do
projeto, informe qual falhou e mantenha visível a seção disponível.

Na comparação de arquivo, preserve o patch do Git quando faltarem as
versões completas ou o editor falhar. Permita repetir a leitura ou
carregar o editor novamente. Identifique arquivos binários e preserve
a distinção entre um lado ausente e um arquivo vazio. Se a gravação do
modo de visualização falhar, mantenha a escolha na janela e permita
salvar a preferência de novo.

## Recuperação da prévia da base

[Composições → Recuperação da prévia da base](../../../../apps/ui/src/explorer/Changes.stories.tsx) · [Como verificar](../review/scenarios/git.md#recuperação-da-prévia-da-base)

Mantenha os avisos de consulta e abertura da prévia junto à base do projeto em
Alterações. Ofereça repetir apenas a leitura afetada e consultar os detalhes.
Diferencie uma previsão indisponível de uma previsão sem conflitos.

Dentro da confirmação, se o projeto mudou, peça para atualizar a prévia.
Mostre as mudanças locais e as opções para preservá-las antes de pedir
nova confirmação. Se a resposta da integração se perder, consulte o
andamento sem repetir a operação. Mantenha a verificação acessível
junto ao projeto ao fechar o diálogo. Quando houver uma integração
pendente, encaminhe a pessoa à resolução.

## Recuperação do conflito

[Composições → Recuperação do conflito](../../../../apps/ui/src/explorer/Changes.stories.tsx) · [Como verificar](../review/scenarios/git.md#recuperação-do-conflito)

Se não for possível consultar a operação pendente, ofereça nova leitura no
projeto em Alterações e na aba de diff. Preserve a última operação conhecida do
projeto.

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

## Recuperação da integração

[Composições → Recuperação da integração](../../../../apps/ui/src/explorer/Changes.stories.tsx) · [Como verificar](../review/scenarios/git.md#recuperação-da-integração)

Mantenha o acesso à operação pendente em Alterações mesmo que a consulta do Git
falhe. No editor, indique os arquivos em colisão e o identificador do stash. Só
afirme que o trabalho está guardado quando a consulta confirmar a presença do
stash. Se a consulta falhar ou o stash estiver ausente, permita verificar de
novo e mantenha bloqueada a ação de preservá-lo.

Explique que encerrar e manter o stash deixa a recuperação dos arquivos
para depois. Peça confirmação e permita cancelar. Se a ação for recusada,
atualize o estado antes de oferecer nova confirmação. Se o resultado
estiver incerto, consulte o recibo sem repetir a operação. Mantenha
caminhos e identificadores do Git fora do diagnóstico.

## Recuperação da assistência em conflitos

[Composições → Recuperação da assistência em conflitos](../../../../apps/ui/src/explorer/Changes.stories.tsx) · [Como verificar](../review/scenarios/git.md#recuperação-da-assistência-em-conflitos)

Mantenha o aviso dentro de Resolver com IA. Se a análise falhar ou a resposta
for inválida, preserve a pergunta, o histórico do agente e a edição manual.
Ofereça revisar a pergunta, consultar os detalhes e continuar no editor. A
revisão da pergunta aguarda uma nova ação para enviar.

Antes de aplicar uma sugestão, confira se o conflito ainda corresponde
à versão em revisão. Se a leitura falhar, permita rever a proposta sem
solicitar outra análise. Em uma aprovação em lote, aplique ao editor
apenas os trechos válidos e informe quantos ficaram desatualizados.
Preserve edições manuais em trechos alterados ou ambíguos. Salvar
a resolução no Git exige uma decisão separada.

## Recuperação das verificações

[Composições → Recuperação das verificações](../../../../apps/ui/src/explorer/Changes.stories.tsx) · [Como verificar](../review/scenarios/git.md#recuperação-das-verificações)

Diferencie uma falha na consulta do GitHub de uma verificação concluída com
falha. Mantenha o aviso junto ao projeto em Verificações. Ofereça repetir a
consulta, ver detalhes e, se o problema for o remoto, conferir o projeto.

Se faltarem comentários ou revisões, mantenha os resultados disponíveis
e identifique a parte que faltou. Preserve o filtro de pessoas e bots.
Em falha temporária, identifique os dados anteriores como desatualizados
e retire os indicadores de resultado atual. Oculte dados antigos ao
perder acesso ou mudar a origem. Distinga uma branch sem pull request
de um checkout com HEAD destacado.

Para um link relativo em comentário, ofereça abrir o pull request no
GitHub ou fechar o aviso para continuar a leitura.
