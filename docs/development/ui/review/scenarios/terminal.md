# Revisão de terminal

Use os cenários afetados por mudanças em processos, entradas, cópia e revisão de
comandos. Veja o [contrato da área](../../features/terminal.md) e as
[condições de revisão](../environments.md#cenários-de-recuperação).

## Recuperação de terminais

`node --test apps/desktop/test/terminal-list-recovery.mjs`

Recuse a consulta inicial e a atualização de uma lista conhecida. Interrompa a
resposta da criação e confira se existe um único terminal. Corrija um nome
recusado. Simule a recusa do encerramento e a perda de resposta após um novo
pedido. Confira a aba antes e depois de confirmar o fim do processo e reabra o
aplicativo.

## Recuperação do terminal

`node --test apps/desktop/test/terminal-view-recovery.mjs`

Interrompa a leitura e confira a retomada do mesmo processo. Teste uma posição
inválida, a recusa do ajuste de tamanho e uma falha de cópia com texto
selecionado. Confira se verificar a entrega de uma tecla preserva a sessão sem
reenviar a entrada. Revise um comando recusado, confira os detalhes e verifique o
comportamento após encerrar o processo.

## Recuperação da revisão de comando

`node --test apps/desktop/test/terminal-review-recovery.mjs`

Recuse a criação do terminal pelo bloco da conversa. Consuma a revisão em outra
operação e confira a edição local ao trocar de aba. Envie somente espaços e
confira a ausência de chamada ao serviço. Recuse um envio válido, depois
interrompa a confirmação. Verifique a entrega sem repetir o comando e reabra o
aplicativo mantendo o serviço.
