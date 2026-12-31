# Revisão de agentes e modelos

Use os cenários afetados por mudanças em guia inicial, autenticação, seleção de
modelo, esforço e assinaturas. Veja o
[contrato da área](../../features/agents.md) e as
[condições de revisão](../environments.md#cenários-de-recuperação).

## Catálogo e esforço

Em [Catálogo](../../../../../apps/ui/src/chat/ModelCatalogPanel.stories.tsx), pesquise Mini e escolha um
nível de esforço durante a detecção. O nome do modelo aparece na linha
selecionada, sem se repetir no painel de esforço. Ao concluir a detecção,
a busca, o filtro e a escolha continuam ativos. Limpe a busca e filtre por
OpenCode. Escolha Plain e depois Fast para conferir os estados sem níveis
e com níveis de esforço.

Em **Ações → Catálogo**, conclua a detecção e confira os cinco nomes completos
na lateral em 800 e 556 px de conversa. Em 555 e 320 px, abra o menu de agentes.

Ao revisar o catálogo de modelos, compare o compositor, a configuração inicial e
os ajustes de sessão. Confira se descrições longas ocupam uma linha com
reticências e se o texto completo aparece ao passar o ponteiro. Pesquise e
altere o esforço pelas setas. Verifique os favoritos no compositor. No guia e
nos ajustes, confira a busca sem estrelas e a seleção direta na página. Confira
as três etapas do guia, a ordem alfabética em cada grupo de agentes e a troca da
lista pelo menu em largura reduzida. Abra o guia em Sessões e troque de agente e
modelo. Confira a altura estável do seletor, a ausência de moldura e a
atualização do fundo só ao fechar. Compare respostas imediatas e demoradas de
modelos e esforço. O indicador deve aparecer centralizado apenas quando a coluna
sem dados esperar 200 ms. Em **Catálogo com falhas**, confira um único aviso
para os quatro agentes em **Todos**, com uma orientação de login e outra de
permissão. Abra os detalhes, filtre por Codex e repita a consulta. Volte a
**Todos** e confira que o Codex e a orientação de login saíram do aviso. Repita
as consultas restantes e confira que o aviso desaparece sem alterar a seleção.
Com um agente que exige login, provoque falhas nas consultas de modelos e de
esforço. Confira que o aviso único orienta a entrar na conta uma vez. Se o
esforço falhar por falta de permissão, confira as duas orientações. Em uma
atividade de teste, mova a pasta temporariamente e reabra o seletor. Escolha um
modelo e um nível de esforço e clique em Aplicar. Confira que Rascunhos continua
indisponível e que o envio fica bloqueado. Restaure a pasta original e confirme
que a listagem de arquivos e o envio voltam a funcionar. No OpenCode, selecione
Enhanced com esforço alto e atrase a consulta de Plain. Confira a espera e o
retorno ao esforço padrão após a resposta. Em alto contraste com movimento
reduzido, confira a abertura do indicador e o sinal de menos dos agentes
ausentes na lista e no menu. Abra o guia com uma prévia de agente ausente em
Sessões. Detecte esse agente no guia e salve outro modelo do agente original.
Feche e reabra o guia para confirmar que a prévia não substituiu a escolha.
Selecione um agente ausente em cinza e confira se o padrão foi preservado e se o
painel informa a ausência sem oferecer instalação. Confira o login de um cliente
detectado e a nova detecção após uma instalação externa. Atrase dois agentes na
primeira detecção e na repetição. Confira o carregamento inicial e, na
repetição, a ordem estável até a última resposta. Simule uma falha de outro
agente após o Codex ficar pronto. Confira se o catálogo continua acessível e se
o aviso aparece no agente que falhou. Nos ajustes, restaure agente, modelo e
esforço. Confira a persistência dos padrões ao reabrir e o descarte de uma
escolha pendente no compositor com Escape.

## Recuperação das assinaturas

Compare saldo zero, uso desatualizado, consulta indisponível e autenticação
pendente. Execute
`node --test apps/desktop/test/usage-recovery.mjs` em sessão gráfica isolada.
Repita a consulta de um agente, confira os valores dos demais e verifique o
retorno do foco ao sair dos detalhes e ao fechar o painel.

Na mesma história, mantenha o painel fechado por um minuto. Confira o alerta
quando Claude Code passar de 79% para 81%. Recarregue, abra o painel, selecione o
saldo restante e deixe o foco em **Tentar de novo** do Codex. Aos 30 segundos,
confira a contagem de renovação. Aos 60, confira a nova leitura, a ordem dos
provedores e o foco em **Atualizar** do Codex. No Electron, use o relógio simulado
do teste para conferir a troca de atividade aos 45 segundos, a leitura manual
pendente, a troca de conta e o descarte de respostas ao trocar de distribuição
WSL. Confira que a reconexão inicia um único ciclo.

## Recuperação do guia

Simule uma falha na consulta de esforço. Confira as opções depois de repetir a
consulta. Para detecção e catálogo, execute
`node --test apps/desktop/test/guide-agent-recovery.mjs` em uma sessão gráfica
isolada. Confira se um agente pronto pode ser escolhido enquanto outro falha.
Recuse a gravação do idioma e confira a nova tentativa na mesma etapa. Recuse a
gravação ao pular o guia. Ao concluir, simule a perda da resposta depois de
gravar. Recupere pela barra de título e reinicie para conferir os dois
resultados.

## Recuperação do acesso

`node --test apps/desktop/test/guide-access-recovery.mjs`

Recuse a troca de **Pedir aprovação** para **Acesso total** e compare a tela com o
modo gravado no perfil de teste. Ao voltar para **Pedir aprovação**, simule perda
da resposta e recusa da consulta. Verifique se a nova leitura libera o avanço sem
repetir a gravação e confira a escolha depois de reiniciar.

## Recuperação dos projetos do guia

`node --test apps/desktop/test/guide-project-recovery.mjs`

Recuse a consulta inicial, a seleção de pastas e a leitura de branches. Depois,
simule perda da resposta de cadastro e recuse a consulta de confirmação. Confira
se o projeto aparece uma única vez após a recuperação. Recuse o encerramento do
guia ao concluir e ao pular. Verifique os dois resultados depois de reiniciar.

## Recuperação dos agentes

`node --test apps/desktop/test/agent-setup-recovery.mjs`

Compare a lista sem agentes com uma falha de detecção parcial. Mantenha o login de
teste ativo em outra conexão e tente entrar pelo diálogo. Recuse a consulta de
estado e confira se a tentativa original continua protegida. Libere o login e
verifique a recuperação ao reiniciar.

## Recuperação do login

`node --test apps/desktop/test/agent-login-recovery.mjs`

Use somente o cliente de teste e uma entrada fictícia. Interrompa a leitura e
simule a perda da resposta após o envio. Confira a retomada sem repetir o texto.
Recuse o encerramento, confira a consulta do estado e teste uma nova autenticação
depois de cancelar.
