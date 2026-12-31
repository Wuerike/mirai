# Avisos de recuperação

Use [RecoveryLayer e Recovery](../../../../apps/ui/src/ui/Recovery.tsx) para uma
falha que surge enquanto a pessoa trabalha. A [janela](../../../../apps/ui/src/App.tsx),
o [explorador](../../../../apps/ui/src/explorer/RightSidebar.tsx) e cada
[Dialog](../../../../apps/ui/src/ui/Dialog.tsx) oferecem camadas próprias.
Use a camada mais próxima que preserve o acesso à recuperação.
Uma ação do menu Nova Aba, por exemplo, continua na área de trabalho mesmo
depois que o menu fecha. Mantenha os itens do menu e os cartões de
atividade livres de avisos. Um seletor que permanece aberto e controla
o foco pode oferecer sua própria camada.
A abertura, a leitura dos detalhes e a recuperação devem preservar a
posição de abas, campos, documentos e conversa.

## Sinais e estabilidade

- Use `Notice tone="error"` para erros e `tone="warn"` para avisos
  que pedem uma decisão. O octógono identifica o erro e o triângulo
  identifica o aviso. Mantenha os ícones visíveis em espaço reduzido e
  em alto contraste. Evite faixas laterais em mensagens de erro e aviso.
  Escreva o impacto por extenso para que a
  leitura seja independente da cor. Reserve o destaque da ação secundária
  para a recuperação e mantenha as variantes explícitas para ações
  principais e destrutivas.
- O indicador recolhido mostra a quantidade quando há várias pendências.
  Seu nome acessível inclui o total. Em **Composições → Recuperação
  simultânea**, confira o agrupamento, o indicador e a passagem do foco.
- Em **Diagnóstico**, separe o resumo da prévia selecionável. Mostre o
  resultado da cópia com texto e ícone no espaço do resumo. Preserve a
  seleção, a rolagem da prévia e a posição dos botões nas duas respostas.
- Trate estabilidade e acesso como requisitos simultâneos. Preserve a caixa
  do controle durante falha, troca de causa, recolhimento e recuperação.
  `RecoveryLayer` posiciona o aviso dentro da superfície ativa e protege
  o foco. Na escolha da posição, preserve a edição, as abas, o compositor
  e os controles necessários à correção. Reserve a altura dos painéis do
  compositor desde a abertura. Nos seletores, use `RecoveryLayer localSource`
  quando o painel já identificar a sessão. O catálogo de modelos pode usar
  o espaço ao lado do seletor se couber. Em superfícies cheias, mantenha
  o recolhimento acessível e limite a rolagem à lista de avisos.
  Verifique se a ação principal e o campo continuam visíveis e clicáveis
  antes de qualquer rolagem do teste e ao terminar a animação de entrada.
- Marque uma área essencial sem controle nativo com `data-recovery-protect`,
  como a indicação de alterações não salvas. Se o retângulo normal intercepta
  um controle, procure uma faixa livre dentro do mesmo painel. Só então
  compacte o aviso, preservando o ícone, o botão de 24 px
  e a largura disponível. Preserve a legibilidade dos textos e a folga do
  indicador. Um botão que volta a ficar habilitado também precisa de espaço.
- Agrupe títulos de origem consecutivos iguais, mantendo o nome acessível
  de cada mensagem. Preserve o nome da pasta quando houver várias na lista.
  Em um diálogo, dispense a segunda sombra. Uma falha que substitui o editor
  por texto somente para leitura usa `Recovery local` ao lado desse conteúdo
  para que todo o texto continue selecionável.

## Escopo e origem

- Para uma gaveta, mantenha o dono montado e use `RecoveryLayer inherit`
  enquanto o destino for o painel externo. Ao abrir a gaveta, desative
  a herança. Use `RecoveryScope active={visivel}` para suspender os avisos
  de formulários mantidos em segundo plano, como Nova atividade.
- Monte `Recovery` só enquanto a falha existir. Inclua o contêiner inteiro
  com seus espaçamentos, `Notice` e detalhes. Mantenha o estado e a ação de
  recuperação na funcionalidade. Use referências aos controles de origem
  para devolver o foco, pois o aviso aparece em outra parte do DOM.
- Identifique o recurso com `<Recovery source={nome}>`, com o contexto
  herdado de `RecoverySource.Provider` ou com o título de `Notice`.
  Escreva o impacto confirmado e a próxima ação em PT e EN.
  Se o resultado for desconhecido, diga o que falta confirmar e ofereça
  uma consulta antes de repetir a operação. Reserve **Tentar de novo** para
  repetições seguras. **Ver detalhes** usa Button com variante ghost.
- Use `role="status"` para atualizações e `role="alert"` para recusas que
  exigem atenção imediata. Mantenha o vínculo por `aria-describedby` com
  o campo inválido. Preserve os nomes acessíveis mesmo com o painel recolhido.

## Teclado e anúncios

- O painel abre sem tomar foco. Tab e Shift+Tab percorrem as ações.
  Se o aviso em foco sair da lista, foque a ação do aviso seguinte ou
  do anterior quando ele for o último da fila. Respeite o foco já
  transferido pelo usuário ou pela tarefa. Escape dentro do
  painel o recolhe e foca o indicador. Enter ou Espaço reabre os avisos
  pendentes. Fechar os detalhes com Escape só fecha o diálogo. O último
  aviso resolvido remove o indicador. Durante composição de texto, deixe
  Escape com o método de entrada. Se o controle de origem tiver desaparecido,
  prefira uma ação visível na mesma superfície. Verifique a ação focada ao
  mudar largura, altura ou quebra de linha, inclusive com zoom.
- Preserve a prioridade da tarefa ativa na ordem de montagem. Ao recolher,
  uma orientação diferente é anunciada e sinalizada no indicador.
  Inclua apenas as mensagens alteradas no anúncio, com a origem quando
  houver mais de um recurso. Mantenha
  os botões fora da frase anunciada. Para uma edição que perdeu a origem,
  ofereça `CopyAction` e um fechamento explícito. Não copie automaticamente.
- Dentro de Dialog, mantenha a recuperação no escopo modal. Preserve a
  centralização dos detalhes mesmo quando o diálogo for filho direto da
  lista de avisos. Escape em uma ação do aviso recolhe a camada sem
  cancelar a edição. Escape em um diálogo de detalhes volta ao aviso. Para um estado
  que ocupa o próprio lugar do conteúdo indisponível, use `Notice` local
  ou `Recovery local`. As histórias isoladas sem camada mostram a mensagem
  em seu contêiner. Confira a integração em **Composições → Recuperação
  Nova Aba**, **Recuperação do serviço** e **Recuperação em diálogo**.

## Resultado desconhecido

Consulte a [evidência da operação](../../operation-confirmation.md) e o
[contrato da área](../../design-system.md#funcionalidades-e-cenários). Compare
as
[histórias em diálogo e simultânea](../../../../apps/ui/src/ui/Recovery.stories.tsx)
com os [cenários de recuperação](../review/scenarios/recovery.md).
