# Projetos

Este contrato cobre pastas, clone, catálogo, sincronização e remoção do cadastro.

[Implementação](../../../../apps/ui/src/projects/Catalog.tsx) · [Histórias](../../../../apps/ui/src/projects/Catalog.stories.tsx) · [Revisão](../review/scenarios/projects.md) · [Padrão de recuperação](../patterns/recovery.md)

Confira a [evidência de sincronização](../../operation-confirmation.md) antes de sugerir outro pull.

## Recuperação do catálogo

[Composições → Recuperação do catálogo](../../../../apps/ui/src/projects/Catalog.stories.tsx) · [Como verificar](../review/scenarios/projects.md#recuperação-do-catálogo)

Diferencie a primeira consulta de uma atualização. Uma falha ao antecipar a
leitura em segundo plano fica silenciosa. Ao abrir **Projetos**, consulte a
lista novamente. Se a consulta falhar, mostre o aviso no topo da página. Reserve
a indicação de lista vazia para uma leitura concluída.

Quando houver uma lista anterior do mesmo ambiente, mantenha os projetos
visíveis e informe que os dados podem estar desatualizados. Se o guia já
confirmou o cadastro, explique que falta atualizar a lista principal.
Ofereça uma nova consulta sem repetir o cadastro. Em **Nova atividade**
e **Gerenciar atividade**, identifique o projeto afetado no aviso
do formulário. Preserve o título e as escolhas já feitas.

## Recuperação de pastas

[Composições → Recuperação de pastas](../../../../apps/ui/src/projects/Catalog.stories.tsx) · [Como verificar](../review/scenarios/projects.md#recuperação-de-pastas)

Mantenha o lote ao cancelar o seletor. Se o seletor falhar, ofereça nova
tentativa pelo aviso. Nomeie a pasta ou a branch afetada no aviso. Permita
cadastrar as pastas válidas e corrigir as demais sem reenviar as que já foram
confirmadas.

**Verificar cadastro** compara a pasta e a branch com o catálogo do mesmo
ambiente. Se o cadastro tiver outra branch, preserve a escolha existente.
Enquanto o resultado estiver incerto, mantenha a entrada disponível para
verificação. Depois de confirmar o cadastro, trate a falha de atualização
da lista no aviso do catálogo.

## Recuperação do clone local

[Composições → Recuperação do clone](../../../../apps/ui/src/projects/Catalog.stories.tsx) · [Como verificar](../review/scenarios/projects.md#recuperação-do-clone)

Identifique no aviso a pasta em cadastro ou o projeto selecionado na atividade.
Preserve o caminho do clone e os demais projetos. Se a consulta falhar, ofereça
uma nova leitura das branches da mesma pasta.

Se a branch escolhida ou a preferida do projeto desaparecer, deixe a
escolha pendente. Mantenha o aviso até a pessoa selecionar outra branch,
restaurar a original e atualizar a lista ou remover a entrada. Ao corrigir
a seleção, aguarde uma ação explícita para cadastrar a pasta, criar a
atividade ou incluir o projeto.

## Recuperação do projeto

[Composições → Recuperação do projeto](../../../../apps/ui/src/projects/Catalog.stories.tsx) · [Como verificar](../review/scenarios/projects.md#recuperação-do-projeto)

Mostre o aviso de leitura sob o cabeçalho. Se o clone estiver indisponível,
bloqueie as ações que dependem dele. Preserve o acesso às atividades vinculadas
e as regras de remoção do cadastro. Quando faltarem apenas alguns dados,
sinalize os campos afetados. Uma falha na consulta de alterações locais ou da
última busca não confirma que o clone esteja limpo ou que a busca nunca ocorreu.

Se faltar a confirmação de abertura do VS Code, oriente a conferir as
janelas do editor antes de tentar abrir outra. Mostre a recuperação da
branch padrão junto ao seletor. Se a resposta de gravação se perder,
confira o identificador, o caminho e a branch no catálogo. Preserve uma
mudança concorrente e aguarde uma escolha explícita.

## Recuperação da sincronização

[Composições → Recuperação da sincronização](../../../../apps/ui/src/projects/Catalog.stories.tsx) · [Como verificar](../review/scenarios/projects.md#recuperação-da-sincronização)

Identifique no aviso sob o cabeçalho se falhou **Git fetch** ou **Git pull**.
Confira o resultado da operação e a revisão local antes de oferecer outra
tentativa. Enquanto o resultado estiver incerto, permita consultar o estado sem
executar novamente o comando Git.

Se a branch ou o commit local tiver mudado, oriente a conferir o projeto.
Exija uma nova ação explícita para sincronizar. Em caso de divergência,
preserve os commits locais e a exigência de avanço direto no pull.
Mantenha endereços do remoto, nomes de branches, identificadores de
commits e a saída bruta do Git fora do diagnóstico.

## Recuperação de pull requests

[Composições → Recuperação de pull requests](../../../../apps/ui/src/projects/Catalog.stories.tsx) · [Como verificar](../review/scenarios/projects.md#recuperação-de-pull-requests)

Mostre a falha junto ao título da lista. Reserve **Nenhum pull request aberto**
para uma resposta válida e vazia. Se uma atualização falhar por
indisponibilidade temporária, identifique a lista anterior do mesmo repositório
como desatualizada. Oculte esses dados se o acesso for recusado ou se o projeto
ou a origem mudar.

Ofereça uma nova consulta na seção. Disponibilize **Ver no GitHub** apenas
quando a origem for conhecida e válida. Confira se o endereço de cada
pull request corresponde ao repositório e ao número retornado. Descarte
respostas tardias de outro projeto.

## Recuperação do descadastro

[Composições → Recuperação do descadastro](../../../../apps/ui/src/projects/Catalog.stories.tsx) · [Como verificar](../review/scenarios/projects.md#recuperação-do-descadastro)

Mantenha o aviso na seção **Remover projeto**. Informe que a pasta e os arquivos
continuam no disco. Conte todas as atividades vinculadas ao projeto, inclusive
as que não aparecem na janela. Enquanto houver vínculos, bloqueie a remoção e
ofereça uma nova consulta.

Depois de uma recusa, peça nova confirmação antes de reenviar a remoção.
Se a resposta se perder, consulte o catálogo e confira o identificador e
o caminho do cadastro original. Preserve um novo cadastro da mesma pasta.
Se a remoção foi confirmada e a lista ficou desatualizada, repita apenas
a consulta.
