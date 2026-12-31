# Agentes e modelos

Este contrato cobre guia inicial, autenticação, seleção de modelo, esforço e assinaturas.

[Implementação](../../../../apps/ui/src/chat/ModelCatalogPanel.tsx) · [Histórias](../../../../apps/ui/src/settings/AgentSetup.stories.tsx) · [Revisão](../review/scenarios/agents.md) · [Padrão de recuperação](../patterns/recovery.md)

## Catálogo de modelos

No [catálogo de modelos](../../../../apps/ui/src/chat/ModelCatalogPanel.tsx), os
filtros herdam a densidade de cabeçalho. No compositor, no guia e em Sessões, a
descrição ocupa uma linha e termina em reticências quando não cabe. As linhas
com descrição e favorito separado mantêm 44 px de altura mínima. Os níveis de
esforço usam Button com `role="radio"`, uma única parada de Tab e navegação por
setas. Quando a altura disponível junto ao compositor não comporta a lista, o
catálogo usa a área da janela e permite rolar o painel. A opção focada deve
ficar inteiramente visível.

Em [Catálogo com falhas](../../../../apps/ui/src/chat/ModelCatalogPanel.stories.tsx), o seletor
reúne as consultas que falharam em um aviso com os nomes dos agentes visíveis.
Indique uma vez se há opções anteriores. **Tentar de novo** repete as consultas
listadas e **Ver detalhes** reúne os diagnósticos. Em **Todos** e ao filtrar
por agente, mostre uma vez cada orientação distinta para as falhas visíveis
de modelos e de esforço.

## Guia e padrões de sessão

O [catálogo de preferências](../../../../apps/ui/src/settings/DefaultModelCatalog.tsx)
usa a busca, as linhas e os níveis de esforço do compositor.
O [seletor de agente](../../../../apps/ui/src/settings/SessionCatalog.tsx) agrupa os instalados
antes dos demais e ordena cada grupo pelo nome. Em painéis estreitos a lista
vira um menu. Ao selecionar um agente ausente, mostre apenas o estado de
detecção. Ofereça login quando o cliente exigir autenticação. Preserve o
padrão salvo até que o agente esteja pronto.
Na primeira detecção, mostre o carregamento até concluir a consulta. Ao
detectar novamente, mantenha a lista e o catálogo anteriores, com a seleção
bloqueada e o progresso no botão. Atualize os grupos juntos ao concluir.
Uma falha de detecção sinaliza apenas o agente afetado. Os agentes prontos
mantêm o catálogo e continuam selecionáveis.
O guia e Configurações → Sessões mostram o mesmo catálogo do agente escolhido
diretamente na página, sem estrelas ou filtro de favoritos. A área de modelos
usa o fundo do compositor no guia e o da página em Sessões, sem moldura
externa nos dois casos. Agentes ausentes têm
nome e marca em cinza, um sinal de menos e o estado no nome acessível.
Continuam selecionáveis para consultar o estado.
Quando a coluna ainda não tem dados, centralize o indicador na área livre
após 200 ms de espera. Preserve os dados disponíveis durante a atualização.
Na troca de modelo com esforço explícito, sinalize a consulta de compatibilidade
na coluna de esforço após o mesmo intervalo. Ao abrir o guia em Sessões,
mantenha a prévia visível ao fundo até o fechamento e descarte a prévia ao
voltar, mesmo se o agente ficou disponível no guia. Em Sessões, cada
coluna permite restaurar seu padrão quando a preferência foi modificada.
A seleção salva os padrões de novas sessões automaticamente. Mantenha a opção de seguir o padrão do provedor
mesmo quando o catálogo falhar. Na história Catálogo de preferências, alterne
entre Mini e Plain para conferir o retorno ao esforço padrão. Selecione
Pending para inspecionar o indicador na coluna de esforço.

## Seleção no compositor

