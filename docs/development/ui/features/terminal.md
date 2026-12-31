# Terminal

Este contrato cobre processos, entradas, cópia e revisão de comandos.

[Implementação](../../../../apps/ui/src/worktrees/TerminalView.tsx) · [Histórias](../../../../apps/ui/src/worktrees/Terminal.stories.tsx) · [Revisão](../review/scenarios/terminal.md) · [Padrão de recuperação](../patterns/recovery.md)

Confira a [evidência de entrega](../../operation-confirmation.md) antes de liberar outra entrada.

## Recuperação de terminais

[Composições → Recuperação de terminais](../../../../apps/ui/src/worktrees/Terminal.stories.tsx) · [Como verificar](../review/scenarios/terminal.md#recuperação-de-terminais)

Vincule o aviso de consulta à atividade. Se uma atualização falhar, exiba a
lista anterior como desatualizada e suspenda as ações até a nova leitura. Se a
criação perder a confirmação, confira o recibo e a presença do terminal na lista
antes de iniciar outro processo.

Identifique o terminal nos avisos de nome e encerramento. Ao
encerrar, verifique o estado do processo antes de fechar a aba. Se o
processo continuar ativo, peça revisão antes de outro pedido. Se ele
estiver terminando ou a consulta falhar, permita verificar o estado
sem repetir o encerramento.

## Recuperação do terminal

[Composições → Recuperação do terminal](../../../../apps/ui/src/worktrees/Terminal.stories.tsx) · [Como verificar](../review/scenarios/terminal.md#recuperação-do-terminal)

Mantenha a falha e as ações no painel de avisos, com o nome da aba. Se a leitura
parar, confira o processo antes de retomar a saída. Preserve a posição da
leitura quando possível. Se a posição for inválida, recarregue a saída
disponível e sinalize eventual perda de histórico. Suspenda a entrada se o
processo estiver encerrando ou já tiver terminado.

Confira a entrega de teclas e comandos pelo identificador da operação.
Evite reenvios automáticos e preserve a revisão pendente. Uma falha de
cópia deve manter a seleção. Ao repetir o ajuste de tamanho, use as
dimensões atuais da aba. Omita comandos e saída do diagnóstico.

## Recuperação da revisão de comando

[Composições → Recuperação da revisão de comando](../../../../apps/ui/src/worktrees/Terminal.stories.tsx) · [Como verificar](../review/scenarios/terminal.md#recuperação-da-revisão-de-comando)

Mostre a falha ao criar o terminal no aviso da conversa. No terminal, apresente
o problema de envio sem deslocar o conteúdo. Recuse texto vazio ou com
caracteres de controle indevidos antes de enviar. Se a revisão ainda estiver
disponível após a recusa, devolva o foco ao campo para corrigir o texto. Exija
nova confirmação com Enter.

Se o resultado for incerto, verifique a entrega sem reenviar o comando.
Preserve a edição ao trocar de aba. Se a revisão já tiver sido usada
por outra operação, mantenha o texto somente para leitura até dispensar
o aviso. Permita copiar a edição e evite atribuir a entrega ao pedido
local sem o recibo correspondente. Omita o comando nos detalhes.
