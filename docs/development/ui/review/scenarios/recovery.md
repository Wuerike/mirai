# Revisão de avisos de recuperação

Para mudanças na [camada compartilhada](../../patterns/recovery.md), combine os
casos abaixo com os
[cenários da área](../../../design-system.md#funcionalidades-e-cenários).
Prepare os [ambientes](../environments.md#cenários-de-recuperação).

## Diálogos e falhas simultâneas

Em **Composições → Recuperação em diálogo**, edite o nome e salve.
Compare as coordenadas do campo e dos botões antes e depois da falha.
Confira o texto digitado, a leitura do aviso e a ordem de Tab. Com o foco
em uma ação do aviso, use Escape para recolher e Enter para reabrir.
Verifique se os detalhes abrem centralizados e se a edição continua aberta
ao fechá-los. Repita a 320 px e em alto contraste.

Em **Ações → Confirmação**, acione **Remover projeto**, cancele, abra de novo e confirme.
Confira o erro simulado e repita a ação. Em **Composições → Recuperação
simultânea**, compare o octógono do erro e o triângulo do aviso.
Nos dois exemplos, confira os ícones e a ausência de faixa lateral em
largura normal, a 320 px e com cores forçadas.

Na recuperação simultânea, recolha a lista e confira o total visível e o
nome acessível. Reabra, resolva uma pendência com Enter e confirme o
foco na outra. Recolha de novo e confira se o contador desapareceu.
Em **Recuperação da janela**, pressione Escape durante a composição de
texto e confirme que o aviso permanece aberto.

## Foco e sobreposições

No Electron, confira também se a conversa, as abas e os cartões de atividade
ficam no lugar durante a recuperação.

Parta do controle da tarefa no Electron. Use Tab e Shift+Tab para
chegar às ações e voltar, sem focar o aviso por código. Confira as
abas, Alterações, o compositor e o serviço. Com dois avisos, resolva um
pelo teclado e confira se o foco continua visível no outro. Resolva o
último e confira o retorno à tarefa.

```sh
node --test --test-concurrency=1 apps/desktop/test/{sidebar,session,names,commit,shortcut-pending}-recovery.mjs
```

Para cada caso, meça o retângulo da tarefa e os centros dos botões com
`elementFromPoint` antes de usar `focus` ou `scrollIntoView`. Confira também
os contornos de foco e os limites dos ancestrais. Bloqueie a cópia na
prévia e confirme que a seleção, o rodapé e a caixa continuam estáveis.
Em **Recuperação do serviço**, recolha o aviso, acrescente uma segunda
origem e confira o indicador e a prioridade ao reabrir. No Electron,
abra a gaveta de atividades em 500 × 480, recuse uma renomeação e navegue
até a recuperação. Confira a abertura de /mcp, o commit vazio, a edição
de comando já consumida e o retorno à criação de atividade após visitar
Configurações. Em Nova aba, recuse modelo e esforço separadamente.
Confira o foco no controle correspondente em Sessões. Volte à atividade e
confirme que nenhuma outra sessão foi criada. Abra o seletor de modelo e
os painéis de MCP e skills com largura reduzida. Verifique a busca, a
seleção e Atualizar antes e depois de recolher o aviso.

Use [coveredControls, unobstructed e focusedRecovery](../../../../../apps/desktop/review/recovery.mjs)
antes de capturar. Meça a interseção parcial mesmo quando o centro do botão
está livre. Confira em `elementsFromPoint` se tirar o aviso revelaria o
controle ou outra superfície, como uma gaveta. Em um editor, confira também
a seleção, o cursor e o estado de gravação. Valide a cópia quando o carregamento
do editor falhar. Confira os limites do campo somente para leitura.

## Posição e leitura

Em **Recuperação do serviço**, abra a história em 320 × 480 e espere a
animação terminar. Antes de mover o foco ou redimensionar, confira se o
aviso deixa livre toda a borda de **Iniciar atividade**. Repita com
movimento reduzido. Mantenha o último botão em foco ao reduzir a
largura de 660 para 440 px. Repita nos dois idiomas com zoom entre 100% e
200%. Percorra as ações nos dois sentidos, envie Escape durante composição
e resolva o último erro depois de remover a origem. Rode a
[regressão de serviço](../../../../../apps/desktop/test/service-recovery.mjs), que
inclui um controle deliberadamente coberto pela borda e mede contraste de
texto sobre fundos sólidos. Confira manualmente fundos com imagens, foco,
cores forçadas e o anúncio por leitor de tela em cada plataforma.

## Recibos e operações inconclusivas

Confira a [evidência exigida por operação](../../../operation-confirmation.md).

Para Git, compare uma identidade recusada antes do commit com uma resposta
perdida sem recibo. Para atualizações, esgote os 128 recibos de uma janela
e consulte o mesmo identificador em outra. Faça dez consultas e confira o
histórico e o contador de execuções. Repita o ensaio de serviço a 100%,
125%, 150% e 200%. Registre a escala observada pelo renderer e o tamanho
lógico da área útil separadamente. Esgote 128 recibos de projeto, 256
de Git e 512 entradas do terminal. Reabra o serviço e confira a diferença
entre um descarte recusado e outro sem recibo. Repetir a consulta deve
preservar o arquivo e o contador de operações. Exija uma decisão explícita
para encerrar a verificação inconclusiva.