O menu de modelos acompanha as bordas esquerda e direita do compositor, inclusive ao
redimensionar a conversa. Acima de 555 px, reserve 180 px para exibir
os nomes completos dos agentes. Até 555 px, use o menu de agentes.
Em conversas com mais de 555 px, a coluna Esforço
permanece visível e a lista de modelos mantém sua largura. Antes da seleção,
a coluna pede um modelo. Em conversas mais estreitas, o pedido aparece no
rodapé e a seção recolhe até a seleção. Para um modelo sem níveis, mostre
“Não disponível”.

Filtrar por outro agente descarta a escolha pendente e mantém a configuração
aplicada à conversa. Se o agente filtrado for o da conversa, o seletor volta
à configuração confirmada. Aplicar fica desabilitado até haver uma mudança.
Todos, Favoritos e a busca preservam a escolha. Ao selecionar outro modelo,
retire os níveis anteriores de imediato e indique a espera após 200 ms.
Uma resposta atrasada só pode atualizar as opções do seu modelo.

No aplicativo, cada agente fica disponível assim que confirma
a conta. Enquanto a detecção continua, a lista geral e os favoritos indicam
a espera e já permitem usar os resultados disponíveis.

## Identificação e assinaturas

- As cores dos provedores vêm de --provider-claude, --provider-opencode
  e --provider-copilot em [tokens.css](../../../../apps/ui/src/styles/tokens.css). O nome do
  agente acompanha a marca.

