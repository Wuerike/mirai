# Revisão de conversa e compositor

Use os cenários afetados por mudanças em histórico, conteúdo rico, fila, anexos
e edição de mensagens. Veja o [contrato da área](../../features/chat.md) e as
[condições de revisão](../environments.md#cenários-de-recuperação).

## Recuperação do histórico da conversa

`node --test apps/desktop/test/conversation-recovery.mjs`

Recupere a detecção de agentes e digite um rascunho. Recuse o pedido de acesso ao
histórico. Interrompa o pedido seguinte e a consulta. Verifique a permissão quando
a conexão voltar. Autorize a leitura e simule perda da resposta após a gravação.
Confira a permissão e o rascunho após reiniciar. Confirme que nenhuma mensagem foi
enviada.

## Histórico na reconexão

Abra **Composições → Reconexão → Histórico**.

`node --test apps/desktop/test/reconnect-recovery.mjs`

Simule histórico indisponível, recuse a criação de outra sessão e tente
reconectar. Troque a causa para login necessário. Confira as ações e os detalhes.
Recuse a abertura do login e simule perda da confirmação de reconexão. Verifique
se a consulta preserva o rascunho e confira a conversa ao reiniciar.

## Recuperação do histórico de mensagens

`node --test apps/desktop/test/timeline-recovery.mjs`

Compare interrupção, falha e limite de uso. Confira em `npm run test:file-editor`
que o turno concluído dispensa aviso mesmo com evento repetido. Confira o rascunho
ao voltar ao compositor. Recuse a cópia de uma mensagem e repita a ação. Compare
com uma falha de envio. Interrompa a abertura de arquivo na resposta e na linha de
uma ferramenta. Confira a retomada e o histórico ao reiniciar.

## Recuperação do conteúdo rico

`node --test apps/desktop/test/rich-content-recovery.mjs`

Compare um diagrama inválido com um válido. Recuse a consulta das linguagens e a
cópia do bloco. Confira as ações do terminal após a recuperação. Simule perda de
resposta da abertura para revisão e verifique se recuperar o terminal mantém o
comando sem executar. Repita o teste com a execução de `printf` no terminal
descartável. Confira a saída e a quantidade de pedidos. Recuse o acesso a um
arquivo citado e confira a nova abertura.

## Recuperação de detalhes das ferramentas

`node --test apps/desktop/test/tool-details-recovery.mjs`

Compare falha e interrupção da ferramenta. Recuse a consulta da saída e simule uma
resposta inválida antes de recuperar. Confira o trecho preservado. Recuse a
abertura de um arquivo citado e o cálculo do diff. Recupere a comparação e confira
o aviso de trecho sem posição. Reabra a conversa e confira o resultado da execução
original.

## Recuperação de subagentes

`node --test apps/desktop/test/subagent-recovery.mjs`

Compare as tarefas concluídas, interrompidas, com falha e sem conclusão. Confira a
tarefa sem vínculo na lateral e a delegação no histórico. Abra uma aba cuja tarefa
esteja indisponível. Confira o diagnóstico e volte à conversa de origem. Verifique
o rascunho e o histórico após reiniciar.

## Conversa

Envie várias mensagens até o histórico rolar.

Envie um texto longo. Confira o campo vazio durante o envio e a volta do texto na
primeira recusa. Envie de novo e comece outro rascunho antes da confirmação.
Confira se a edição permanece e se a mensagem continua visível entre o fim de
**Enviando** e a resposta. No Electron, atrase o histórico da primeira mensagem
até depois do recibo. Confira se a mesma mensagem permanece uma única vez, sem
voltar à tela de comandos, até o agente começar a trabalhar.

## Edição de rascunhos longos

`node --test --test-name-pattern Shift apps/desktop/test/composer-commands.mjs`

Em **Composições → Rascunho longo**, pressione Shift+Enter no fim da linha
19 e depois no fim do item 20. Confira a linha vazia e a continuação da
lista sem salto de rolagem. Digite na nova linha e confira o alinhamento
do cursor. Repita no fim do rascunho e confirme que a última linha aparece.
O exemplo permite editar com o envio desativado.

## Recuperação do compositor

`node --test apps/desktop/test/composer-recovery.mjs`

Recuse a gravação do rascunho e recupere o texto. Recuse o envio e depois
interrompa a consulta de confirmação. Verifique o recibo após uma resposta
perdida. Confira a quantidade de mensagens aceitas. Recuse a interrupção do turno,
retome a consulta e confira a mensagem e o rascunho ao reabrir a conversa.

## Recuperação de anexos

`node --test apps/desktop/test/attachment-recovery.mjs`

Cole e arraste imagens com um rascunho preenchido. Compare formato incompatível,
limites por arquivo e por mensagem e imagem ilegível. Recuse o envio e confira o
texto e as imagens aceitas. Após enviar, recuse a leitura da miniatura e simule
uma imagem inválida. Recupere a imagem e confira a mensagem ao reiniciar.

## Recuperação de sugestões

`node --test apps/desktop/test/mention-recovery.mjs`

Recuse a consulta de projetos, terminais e arquivos. Compare uma lista parcial com
uma consulta concluída sem correspondências. Use F6 e confira o retorno ao campo.
Troque o contexto do agente ao consultar comandos e confira se a resposta antiga é
descartada. Verifique a inserção da sugestão e o rascunho ao reiniciar.

## Recuperação da fila

`node --test apps/desktop/test/queue-recovery.mjs`

Remova um item enquanto o texto está em edição. Confira se o texto fica disponível
para cópia e se o próximo item permanece intacto. Recuse uma edição, o envio
imediato, a remoção e a retomada da fila. Interrompa a confirmação de uma operação
e verifique o resultado sem repeti-la. Confira a ordem e o histórico ao reabrir a
conversa.

## Reconexão da sessão

Em **Composições → Reconexão**, confira Histórico, Login, Inicialização e Falha
em português e inglês, com 320 e 1440 px de largura e em alto contraste.
Use Tab e Enter para abrir os detalhes e acessar as ações. Confira se o
texto quebra sem ocultar os botões. Execute
`node --test apps/desktop/test/composer-commands.mjs` após o build.
Na janela mínima, acompanhe a mudança de causa entre tentativas e confira
se o aviso some e o rascunho permanece ao reconectar.
