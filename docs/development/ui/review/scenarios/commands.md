# Revisão de controles da sessão e comandos

Use os cenários afetados por mudanças em modo de acesso, modelo da sessão,
pedidos, status, skills e MCP. Veja o
[contrato da área](../../features/commands.md) e as
[condições de revisão](../environments.md#cenários-de-recuperação).

## Comandos locais

`node --test apps/desktop/test/composer-commands.mjs`

Em **Composições → Comandos → Comandos**, digite `/mcp`, `/skills` e `/status`
e pressione Enter. Com o painel aberto, redimensione a conversa pelos dois
lados de 532 px de largura e 448 px de altura. Compare as bordas com o
compositor em 800 px e na janela mínima do Electron (500 × 480 px).
Confira título, fechamento, rolagem até a última ação e foco após Escape.
Filtre e selecione uma skill, use Tab nos argumentos MCP e atualize o status.
Com resposta demorada, acione Atualizar pelo teclado e confira se o foco
permanece no botão. No Copilot, confira se as ações de inserção permanecem
visíveis e desabilitadas durante a consulta. Em 320 px, confira o rótulo
Atualizar em uma linha.
No teste do Electron, inicie o login MCP simulado e reconecte o Codex com
o painel aberto. Volte ao mesmo servidor e confira se o link antigo sumiu.
Repita nas variantes dos demais agentes conforme a [matriz](../../../agent-commands.md).
Confira o filtro Só skills quando disponível, a inserção sem envio, o seletor
de modelo com `/model` nos cinco agentes e o aviso do OpenCode em Pedir aprovação.
Feche o seletor com Escape e reabra imediatamente com `/model`. A digitação
deve ir para a busca do seletor em todas as tentativas.
Em `/mcp`, alterne servidores, confira Configurado e Desativado e teste a
inserção de `/mcp show` no Copilot sem enviar a mensagem. Em **Copilot sem
comando MCP**, confirme que a lista de servidores e Atualizar continuam
disponíveis e que as ações de inserir `/mcp list` e `/mcp show` estão ausentes.

Em **Composições → Comandos**, no Claude, digite `/usage` e pressione Enter.
Confira o status, feche com Escape e repita com seta para baixo e Enter. Confira
a inserção de `/usage-report` sem envio.

## Recuperação do modo

`node --test apps/desktop/test/session-mode-recovery.mjs`

Recuse a troca para pedir aprovação e confira o modo vigente. Interrompa a
consulta do resultado e retome a verificação sem solicitar outra troca. Durante um
turno, confira o modo atual e o do próximo turno. Cancele o agendamento. Teste
`/status` com argumentos e confira se a revisão mantém o texto. Verifique a sessão
ao reabrir.

## Recuperação do modelo

`node --test apps/desktop/test/model-recovery.mjs`

Simule JSON inválido. Reinicie a lista e confira a cópia local dos dados
originais. Recuse a gravação de favoritos. Confira filtro e estrelas ao reabrir.
Recuse as consultas de modelo e de esforço e confira a escolha anterior. Recuse a
aplicação e interrompa a confirmação de uma troca. Verifique o resultado sem
reaplicar e compare o modelo efetivo antes e depois de reiniciar.

## Recuperação da troca

`node --test apps/desktop/test/handoff-recovery.mjs`

Recuse a preparação e o cancelamento da prévia. Confira a origem e o destino ao
abrir nova revisão. Interrompa a confirmação, simule falha do resumo e histórico
extenso. Recuse uma consulta de entrega, reabra a conversa e confira o recibo sem
reenviar o contexto. Recuse a retomada e revise uma nova conversa sem autorizar a
troca.

## Recuperação de aprovações

`node --test apps/desktop/test/approval-recovery.mjs`

Recuse o registro de uma negativa e confira a justificativa ao revisar. Interrompa
a consulta do resultado. Faça outro pedido expirar durante a confirmação e
verifique se a aprovação fica indisponível. Simule a perda da resposta após
aprovar e confira o recibo ao reabrir.

## Recuperação de perguntas

`node --test apps/desktop/test/question-recovery.mjs`

Combine opções e texto livre. Troque de sessão e confira a edição ao retornar.
Recuse uma resposta por dígito e confira a marcação ao revisar. Faça outro pedido
expirar durante o envio. Simule uma resposta concorrente e perda de confirmação.
Confira o recibo ao reabrir, sem repetir o envio.

## Recuperação do status

`node --test apps/desktop/test/status-recovery.mjs`

Recuse a leitura da sessão e depois apenas a da conta. Confira as cotas quando a
sessão falhar e os dados da sessão quando o uso falhar. Compare dados anteriores,
ausência de cotas e resposta inválida. Recuse a cópia e repita a ação. Confira o
foco ao sair com Escape.

## Recuperação de habilidades

`node --test apps/desktop/test/skills-recovery.mjs`

Compare a recusa do catálogo com uma busca sem correspondência e a restrição do
OpenCode no modo de aprovação. Simule leitura parcial e resposta inválida no
Codex. Recuse a cópia de caminho e repita a ação. Insira uma habilidade pelo
teclado e confira o rascunho ao reabrir.

## Recuperação do catálogo MCP

`node --test apps/desktop/test/mcp-recovery.mjs`

Compare falha na leitura, configuração apenas do perfil e lista vazia. Selecione
um servidor com falha, um desativado e um ainda não iniciado. Interrompa a
atualização, confira as ações bloqueadas na lista anterior e verifique o resultado
sem repetir a recarga.

## Recuperação do login MCP

`node --test apps/desktop/test/mcp-login-recovery.mjs`

Recuse a autenticação e gere um link de teste. Reconecte antes de concluir e
confira se o endereço antigo desaparece. Repita a leitura de um recurso após uma
recusa. Interrompa a confirmação da alteração do servidor e confira o estado
efetivo sem repetir a gravação.

## Recuperação da ferramenta MCP

`node --test apps/desktop/test/mcp-tools-recovery.mjs`

Use JSON incompleto e uma lista no lugar de um objeto. Confira se ambos impedem o
envio. Recuse uma leitura, recolha a ferramenta e revise os argumentos. Provoque
falhas em duas ferramentas. Confira os nomes nos avisos, o foco em Revisar na
segunda falha e o retorno ao campo correto com os argumentos intactos, sem nova
execução. Simule uma resposta de erro e uma resposta inválida. Edite os argumentos
após uma leitura válida e confira se o resultado anterior desaparece. Confirme que
uma ferramenta de escrita não oferece botão de execução.