- O [rodapé de assinaturas](../../../../apps/ui/src/SubscriptionFooter.tsx) acompanha o ambiente dos agentes. Trocar de atividade no mesmo ambiente mantém os valores, as leituras em andamento e o prazo da [próxima consulta](#recuperação-das-assinaturas), mesmo se a pasta estiver indisponível. Use o destino atual sem detectar os agentes novamente. Cada distribuição WSL tem seu próprio ambiente. Interrompa as consultas ao desconectar e retome com uma leitura imediata ao reconectar.

## Recuperação das assinaturas

[Composições → Recuperação das assinaturas](../../../../apps/ui/src/settings/AgentSetup.stories.tsx) · [Como verificar](../review/scenarios/agents.md#recuperação-das-assinaturas)

Mantenha a orientação junto ao agente afetado no painel do rodapé. Zero é um
saldo válido. Mostre um valor anterior como **Desatualizado** somente quando o
serviço confirmar que ele pertence à mesma conta. Se a consulta falhar sem essa
confirmação, indique **Uso indisponível**. Diferencie esses casos de uma
consulta concluída sem assinatura identificada.

Consulte os provedores prontos ao concluir a detecção e a cada 60 segundos,
mesmo com o painel fechado. Pule apenas os provedores com leitura em
andamento. Mantenha os valores durante a consulta e use a hora informada
pelo serviço, inclusive para uma leitura anterior confirmada. No painel
aberto, preserve a ordem, o foco e a escolha entre uso e saldo restante.
A contagem de renovação avança a cada 30 segundos sem consultar os agentes.

Permita consultar de novo apenas o agente afetado. Preserve os demais
resultados e a atualização geral do painel. Quando faltar autenticação,
ofereça **Configurar agentes**. Se a própria busca de agentes falhar,
mostre **Detectar novamente** no painel. Ao trocar de ambiente, descarte
respostas tardias do anterior.

## Recuperação do guia inicial

[Composições → Recuperação do guia](../../../../apps/ui/src/settings/AgentSetup.stories.tsx) · [Como verificar](../review/scenarios/agents.md#recuperação-do-guia)

Mostre a falha de detecção perto de **Detectar novamente**. Mantenha
selecionáveis os agentes que já responderam. A seleção de um agente indisponível
abre a orientação para ele e preserva a preferência anterior até a confirmação
de disponibilidade.

Identifique no aviso a consulta de modelo ou esforço que falhou.
Preserve as escolhas salvas e ofereça uma nova consulta.
Mantenha a recuperação da gravação do idioma dentro do guia. Sem ambiente,
permita consultar novamente ou pular.

Se o guia fechar sem confirmação de que a pessoa pulou ou concluiu a
configuração, mostre a pendência na barra de título. Consulte o estado
salvo antes de repetir a gravação.

## Recuperação do modo de acesso

[Composições → Recuperação do acesso](../../../../apps/ui/src/settings/AgentSetup.stories.tsx) · [Como verificar](../review/scenarios/agents.md#recuperação-do-acesso)

Identifique no aviso o modo de aprovação afetado. Diferencie o modo solicitado
do padrão salvo para novas sessões. Se a leitura também falhar, deixe as opções
desmarcadas, bloqueie **Avançar** e ofereça **Verificar modo salvo**. Essa
consulta deve preservar o perfil sem efetuar outra gravação.

Quando a leitura confirmar o modo anterior, permita mantê-lo sem gravar
ou tentar aplicar a escolha após nova verificação. Se o perfil tiver
mudado, peça que a pessoa reveja as opções antes de aplicar outra mudança.
Se o agente ficar indisponível, ofereça o retorno à seleção de agente.

## Recuperação dos projetos do guia

Se o cadastro já foi confirmado, veja a [atualização do catálogo de projetos](projects.md#recuperação-do-catálogo).

[Composições → Recuperação dos projetos do guia](../../../../apps/ui/src/settings/AgentSetup.stories.tsx) · [Como verificar](../review/scenarios/agents.md#recuperação-dos-projetos-do-guia)

Diferencie a falha na consulta inicial do catálogo de uma lista vazia. Ofereça
uma nova consulta e a opção **Concluir sem projeto**. Mostre a recuperação do
seletor de pastas no formulário e a falha de leitura das branches na linha da
pasta afetada. Preserve as outras pastas e as escolhas de branch.

Quando a resposta de cadastro se perder, verifique o catálogo antes de
repetir a operação. Mantenha os projetos confirmados fora das próximas
tentativas. Se a atualização da lista falhar após o cadastro, ofereça
uma nova consulta pelo aviso do formulário. Aguarde a confirmação de todas
as pastas cadastradas antes de encerrar. Se faltar apenas confirmar o
encerramento do guia, use o aviso da barra de título.

## Recuperação dos agentes

[Composições → Recuperação dos agentes](../../../../apps/ui/src/settings/AgentSetup.stories.tsx) · [Como verificar](../review/scenarios/agents.md#recuperação-dos-agentes)

Diferencie ausência de clientes, detecção incompleta e autenticação pendente.
Mantenha os agentes disponíveis na lista e ofereça **Detectar novamente**. Quem
estiver sem agente pode continuar e configurar o acesso depois.

Se o login já estiver em andamento em outra conexão, identifique o agente
afetado e ofereça a consulta do estado. Preserve a autenticação da outra
conexão. Se faltar a resposta ao iniciar um login, consulte o estado antes
de tentar de novo. Retome somente o login da própria conexão. Quando a
consulta confirmar que não há login ativo, permita nova tentativa explícita.
Mantenha credenciais e conteúdo do terminal fora do diagnóstico.

## Recuperação do login

[Composições → Recuperação do login](../../../../apps/ui/src/settings/AgentSetup.stories.tsx) · [Como verificar](../review/scenarios/agents.md#recuperação-do-login)

Mostre o aviso sobre o diálogo de autenticação. Pause a entrada se a leitura
falhar ou se o envio ficar sem confirmação. Ao retomar, consulte o estado da
última entrada. Continue do último ponto de leitura válido. Se o serviço recusar
essa posição, recarregue a saída disponível desde o início. Nunca reenvie
automaticamente texto digitado. Exclua do diagnóstico a entrada, a saída e os
identificadores da autenticação.

Ao cancelar ou pressionar Escape, aguarde a confirmação do encerramento.
Se a resposta se perder, verifique se o mesmo login continua ativo antes
de oferecer outra tentativa de fechamento. Preserve qualquer login de
outra conexão. Quando o cliente terminar sem autenticar, permita fechar o
terminal e iniciar outro login pela ação do agente.
