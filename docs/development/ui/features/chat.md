# Conversa e compositor

Este contrato cobre histórico, conteúdo rico, fila, anexos e edição de mensagens.

[Implementação](../../../../apps/ui/src/chat/Conversation.tsx) · [Histórias](../../../../apps/ui/src/chat/Conversation.stories.tsx) · [Revisão](../review/scenarios/chat.md) · [Padrão de recuperação](../patterns/recovery.md)

## Barra do compositor

A barra do [compositor](../../../../apps/ui/src/chat/Composer.tsx) mantém uma
linha. O modelo pode receber reticências. O nome acessível e o título preservam
a seleção. À direita ficam acesso, contexto da sessão quando disponível e envio
ou interrupção. Até 700 px de conversa, a marca substitui o nome do agente
quando há modelo. Até 555 px o acesso mostra só o escudo com marca de aprovação
ou alerta de acesso total. Até 415 px o esforço fica disponível no seletor.
Confira em [Conversa](../../../../apps/ui/src/chat/Conversation.stories.tsx) a
troca de acesso e o retorno do foco com Escape.

Para a escolha de modelo, veja o [catálogo](agents.md#seleção-no-compositor).
Para os atalhos locais, veja os [comandos da sessão](commands.md).

## Edição de rascunhos longos

Ao inserir uma linha com Shift+Enter, preserve a rolagem se o cursor
continuar visível. Na borda do campo, role apenas o necessário para mostrar
a nova linha. Mantenha o texto e os marcadores alinhados ao cursor.
Veja [Rascunho longo](../../../../apps/ui/src/chat/Composer.stories.tsx)
e o [cenário de edição](../review/scenarios/chat.md#edição-de-rascunhos-longos).

## Conversa e histórico

Nos diagramas Mermaid responsivos do chat, mantenha o SVG montado e
o texto interno na escala de origem ao redimensionar a janela ou os
painéis. Ajuste o desenho inteiro à largura disponível e reserve a altura
proporcional no histórico. Alternar entre código e diagrama continua
disponível. Ao voltar à aba, reutilize o SVG já pronto para a mesma
mensagem, posição, código e tema, sem exibir o código durante a troca.
Blocos idênticos em posições diferentes têm IDs distintos. O cache em
memória guarda até 48 desenhos. A prévia editável de arquivos Markdown
usa o fluxo do editor.

- Em [Conversa](../../../../apps/ui/src/chat/Conversation.stories.tsx), cada mensagem tem um balão ajustado ao texto. As enviadas ficam à direita sobre `--chat-user-bg`. As respostas e mensagens de outras sessões ficam à esquerda sobre `--raised`, com o autor dentro do balão. Código em bloco, tabelas, diagramas e fórmulas em destaque podem usar toda a largura da coluna. A rolagem horizontal fica no conteúdo largo. Ferramentas e avisos mantêm linhas próprias.
- A linha da atividade e a [conversa](../../../../apps/ui/src/chat/Conversation.tsx) não exibem estimativas de custo, mesmo em sessões reabertas. O uso de contexto fica no compositor e as cotas das assinaturas ficam no rodapé.

- [Disclosure](../../../../apps/ui/src/ui/Button.tsx) em [Controles da conversa](../../../../apps/ui/src/ui/Button.stories.tsx)
  reúne resumo e seta para [grupos](../../../../apps/ui/src/chat/rows/Folds.tsx) e pensamentos. Use turn para a divisão
  entre turnos. Um pensamento sem conteúdo expansível é um estado textual.
- [Button](../../../../apps/ui/src/ui/Button.tsx) com variant="option" em [Variantes](../../../../apps/ui/src/ui/Button.stories.tsx)
  aceita texto e descrição. Use `aria-pressed` quando a pergunta permitir
  marcar respostas. Uma sugestão de título aplica a escolha imediatamente.

## Reconexão

O [aviso de reconexão](../../../../apps/ui/src/chat/ConnectionError.stories.tsx)
acompanha a largura do compositor. Mostre a causa da última tentativa e
mantenha os detalhes técnicos recolhidos, com opção de copiar. Se o Codex
exigir autenticação, destaque a entrada na conta. Se o histórico estiver
indisponível, destaque Reconectar e ofereça Nova sessão como ação separada.
Mantenha falhas exclusivas do catálogo no seletor de modelos. Ao reconectar,
remova o aviso e preserve o rascunho.

## Recuperação do histórico da conversa

[Composições → Recuperação do histórico da conversa](../../../../apps/ui/src/chat/Conversation.stories.tsx) · [Como verificar](../review/scenarios/chat.md#recuperação-do-histórico-da-conversa)

Apresente a falha junto ao pedido para o agente ler conversas anteriores da
sessão. Se o pedido for recusado, permita revisar a permissão antes de outra
decisão. Se faltar confirmação, ofereça verificar o estado e consultar os
detalhes. A verificação não concede acesso nem envia mensagens. Mantenha o
rascunho e preserve o escopo da conversa atual.

Mantenha as ações de detecção de agentes junto ao compositor. Ofereça
detectar novamente e configurar os agentes. Se houver outro disponível,
permita escolhê-lo. Mantenha o aviso de conexão no ambiente e as
decisões de título no cartão da sugestão.

## Recuperação da conexão do agente

[Composições → Reconexão → Histórico](../../../../apps/ui/src/chat/ConnectionError.stories.tsx) · [Como verificar](../review/scenarios/chat.md#histórico-na-reconexão)

Mostre a causa atual acima do compositor. Se a nova tentativa falhar por outro
motivo, atualize a orientação e as ações. Quando o histórico estiver
indisponível, ofereça reconectar ou criar uma sessão. Se for necessário
autenticar, ofereça o login do agente no ambiente da conversa. Oriente a
conferir a configuração quando o cliente estiver indisponível ou incompatível.

Mantenha a conversa e o rascunho durante a recuperação. Se a resposta
da reconexão se perder, consulte o estado antes de permitir outra
tentativa. Preserve os detalhes da operação sem incluir texto bruto
do cliente, credenciais ou mensagens da conversa.

## Recuperação do histórico de mensagens

[Composições → Recuperação do histórico de mensagens](../../../../apps/ui/src/chat/Conversation.stories.tsx) · [Como verificar](../review/scenarios/chat.md#recuperação-do-histórico-de-mensagens)

Diferencie falha, interrupção e limite de uso no fim do turno. Mostre o horário
de retorno quando disponível. Preserve as respostas recebidas. Na conversa
ativa, permita revisar no compositor sem preencher, substituir ou enviar o
rascunho. Mantenha o texto bruto da falha fora do aviso e dos detalhes.

No painel de avisos, diferencie uma falha ao copiar de uma falha
no envio. Permita repetir a cópia sem enviar nada. Oriente conferir o
histórico antes de decidir sobre outro envio. Mantenha a recuperação
de um link associada à aba da conversa. Tentar abrir o arquivo de novo não executa a ferramenta.

## Recuperação do conteúdo rico

[Composições → Recuperação do conteúdo rico](../../../../apps/ui/src/chat/Conversation.stories.tsx) · [Como verificar](../review/scenarios/chat.md#recuperação-do-conteúdo-rico)

Mantenha cada aviso no bloco que originou a ação. Se o diagrama falhar, preserve
o código Mermaid e ofereça tentar gerar o diagrama novamente. Se um link local
falhar, permita repetir a abertura junto à resposta.

Em blocos de comandos, preserve o texto e a opção de copiar quando a
consulta das linguagens falhar. Repita apenas a ação afetada. Diferencie
revisar no terminal de executar. Se faltar confirmação da criação do
terminal, verifique o resultado antes de oferecer outra tentativa.
Mantenha o comando fora dos detalhes da falha.

## Recuperação de detalhes das ferramentas

[Composições → Recuperação de detalhes das ferramentas](../../../../apps/ui/src/chat/Conversation.stories.tsx) · [Como verificar](../review/scenarios/chat.md#recuperação-de-detalhes-das-ferramentas)

Diferencie na linha da ferramenta falha, recusa, interrupção e execução sem
conclusão. Ao expandir, mantenha a orientação junto ao resultado. Se falhar a
leitura da saída estendida, preserve o trecho já disponível e permita repetir a
consulta. Informe quando a saída armazenada atingiu o limite.

Se a comparação falhar, permita conferir a edição e recalcular o diff
localmente. Se faltar a posição de um trecho, indique essa limitação
na comparação. Mantenha o aviso de arquivo junto ao link da ferramenta.
Nenhuma dessas ações deve executar a ferramenta novamente.

## Recuperação de subagentes

[Composições → Recuperação de subagentes](../../../../apps/ui/src/chat/Conversation.stories.tsx) · [Como verificar](../review/scenarios/chat.md#recuperação-de-subagentes)

Diferencie na lateral e na aba da tarefa os estados de falha, interrupção e
ausência de conclusão. Preserve o histórico registrado para a tarefa. Quando a
referência da aba estiver indisponível, indique isso no cabeçalho e permita
voltar à conversa de origem quando ela estiver disponível. Se faltar o vínculo
com a chamada que iniciou a tarefa, indique a indisponibilidade na lista.
Reserve o resumo para tarefas concluídas.

Na conversa de origem, mantenha os detalhes da falha junto à delegação.
O retorno à conversa preserva o rascunho. Consultar os detalhes ou
revisar a conversa não deve iniciar outra tarefa nem enviar mensagens.

## Recuperação do compositor

Ao enviar, mostre a mensagem na conversa e libere o campo para o próximo
rascunho no mesmo momento. Bloqueie um novo envio até a confirmação.
Se o recibo chegar antes do histórico, retire o estado de envio e mantenha
a mensagem visível até chegar a mensagem ou a atualização da fila com o
mesmo identificador de operação. A tela inicial não deve reaparecer.
Mantenha o rascunho salvo até o recibo ou a próxima edição. Se o envio
falhar, devolva o texto ao campo somente se não houve outra edição.

[Composições → Recuperação do compositor](../../../../apps/ui/src/chat/Composer.stories.tsx) · [Como verificar](../review/scenarios/chat.md#recuperação-do-compositor)

Diferencie uma falha ao guardar o rascunho de uma falha ao enviar. Se a gravação
local falhar, mantenha o texto no campo e ofereça tentar guardá-lo de novo. No
aviso da conversa, permita revisar o conteúdo após uma recusa confirmada. Se
houver dúvida sobre o envio, consulte o recibo da operação antes de liberar uma
nova decisão. Preserve edições posteriores.

Se falhar a interrupção, identifique a conversa no aviso.
Confira o turno original. A verificação não deve enviar outra mensagem
nem interromper um turno posterior. Mantenha o texto da conversa e do
rascunho fora dos detalhes.

## Recuperação de anexos

[Composições → Recuperação de anexos](../../../../apps/ui/src/chat/Composer.stories.tsx) · [Como verificar](../review/scenarios/chat.md#recuperação-de-anexos)

Mantenha o texto e as imagens aceitas quando a pessoa colar ou arrastar um
arquivo incompatível. Avise junto aos anexos se o arquivo ultrapassar 50 MB, se
o conjunto exceder 64 MB ou se houver mais de 20 imagens. Permita remover uma
imagem ilegível antes do envio. Preserve os anexos do rascunho na janela durante
uma recusa de envio.

Em uma mensagem já enviada, mostre a falha junto à imagem afetada.
Permita repetir a leitura apenas dessa imagem, sem reenviar a mensagem.
Mantenha nomes, conteúdo e identificadores dos anexos fora dos detalhes.

## Recuperação de sugestões

[Composições → Recuperação de sugestões](../../../../apps/ui/src/chat/Composer.stories.tsx) · [Como verificar](../review/scenarios/chat.md#recuperação-de-sugestões)

Indique no menu de `@` ou `/` qual consulta falhou. Preserve as opções das
outras fontes. Diferencie uma consulta sem correspondências de uma lista
incompleta por falha ou limite de leitura. Se o agente ou a conexão mudar
durante a consulta de comandos, descarte a resposta antiga.

Permita acessar o aviso pelo teclado com F6 e voltar ao texto sem perder
a digitação. Durante a leitura ou uma falha sem opção selecionável,
Enter não deve enviar a mensagem. Ao consultar uma menção no histórico,
mostre a falha junto à referência e permita conferir a origem de novo.

## Recuperação da fila

[Composições → Recuperação da fila](../../../../apps/ui/src/chat/Composer.stories.tsx) · [Como verificar](../review/scenarios/chat.md#recuperação-da-fila)

Identifique a conversa no aviso e preserve o texto no campo de edição. Se outra
janela remover a mensagem, conserve a edição para cópia e impeça que a alteração
seja aplicada a outro item.

Indique no aviso qual ação da fila foi recusada. Diferencie uma fila pausada de
uma ação com resultado incerto. Ao pausar por falha na entrega, indique se é
preciso conferir um anexo ou a conexão e o histórico. Revisar abre a fila sem
retomar o envio. Verificar deve apenas consultar o que ocorreu. Preserve os
demais itens e a ordem da fila. Os detalhes devem omitir o conteúdo da mensagem.
