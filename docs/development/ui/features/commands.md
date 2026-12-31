# Controles da sessão e comandos

Este contrato cobre modo de acesso, modelo da sessão, pedidos, status, skills e MCP.

[Implementação](../../../../apps/ui/src/chat/Composer.tsx) · [Histórias](../../../../apps/ui/src/chat/AgentPanels.stories.tsx) · [Revisão](../review/scenarios/commands.md) · [Padrão de recuperação](../patterns/recovery.md)

## Painéis do compositor

Os
[painéis dos agentes](../../../../apps/ui/src/chat/ComposerCommands.stories.tsx)
`/mcp`, `/skills` e `/status` acompanham as duas bordas do compositor até o
limite de 800 px. Consulte a [matriz por agente](../../agent-commands.md) para
as ações disponíveis. Um atalho local exato, inclusive um alias como `/usage`,
recebe o destaque inicial antes de comandos mais longos. As setas permitem
escolher outra opção. O atalho `/model` abre o seletor do compositor em todos os
agentes. Ao atualizar um painel, preserve o foco no botão e bloqueie novas
ativações até a resposta. Mantenha as ações MCP disponíveis na tela durante a
consulta, desabilitadas até confirmar o novo catálogo. Em MCP, diferencie
configuração local de conexão confirmada. No Copilot, mostre as ações de inserir
comandos MCP somente quando a sessão anunciar `mcp`. A lista de servidores
configurados continua disponível sem o comando. Ao reconectar o Codex,
recarregue os servidores e descarte links de login e resultados de ferramentas
da conexão anterior. A altura disponível vem da conversa. Até 32 rem de altura,
o cabeçalho omite a descrição e a lista permanece ao lado dos detalhes. Acima
disso, em conversas de até 38 rem de largura, a lista fica acima dos detalhes e
ocupa no máximo 45% da área compartilhada. Cada região rola separadamente. Em
`/status`, as seções ficam em uma coluna até 38 rem.

Confira a
[troca de agente e as respostas](../../../../apps/ui/src/chat/Composer.stories.tsx)
e o [catálogo](agents.md).

## Recuperação do modo da sessão

[Composições → Recuperação do modo](../../../../apps/ui/src/chat/Composer.stories.tsx) · [Como verificar](../review/scenarios/commands.md#recuperação-do-modo)

Mostre o acesso vigente no compositor. Durante um turno, indique separadamente a
escolha para o próximo. Permita cancelar o agendamento. Uma troca agendada não
altera as permissões do turno em curso.

Se a troca for recusada, informe qual modo continua ativo e permita
revisar a escolha. Se faltar confirmação, ofereça a verificação do
resultado sem reaplicar a mudança. Preserve a mensagem digitada e
mantenha o conteúdo do rascunho fora dos detalhes. Ao detectar argumentos
inválidos de um comando de painel, permita revisar o texto no compositor.

## Recuperação do modelo da sessão

[Composições → Recuperação do modelo](../../../../apps/ui/src/chat/Composer.stories.tsx) · [Como verificar](../review/scenarios/commands.md#recuperação-do-modelo)

Sinalize a falha de consulta na lista do agente afetado. Identifique os dados
anteriores e mantenha acessíveis os outros agentes. Se a consulta de esforço
falhar, ofereça nova leitura na coluna correspondente. Mudar para o padrão do
agente exige uma escolha explícita.

Mostre o aviso de favoritos acima das estrelas. Se o armazenamento
contiver dados inválidos, preserve-os e permita consultar todos os
modelos. Ao reiniciar a lista por escolha da pessoa, confirme a cópia
local dos dados originais antes de salvar a lista vazia. Após falha de
gravação, releia os favoritos sem repetir a alteração.

No aviso do seletor, permita revisar uma configuração recusada ou
alterada em outra janela. Uma verificação de resultado incerto deve
consultar a escolha efetiva sem repetir a gravação. Mantenha o acesso
a essa verificação pelo compositor após fechar o seletor. Se o problema
estiver na configuração inicial, ofereça ali uma nova consulta ou a
abertura do seletor.

## Recuperação da troca de agente

[Composições → Recuperação da troca](../../../../apps/ui/src/chat/Composer.stories.tsx) · [Como verificar](../review/scenarios/commands.md#recuperação-da-troca)

Indique na revisão a origem, o destino e a escolha entre resumo e histórico.
Mostre a falha de preparação ou de cancelamento na camada do seletor. Se o
seletor já estiver fechado, mantenha o aviso na área de trabalho. A verificação
da prévia deve consultar a tentativa original sem confirmar ou enviar o
contexto.

Se o resumo falhar ou o histórico exceder o limite do destino,
permita revisar outro método ou agente antes de confirmar. Se a
entrega continuar incerta, mantenha a troca bloqueada e ofereça
verificação no destino sem reenvio. Se o destino recusar a retomada,
permita revisar uma conversa nova antes de autorizar outra transferência.
Omita o contexto da conversa e a resposta bruta do provedor nos detalhes.

## Recuperação de aprovações

[Composições → Recuperação de aprovações](../../../../apps/ui/src/chat/Composer.stories.tsx) · [Como verificar](../review/scenarios/commands.md#recuperação-de-aprovações)

Mostre o aviso junto ao pedido na conversa ou na aba do subagente. Enquanto a
decisão estiver sem confirmação, impeça nova resposta ao mesmo pedido. Mantenha
o aviso acessível na área de solicitações mesmo se o cartão sair da lista.

Verificar deve consultar a tentativa original. Se o pedido continuar
ativo, permita revisar a ação e a justificativa antes de uma nova decisão.
Se o pedido expirar, desaparecer ou já tiver resposta, permita dispensar
o aviso. Omita o comando, a decisão, a justificativa e os identificadores
nos detalhes do erro.

## Recuperação de perguntas

[Composições → Recuperação de perguntas](../../../../apps/ui/src/chat/Composer.stories.tsx) · [Como verificar](../review/scenarios/commands.md#recuperação-de-perguntas)

Avise no cartão quando faltar uma resposta obrigatória. Preserve as opções
marcadas e o texto livre por conversa e pedido. Se uma resposta imediata por
dígito falhar, mantenha a opção selecionada para revisão antes de permitir outro
envio.

Se faltar confirmação, permita apenas consultar a resposta original.
Ao expirar o pedido ou chegar uma resposta concorrente, encerre a
possibilidade de responder àquele cartão. Preserve o rascunho local
em modo de leitura para cópia antes de dispensar o aviso. Omita
enunciados, alternativas e texto digitado nos detalhes do erro.

## Recuperação do status

[Composições → Recuperação do status](../../../../apps/ui/src/chat/AgentPanels.stories.tsx) · [Como verificar](../review/scenarios/commands.md#recuperação-do-status)

Mostre os avisos na seção afetada de `/status`. Uma falha ao obter a conta deve
preservar os demais dados válidos da sessão. Na seção de uso, diferencie uma
leitura sem cotas, dados anteriores identificados pelo serviço e uma falha de
consulta. Não reapresente a identidade ou o saldo anterior após perder a
conexão.

Repita apenas a consulta afetada. Se a cópia do diagnóstico falhar,
ofereça nova tentativa no rodapé. Mantenha caminhos, credenciais e
identificadores da sessão fora do diagnóstico. Ao fechar o painel,
devolva o foco ao compositor.

## Recuperação de habilidades

[Composições → Recuperação de habilidades](../../../../apps/ui/src/chat/AgentPanels.stories.tsx) · [Como verificar](../review/scenarios/commands.md#recuperação-de-habilidades)

Mostre a falha de consulta junto ao catálogo de `/skills`. Diferencie filtro sem
resultados, leitura incompleta e restrição de comandos pelo modo de acesso.
Preserve o filtro ao repetir a consulta. Em uma leitura parcial, mantenha os
itens válidos disponíveis. Se a atualização falhar e a lista anterior continuar
visível, sinalize a desatualização e bloqueie a inserção e a cópia. Retire a
lista se a resposta for inválida ou o agente mudar.

Se a cópia do caminho falhar, mantenha a seleção e ofereça nova tentativa.
Os detalhes do erro devem omitir o caminho. Inserir uma habilidade deve
voltar ao compositor sem enviar a mensagem.

## Recuperação do catálogo MCP

[Composições → Recuperação do catálogo MCP](../../../../apps/ui/src/chat/AgentPanels.stories.tsx) · [Como verificar](../review/scenarios/commands.md#recuperação-do-catálogo-mcp)

Apresente falhas da consulta ou leituras incompletas no topo de `/mcp`. Se a
conexão falhar, identifique a lista anterior e preserve a seleção sem permitir
ações nos dados desatualizados. Limpe os dados se o contexto da conexão for
inválido.

Nos detalhes do servidor, diferencie falha de conexão, cancelamento
e estado desconhecido. Ofereça nova leitura e detalhes sem mensagens
brutas do servidor. Identifique também servidores desativados, ainda
não iniciados ou com autenticação pendente. Uma leitura apenas do perfil
não comprova a conexão. Após falha de recarga, verificar deve consultar
a lista sem repetir a recarga.

## Recuperação do login MCP

[Composições → Recuperação do login MCP](../../../../apps/ui/src/chat/AgentPanels.stories.tsx) · [Como verificar](../review/scenarios/commands.md#recuperação-do-login-mcp)

Mostre a falha de autorização junto ao servidor selecionado. Ofereça o endereço
de autorização apenas na conexão de origem, com HTTPS ou HTTP local. Remova o
link quando a conexão mudar. Confira a identidade do servidor antes de aceitar a
confirmação.

Em **Configuração**, diferencie uma alteração recusada, uma confirmação
pendente e uma falha de recarga após gravar. Verificar deve consultar o
catálogo sem repetir a alteração. Em **Recursos**, mostre o aviso junto
ao recurso afetado e permita repetir apenas a leitura. O diagnóstico
deve omitir endereços, caminhos e conteúdo dos recursos.

## Recuperação da ferramenta MCP

[Composições → Recuperação da ferramenta MCP](../../../../apps/ui/src/chat/AgentPanels.stories.tsx) · [Como verificar](../review/scenarios/commands.md#recuperação-da-ferramenta-mcp)

Restrinja a execução a ferramentas de leitura em servidores que permitem a ação.
Se os argumentos não formarem um objeto JSON válido, indique a correção junto ao
campo e mantenha o texto disponível. Confira também as restrições do esquema
publicado antes da execução.

Se a leitura falhar, identifique a ferramenta no aviso. Direcione o
foco para Revisar na falha correspondente. Ao revisar, expanda a
ferramenta se necessário e foque o campo de argumentos. Preserve
os argumentos por servidor e ferramenta ao trocar de seção no painel.
Revisar não deve executar a leitura. Retire o resultado antigo ao editar
ou após uma falha. Descarte respostas de outra conexão. Omita argumentos,
resultados e erros brutos do servidor no diagnóstico.
