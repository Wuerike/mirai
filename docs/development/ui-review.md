# Revisão de UI do Mirai

Consulte o [guia de desenvolvimento](ui-development.md),
os [contratos e exemplos](design-system.md) e a
[API pública](../../apps/ui/src/ui/index.ts). Siga os
[comandos de revisão manual](validation.md#revisão-manual-da-interface)
pertinentes ao risco.

Compare a tela com os [padrões a evitar](ui-anti-patterns.md). Ao apontar
uma repetição, indique o que pode sair sem prejudicar a tarefa. Registre
propostas em discussão separadamente das quebras de contrato.

## Contexto do Mirai

- No Storybook, compare as histórias afetadas com os contratos em largura
  normal e em 320 px. Use o Electron para janelas, atalhos nativos, arraste,
  persistência e integrações com Git, Monaco e xterm.
  Para inspeção programática, use o [ambiente isolado](../../apps/desktop/review/harness.mjs).
- Para telas ou mudanças de texto ou largura, compare português e inglês.
  Para mudanças compartilhadas, varie região
  e densidade e inclua alto contraste. Compare ações equivalentes, como
  fechar no chat, abas, editor, explorador e ajustes. Para escala, escolha
  100%, 125%, 150% ou 200% pelo risco.
- Em **Ações → Marca**, alterne os seis temas e compare a andorinha sem fundo
  na barra de título com o quadrado arredondado do sistema. Personalize o
  destaque no Electron. Só a marca interna deve mudar de cor. Troque de
  tema mantendo esse destaque e reabra o app. Confira o ícone do tema na janela do Windows
  e no Linux e o Dock no macOS. Os instaladores usam Midori escuro.
  No Windows, execute `node --test apps/desktop/test/window-icon.mjs` após
  o build. Na instalação normal, compare o Iniciar e a barra de tarefas com
  e sem fixação, ao mudar o tema e após reabrir. Repita a troca depois que
  o atualizador reabrir o perfil padrão com `--user-data-dir`. Confira se
  atalhos com argumentos ou ícones personalizados permanecem intactos.
  Abra um perfil em outra pasta e confira se os atalhos da instalação
  permanecem iguais. Repita com `npm start` e confira o grupo separado.
- Para temas, percorra chat, área densa, formulário, Git, editor, diff e
  terminal. Em `full`, cubra todas as paletas de [Aparência](../../apps/ui/src/settings/appearance.ts).
- No desktop, considere cliques central e direito, IME, arraste, atalhos,
  janela inativa e transições de foco entre editor, terminal e painéis.
  Para desempenho, inclua árvores, editores e conversas longas.
- Para [tokens e layout](design-system.md#tokens-e-layout),
  inspecione CSS e TS. Em auditoria de seletores de valor, por exemplo,
  cruze a busca abaixo com ações traduzidas, histórias e usos indiretos.

```sh
rg -n 'SearchChoice|MenuOption|<Select|<select|combobox|listbox|aria-selected|data-active' apps/ui/src
rg -n 'choice|option|listbox|aria-selected' apps/ui/src apps/desktop/src
```

Em **Composições → Recuperação em diálogo**, edite o nome e salve.
Compare as coordenadas do campo e dos botões antes e depois da falha.
Confira o texto digitado, a leitura do aviso e a ordem de Tab. Com o foco
em uma ação do aviso, use Escape para recolher e Enter para reabrir.
Verifique se os detalhes abrem centralizados e se a edição continua aberta
ao fechá-los. Repita a 320 px e em alto contraste.

Em **Ações → Confirmação**, acione **Remover projeto** e confirme.
Confira o erro simulado e repita a ação. Em **Composições → Recuperação
simultânea**, compare o octógono do erro e o triângulo do aviso.
Nos dois exemplos, confira os ícones e a ausência de faixa lateral em
largura normal, a 320 px e com cores forçadas.

Na recuperação simultânea, recolha a lista e confira o total visível e o
nome acessível. Reabra, resolva uma pendência com Enter e confirme o
foco na outra. Recolha de novo e confira se o contador desapareceu.
Em **Recuperação da janela**, pressione Escape durante a composição de
texto e confirme que o aviso permanece aberto.

No Electron, confira também se a conversa,
as abas e os cartões de atividade ficam no lugar durante a recuperação.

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

Use [coveredControls, unobstructed e focusedRecovery](../../apps/desktop/review/recovery.mjs)
antes de capturar. Meça a interseção parcial mesmo quando o centro do botão
está livre. Confira em `elementsFromPoint` se tirar o aviso revelaria o
controle ou outra superfície, como uma gaveta. Em um editor, confira também
a seleção, o cursor e o estado de gravação. Valide a cópia quando o carregamento
do editor falhar. Confira os limites do campo somente para leitura.

Em **Recuperação do serviço**, abra a história em 320 × 480 e espere a
animação terminar. Antes de mover o foco ou redimensionar, confira se o
aviso deixa livre toda a borda de **Iniciar atividade**. Repita com
movimento reduzido. Mantenha o último botão em foco ao reduzir a
largura de 660 para 440 px. Repita nos dois idiomas com zoom entre 100% e
200%. Percorra as ações nos dois sentidos, envie Escape durante composição
e resolva o último erro depois de remover a origem. Rode a
[regressão de serviço](../../apps/desktop/test/service-recovery.mjs), que
inclui um controle deliberadamente coberto pela borda e mede contraste de
texto sobre fundos sólidos. Confira manualmente fundos com imagens, foco,
cores forçadas e o anúncio por leitor de tela em cada plataforma.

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

Em **Composições → Trabalho**, abra **Nome longo** em largura ampla e
confira se o botão Nova aba acompanha o fim do título truncado. A 320 px,
abra 20 abas e confira se a ativa e o botão permanecem acessíveis.

Em **Composições → Recuperação de abas**, simule a falha. Durante composição,
Escape deve manter o aviso aberto. Fora da composição, confira o retorno ao
indicador. Reabra, acione **Verificar abas** e confira o foco durante a espera
e em **Tentar de novo** quando a aba voltar. Repita movendo o foco durante
a consulta. Use **Manter como está** e confira o retorno à aba selecionada
do painel. Nos detalhes, selecione um trecho por arraste e clique em
**Copiar diagnóstico** com a escrita bloqueada. Confira a seleção e o
cancelamento da prévia. Compare a altura da faixa antes e depois em PT e EN a 320 px.
Após o build, execute `node --test apps/desktop/test/tab-recovery.mjs`
em sessão gráfica com acesso à área de transferência. O teste copia um
diagnóstico fictício. Confira a recusa de gravação em painéis divididos
e na janela mínima, um rascunho novo antes da repetição e a seleção
após reiniciar. Execute `npm run test:file-editor` para conferir resposta
perdida, falha de releitura, conflito e isolamento entre atividades.

Em sessão gráfica, execute `node --test apps/desktop/test/tab-locations.mjs`
para conferir os destinos em PT e EN. A variável `MIRAI_TAB_CAPTURES` define
a pasta opcional de capturas. Confira se a mensagem acompanha o painel ao
abrir Arquivos ou Alterações, sem duplicação, inclusive em 500 × 480 px.
O ensaio usa um repositório Git local e simula as causas no renderer.

Em **Composições → Edição de abas**, confira o campo vazio com F2, Enter
e Escape. Simule a leitura recusada, veja os detalhes e volte. Repita a
320 px com cores forçadas. No Electron execute
`node --test apps/desktop/test/tab-editing.mjs` para validar PT e EN,
leitura inicial, nome, salvamento, descarte, comparação, cópia e primeiro
salvamento. Confira a posição do aviso e a leitura com tecnologia assistiva.
Use `MIRAI_TAB_CAPTURES` para exportar as evidências do perfil temporário.

Em **Composições → Recuperação de painéis**, simule a falha ao mover e
verifique as abas antes de tentar novamente. Simule a leitura dos marcadores
e confira a consulta independente. Rode
`node --test --test-concurrency=1 apps/desktop/test/panel-{recovery,drafts}.mjs`
em sessão gráfica após o build. Confira o movimento por arraste, seleção,
ordem, foco após reiniciar e cancelamento do fechamento de um rascunho.

Em **Composições → Recuperação Nova Aba**, tente abrir uma sessão sem o
serviço. Confira o fechamento do menu e a ação de verificação no painel.
Recolha o aviso com Escape e reabra com Enter. Repita a partir de uma
atividade e confirme que a linha conserva as dimensões e o aviso identifica
a atividade. Crie um arquivo sem título e
confira a recuperação na faixa. No Electron execute
`node --test apps/desktop/test/new-tab-recovery.mjs` para conferir a criação
nos dois menus, a perda de resposta e a recuperação da aba. Verifique as
quantidades de sessões e terminais depois da tentativa.

Em **Composições → Recuperação da janela**, confira o indicador da barra
de título em PT e EN, a 320 px com cores forçadas e em largura normal.
Execute os ensaios do Electron em série, com perfil temporário e área de
transferência isolada.

```sh
node --test --test-concurrency=1 apps/desktop/test/window-recovery.mjs apps/desktop/test/window-width-recovery.mjs
```

Troque de atividade com uma aba pendente e volte à origem. Compare a
seleção visível com a restaurada ao reabrir a janela depois de uma recusa
e de uma resposta perdida. Confira o foco, a prévia do diagnóstico e a
ausência de execução duplicada de comandos do menu. Redimensione cada
lateral com o armazenamento indisponível e confirme a última largura
escolhida depois de recuperar o acesso.

Em **Composições → Recuperação do início**, compare a falta de ambiente
antes e depois de tentar novamente. Confira o diagnóstico, o foco e os
botões em PT e EN a 320 px e em largura normal. No Electron, execute
`node --test apps/desktop/test/startup-recovery.mjs`. Inicie sem ambiente
na página inicial e no guia, repita com a falha ativa e reconecte. Confira
a retomada do guia e o acesso à atividade após reabrir a janela. Simule
separadamente as falhas de leitura do perfil, de consulta de primeiro uso
e de geração de padrões. Compare os arquivos pessoais antes e depois.

Em **Composições → Recuperação do serviço**, compare o aviso do ambiente
atual com o de outro ambiente, em PT e EN e a 320 px com cores forçadas.
Na história, recolha a primeira falha e use **Cadastrar projetos** para
simular a desconexão do segundo ambiente. Confira a reabertura automática,
a rolagem e a remoção independente de cada aviso. **Iniciar atividade**
simula uma nova interrupção do primeiro ambiente.
Execute `node --test apps/desktop/test/service-recovery.mjs` em uma sessão
gráfica isolada. Interrompa um dos dois serviços de teste, troque de
atividade e volte. No ambiente afetado, confira a tela de recuperação
e a volta do texto do compositor após reconectar. No outro, compare os
retângulos de abas, painel e compositor antes e depois da falha. Confira
também o rodapé, o foco e a recuperação no início.

Em **Composições → Pasta da atividade**, confira a quebra de um caminho
longo a 320 px nos dois idiomas e em alto contraste. Abra **Ver detalhes**
pelo teclado, confira que o diagnóstico omite o caminho, feche com Escape e
ative **Verificar novamente**. Compare os retângulos dos botões antes,
durante e após a consulta lenta. Confira o indicador junto ao caminho.
Abra **Arquivar atividade** com rascunhos e projetos sem inspeção.
Confira se o título e os botões continuam visíveis ao rolar as pendências
em 320 × 480 px. Cancele com Escape e confira o retorno de foco. Confirme
e verifique o foco no título, o indicador de espera e o bloqueio de Escape
e de novo envio. Compare as posições dos botões nas duas etapas.
Em **Ações → Confirmação**, repita a remoção de projeto após a recusa
simulada para conferir a variante padrão. No Electron, execute
`node --test apps/desktop/test/activity-folder.mjs` em uma sessão gráfica
isolada. Mova a pasta temporária com um rascunho e uma edição em memória.
Confira a tela única, os atalhos, o menu de contexto, a troca durante uma
consulta lenta e o retorno à aba após restaurar a pasta. Repita com acesso
negado e com outra pasta no mesmo caminho. A falta de um arquivo isolado
deve manter a atividade acessível. Arquive sem a pasta, reabra o app e
confira que a atividade só aparece no **Arquivo**, sem prazo de exclusão.
Com a resposta de arquivamento pendente, simule uma troca de atividade
e volte. Confira que só um pedido foi enviado. Desarquive antes de
devolver a pasta. Confira o foco em **Verificar novamente**, devolva a
pasta e pressione Enter. Confira o rascunho após a recuperação.

Para revisar o fechamento no Linux com X11, execute em uma sessão gráfica
isolada com GTK 3 e um diretório temporário para as capturas.

```sh
MIRAI_NATIVE_CLOSE=1 MIRAI_TAB_CAPTURES="$(mktemp -d)" node --test apps/desktop/test/close-recovery.mjs
```

Capture a caixa nativa com o sistema operacional. Compare PT e EN
com a janela normal e reduzida. Confira a ação padrão, Escape, a prévia
antes da cópia, a leitura do aviso e o tema de alto contraste do sistema.
Recuse a gravação de abas e de rascunhos. Simule a perda da resposta e
recuse também a consulta. Confira se é possível cancelar a saída, retomar o
trabalho e reencontrar o texto ao reabrir depois da recuperação.

Em **Composições → Recuperação das assinaturas**, compare saldo zero, uso
desatualizado, consulta indisponível e autenticação pendente em PT e EN.
Confira o painel a 320 px e com cores forçadas. Execute
`node --test apps/desktop/test/usage-recovery.mjs` em sessão gráfica
isolada. Repita a consulta de um agente, confira os valores dos demais e
verifique o retorno do foco ao sair dos detalhes e ao fechar o painel.

Na mesma história, mantenha o painel fechado por um minuto. Confira o
alerta quando Claude Code passar de 79% para 81%. Recarregue, abra o
painel, selecione o saldo restante e deixe o foco em **Tentar de novo**
do Codex. Aos 30 segundos, confira a contagem de renovação. Aos 60,
confira a nova leitura, a ordem dos provedores e o foco em **Atualizar**
do Codex. No Electron, use o relógio simulado do teste para conferir a
troca de atividade aos 45 segundos, a leitura manual pendente, a troca de
conta e o descarte de respostas ao trocar de distribuição WSL. Confira
que a reconexão inicia um único ciclo.

Em **Composições → Recuperação do guia**, simule uma falha na consulta
de esforço em PT e EN a 320 px com cores forçadas. Confira as opções
depois de repetir a consulta. Para detecção e catálogo, execute
`node --test apps/desktop/test/guide-agent-recovery.mjs` em uma sessão
gráfica isolada. Confira se um agente pronto pode ser escolhido enquanto
outro falha. Recuse a gravação do idioma e confira a nova tentativa na
mesma etapa. Recuse a gravação ao pular o guia. Ao concluir, simule a perda da resposta
depois de gravar. Recupere pela barra de título e reinicie para conferir
os dois resultados.

Em **Composições → Recuperação do acesso**, confira o aviso a 320 px com
cores forçadas em PT e EN. Execute
`node --test apps/desktop/test/guide-access-recovery.mjs` em sessão gráfica
isolada. Recuse a troca de **Pedir aprovação** para **Acesso total** e
compare a tela com o modo gravado no perfil de teste. Ao voltar para
**Pedir aprovação**, simule perda da resposta e recusa da consulta.
Verifique se a nova leitura libera o avanço sem repetir a gravação e
confira a escolha depois de reiniciar.

Em **Composições → Recuperação dos projetos do guia**, confira o aviso em
PT e EN, a 320 px e com cores forçadas. Execute
`node --test apps/desktop/test/guide-project-recovery.mjs` em sessão
gráfica isolada. Recuse a consulta inicial, a seleção de pastas e a leitura
de branches. Depois, simule perda da resposta de cadastro e recuse a
consulta de confirmação. Confira se o projeto aparece uma única vez após
a recuperação. Recuse o encerramento do guia ao concluir e ao pular.
Verifique os dois resultados depois de reiniciar.

Em **Composições → Recuperação dos agentes**, confira o aviso em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/agent-setup-recovery.mjs` em sessão gráfica
isolada. Compare a lista sem agentes com uma falha de detecção parcial.
Mantenha o login de teste ativo em outra conexão e tente entrar pelo
diálogo. Recuse a consulta de estado e confira se a tentativa original
continua protegida. Libere o login e verifique a recuperação ao reiniciar.

Em **Composições → Recuperação do login**, confira o aviso em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/agent-login-recovery.mjs` em uma sessão
gráfica isolada. Use somente o cliente de teste e uma entrada fictícia.
Interrompa a leitura e simule a perda da resposta após o envio. Confira
a retomada sem repetir o texto. Recuse o encerramento, confira a consulta
do estado e teste uma nova autenticação depois de cancelar.

Em **Composições → Recuperação do catálogo**, confira o aviso em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/catalog-recovery.mjs` em sessão gráfica
isolada. Recuse a pré-carga no início e a consulta ao abrir **Projetos**.
Repita a recusa com uma lista já disponível e confira se ela permanece
visível. Confira a recuperação em **Nova atividade** e **Gerenciar atividade**
sem perder o preenchimento. Cadastre um projeto pelo guia e recuse a
atualização da lista principal. Recupere a consulta e confira o cadastro
depois de reiniciar.

Em **Composições → Recuperação de pastas**, confira as ações em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/folder-recovery.mjs` em sessão gráfica
isolada. Cancele o seletor e depois simule uma falha ao abri-lo.
Selecione uma pasta válida e outra sem repositório. Cadastre a primeira,
corrija a segunda e confira a lista ao reiniciar. Simule uma resposta
perdida e um cadastro concorrente com outra branch. Verifique se o
cadastro confirmado preserva a branch escolhida pela outra conexão.
No Linux, execute `node --test apps/desktop/test/linux-folders.mjs` para
conferir a seleção múltipla e o cancelamento simulados no portal e no
Zenity.

Em **Composições → Recuperação do clone**, confira o aviso em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/clone-recovery.mjs` em sessão gráfica
isolada. Remova a branch escolhida no repositório de teste antes de
cadastrar. Confira o caminho e a seleção ao consultar novamente. Simule
falha na leitura em **Nova atividade** e **Gerenciar atividade**. Verifique
se a ausência da branch preferida exige uma escolha explícita.

Em **Composições → Recuperação do projeto**, confira o aviso em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/project-detail-recovery.mjs` em sessão
gráfica isolada. Compare um clone indisponível com uma consulta parcial.
Confira os controles de abertura do editor e de alteração da branch.
Simule perda da resposta de abertura do VS Code e de gravação da branch
padrão. Confira se a verificação evita repetir essas ações e se a
preferência gravada continua disponível após reiniciar.

Em **Composições → Recuperação da sincronização**, confira o aviso em PT
e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/project-sync-recovery.mjs` em sessão
gráfica isolada. Interrompa o acesso ao remoto de teste durante **Git
fetch** e **Git pull**. Simule a perda da resposta de um pull concluído.
Confira o commit local e a quantidade de comandos executados antes e
depois da verificação. Teste também históricos divergentes.

Em **Composições → Recuperação de pull requests**, confira a seção em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/project-pulls-recovery.mjs` em sessão
gráfica isolada. Compare uma consulta sem dados anteriores, uma atualização
que preserva a lista anterior e uma resposta válida sem itens. Confira
se a recusa de acesso oculta os dados anteriores e se links de outro
site são rejeitados. Repita a consulta e reinicie.

Em **Composições → Recuperação do descadastro**, confira o aviso em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/project-remove-recovery.mjs` em sessão
gráfica isolada. Vincule uma e depois várias atividades de teste entre
a abertura da confirmação e a tentativa de remoção. Confira se o cadastro
permanece. Simule a perda da resposta e uma consulta recusada. Verifique o
catálogo ao reiniciar e confira a pasta no disco.

Em **Composições → Recuperação da atividade**, confira o aviso em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/activity-recovery.mjs` em sessão gráfica
isolada. Recuse a prévia e a criação com projeto selecionado. Confira o
título e a branch ao retomar. Simule perda da resposta após criar uma
atividade e recuse a consulta de confirmação. Verifique se a retomada abre
a atividade original e se há uma única criação após reiniciar.

Em **Composições → Recuperação da escrita**, confira o aviso em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/directory-access-recovery.mjs` em uma
sessão gráfica isolada. Em uma raiz temporária, recuse a escrita e
restaure a permissão. Confira o título preenchido em **Nova atividade**.
Em **Gerenciar atividade**, provoque falhas simultâneas na pasta da
atividade e na árvore de trabalho. Repita a verificação de uma delas e
confira se o aviso da outra continua disponível.

Em **Composições → Recuperação da lateral**, confira o aviso em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/sidebar-recovery.mjs` em sessão gráfica
isolada. Recuse uma renomeação e compare o texto digitado com o título
salvo em outra janela. Simule uma resposta perdida. Abra o menu com
Shift+F10 e recuse a criação de sessão e terminal. Mova um item com
Alt+↑ ou Alt+↓, recuse a gravação da ordem e confira a recuperação ao
reiniciar.

Em **Composições → Recuperação do gerenciamento**, confira as ações em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/management-recovery.mjs` em sessão gráfica
isolada. Recuse a leitura, a inclusão e a reordenação. Interrompa a
resposta depois de incluir um projeto e confirme que a verificação
recupera o vínculo uma única vez. Compare a ordem após uma alteração
concorrente. Use um commit local por decisão explícita, corrija o
arquivo de origem da cópia e retome a preparação. Reconecte o serviço
e confira os projetos ao reabrir.

Em **Composições → Recuperação das sessões**, confira as ações em PT
e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/session-recovery.mjs` em sessão gráfica
isolada. Com duas sessões abertas, recuse um título, confira o texto
digitado e abra a outra sessão. Compare o título salvo por outra
operação. Simule perda da resposta e indisponibilidade da leitura.
Verifique o resultado sem repetir a renomeação. Recuse a alteração
do nome de um terminal e confira o nome salvo. Mova uma sessão e
recuse a gravação da ordem antes de salvá-la de novo. Recuse uma decisão
sobre uma sugestão na conversa e confira o título depois de resolver
a pendência e reabrir o aplicativo.

Em **Composições → Recuperação do encerramento**, confira as ações em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/session-lifecycle-recovery.mjs` em sessão
gráfica isolada. Tente encerrar uma sessão com turno ativo e mensagem
na fila. Acesse a conversa, responda à pergunta pendente e interrompa a
confirmação do encerramento. Verifique a sessão antes de retomar.
Recuse uma retomada e abra os detalhes no diálogo. Depois de recuperar
a sessão, confira o histórico e a aba ao reiniciar.

Em **Composições → Recuperação do arquivo**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/archive-recovery.mjs` em sessão gráfica
isolada. Corrija o prazo de zero para 21 dias. Recuse a prévia e
impeça a inspeção de um projeto. Confira o nome exibido, recupere a
pasta e atualize as pendências. Crie um arquivo antes de confirmar.
Revise a prévia atualizada, interrompa a resposta do arquivamento e
consulte o resultado. Recuse uma restauração, retome a atividade e
confirme que as alterações locais permaneceram após o reinício.

Em **Composições → Recuperação da memória**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/memory-recovery.mjs` em sessão gráfica
isolada. Recuse a leitura, interrompa a geração e simule falha de
autenticação. Autorize outra tentativa, edite o rascunho e recuse a
aprovação. Confira o texto após perder a resposta e reabrir o
aplicativo. Em outra atividade, dispense a memória durante a revisão
e compare o texto local com a decisão salva.

Em **Composições → Recuperação da limpeza**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/cleanup-recovery.mjs` em sessão gráfica
isolada. Recuse a leitura e a gravação do prazo. Após uma falha do
agendador, consulte o estado e confira que nenhuma pasta foi removida.
Em pastas descartáveis, recuse a remoção individual
e altere uma pasta depois da prévia de limpeza em lote. Confira o
motivo da preservação. Interrompa a resposta da limpeza e verifique
o pedido original. Confira os clones e o arquivo local ao reiniciar.

Em **Composições → Recuperação da exclusão**, confira as ações em PT
e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/deletion-recovery.mjs` em sessão gráfica
isolada. Use uma atividade descartável. Abra a prévia de limpeza e
cancele o diálogo de exclusão. Confira a recusa após uma mudança de
identidade da pasta ou do arquivamento. Simule a perda da resposta e
a indisponibilidade da consulta. Verifique o resultado sem repetir a
exclusão e confira as demais atividades ao reiniciar.

Em **Composições → Recuperação das raízes**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/roots-recovery.mjs` em sessão gráfica
isolada. Recuse a consulta dos projetos. Em pastas descartáveis,
impeça o acesso a uma delas e navegue em outra. Restaure a primeira
pasta e confira a recuperação. Escolha o commit local, corrija uma
falha de cópia e retome a preparação. Abra o menu com Shift+F10 e
confira o retorno do foco após recuperar a abertura do gerenciador
de arquivos. Recuse a abertura do editor e
a criação de terminal pelo menu da raiz. Interrompa a resposta da
criação, consulte o pedido e confira que o terminal só abriu uma vez.
Recuse a gravação da visualização e confira a recuperação após salvar
de novo e reiniciar o aplicativo.

Em Arquivos, expanda duas pastas aninhadas no Electron. A 100%, 125% e
150%, confira uma guia por ancestral e nenhuma sobre a seta da pasta atual.

Em **Composições → Recuperação da árvore**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/tree-recovery.mjs` em sessão gráfica
isolada. Compare uma raiz inacessível com uma pasta vazia. Recuse a
leitura de uma subpasta e depois a atualização de uma lista conhecida.
Interrompa a observação de alterações, modifique a pasta e confira o
conteúdo depois de retomar a observação e reiniciar o aplicativo.
Recuse a leitura do estado de um arquivo removido e a conferência do
rascunho de uma aba aberta antes da lixeira. Cancele com Escape e
confira que o arquivo permanece no disco.

Em **Composições → Recuperação de nomes**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/names-recovery.mjs` em sessão gráfica
isolada. Tente criar a pasta `worktrees` na raiz da atividade. Recuse
a criação de uma pasta e tente um nome de arquivo já ocupado. Corrija
o nome no campo. Pressione F2 para renomear um arquivo em edição.
Confira o rascunho, salve o texto e interrompa a resposta
após a alteração no disco. Confira a aba, o arquivo original e o novo
nome ao reiniciar.

Em **Composições → Recuperação de transferências**, confira as ações
em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/transfer-recovery.mjs` em sessão gráfica
isolada. Altere uma pasta recém-criada e tente desfazer. Recuse a
leitura da área de transferência, tente copiar uma pasta para dentro
dela mesma e mova um arquivo para um destino ocupado. Simule falta de
espaço após copiar o primeiro de dois arquivos. Interrompa a resposta
de uma movimentação e confira o resultado. Desfaça e refaça a ação.
Compare a origem e o destino ao reiniciar o aplicativo.

Em **Composições → Recuperação da lixeira**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/trash-recovery.mjs` em sessão gráfica
isolada. Modifique uma pasta, um arquivo e uma cópia antes de tentar
desfazer cada criação. Confira o conteúdo preservado. Simule uma
recusa e um envio parcial à lixeira. Revise os itens restantes antes
de confirmar. Interrompa a resposta, recolha o aviso com Escape e
confira o resultado na raiz da árvore. Compare as pastas ao reiniciar.

Em **Composições → Recuperação da busca**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/search-recovery.mjs` em sessão gráfica
isolada. Recuse a consulta em uma raiz e confira os resultados de outra.
Compare a busca completa sem correspondências com a leitura parcial
sem resultados. Confira os limites da listagem e da apresentação.
Repita a consulta sem redigitar o termo. Verifique se respostas
atrasadas ou com caminhos inválidos afetam a lista. Abra um arquivo
e confira a aba após reiniciar.

Em **Composições → Recuperação de terminais**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/terminal-list-recovery.mjs` em sessão
gráfica isolada. Recuse a consulta inicial e a atualização de uma
lista conhecida. Interrompa a resposta da criação e confira se existe
um único terminal. Corrija um nome recusado. Simule a recusa do
encerramento e a perda de resposta após um novo pedido. Confira a aba
antes e depois de confirmar o fim do processo e reabra o aplicativo.

Em **Composições → Recuperação do terminal**, confira o rodapé em PT e
EN a 320 px com cores forçadas. Em sessão gráfica isolada, execute
`node --test apps/desktop/test/terminal-view-recovery.mjs`. Interrompa
a leitura e confira a retomada do mesmo processo. Teste uma posição
inválida, a recusa do ajuste de tamanho e uma falha de cópia com texto
selecionado. Confira se verificar a entrega de uma tecla preserva a
sessão sem reenviar a entrada. Revise um comando recusado, confira os
detalhes e verifique o comportamento após encerrar o processo.

Em **Composições → Recuperação de documentos**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/file-view-recovery.mjs` em sessão gráfica
isolada. Recuse a reserva e a leitura inicial. Mova um arquivo aberto
antes e depois de editar o texto. Confira a cópia após interromper a
resposta da criação e verifique a edição depois de restaurar o arquivo.
Simule a perda da confirmação de salvamento e confira que houve um
único envio. Abra um binário e recuse a abertura da pasta. Teste a liberação da
reserva ao sair da aba e confira o resultado ao reabrir o aplicativo.

Em **Composições → Recuperação do código**, confira as ações em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/code-editor-recovery.mjs` em sessão gráfica
isolada. Recuse a leitura e a escrita de um rascunho sem título. Interrompa
a resposta após gravar e recuse a primeira verificação. Confira o texto,
a seleção, o foco e a quantidade de envios. Simule uma falha ao iniciar
o Monaco e confira o texto antes e depois de carregar o editor de novo.
Em arquivo com nome, recuse o salvamento e confira o conteúdo anterior
no disco. Verifique o estado antes de salvar novamente. Reabra o
aplicativo e confira o texto salvo e o rascunho sem título.

Em **Composições → Recuperação do Markdown**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/markdown-recovery.mjs` em sessão gráfica
isolada. Interrompa o carregamento do editor e confira a alternativa
em código. Compare uma imagem local ausente com um arquivo de imagem
inválido. Corrija a imagem, repita a leitura e confira o restante do
documento. Confira as ações de um diagrama inválido e o estado de um
arquivo binário com extensão Markdown. Recuse a leitura e o salvamento
de um documento. Recupere a edição e verifique o texto após reiniciar.

Em **Composições → Recuperação da imagem**, confira o aviso em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/image-recovery.mjs` em sessão gráfica
isolada. Compare a recusa da leitura com uma resposta inconsistente e
um SVG inválido. Teste a recusa e a perda de confirmação ao localizar a
pasta. Corrija a imagem no disco, confira as dimensões e alterne entre
ajuste à janela e tamanho real. Mova o arquivo e confira se a prévia e
os metadados antigos desaparecem. Devolva a imagem à pasta e verifique
a retomada automática em tamanho real. Confira a imagem após reiniciar.

Em **Composições → Recuperação da consulta**, confira o resultado em PT
e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/query-recovery.mjs` em sessão gráfica
isolada. Recuse a leitura do CSV e confira a recuperação. Consulte uma
coluna inexistente e confira o SQL preservado. Compare uma consulta só
com comentário, um resultado vazio e um resultado acima de 10.000
linhas. Repita o atalho durante a execução, altere a consulta e confira
se o editor ignora a resposta antiga. Teste uma resposta inconsistente
e arquivos JSON e Parquet inválidos. Verifique o diagnóstico e a
retomada após reiniciar.

Em **Composições → Recuperação de Salvar como**, confira o formulário
em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/save-as-recovery.mjs` em sessão gráfica
isolada. Recuse a atualização do rascunho e a lista de destinos.
Recupere os dois projetos e teste um nome inválido, um reservado,
um ocupado e um arquivo já aberto. Recuse a leitura de uma subpasta e
confira o nome, a pasta e o projeto. Recuse a gravação e interrompa a
resposta da tentativa seguinte. Confira a verificação sem nova escrita,
o texto e a aba depois de reiniciar.

Em **Composições → Divergência ao salvar como**, compare os textos e
salve uma cópia a 320 px em PT e EN. No Electron, depois da troca de
aba e antes da verificação, altere o destino externamente. Volte ao
editor, reabra a decisão e confira o conteúdo da cópia e do destino.
Confirme que a gravação original ocorreu uma única vez e que uma cópia
sem confirmação impede descartar o texto local.

Em **Composições → Recuperação de alterações pendentes**, confira o
diálogo em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/unsaved-recovery.mjs` em sessão gráfica
isolada. Recuse a leitura ao fechar a aba, depois o salvamento e o
descarte. Cancele e confira o texto no editor. Altere o arquivo no
disco e compare as versões. Recuse a criação da cópia e tente outra
vez. Interrompa a confirmação do salvamento e a primeira consulta do
resultado. Atualize o rascunho com o mesmo texto durante a confirmação.
Interrompa a resposta do descarte, pressione Escape e tente fechar a
aba de novo. Confira a pendência, a quantidade de envios e o texto ao
reabrir o documento.

Em **Composições → Recuperação de cópia**, confira as ações em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/draft-recovery.mjs` em sessão gráfica
isolada. Edite o rascunho e altere o arquivo no disco. Recuse a
leitura ao comparar e depois confira as duas versões. Recuse a criação
da cópia. Na nova tentativa, interrompa a resposta e a consulta do
resultado. Verifique a cópia na confirmação de fechamento. Mova o
original e teste a cópia com nome ocupado. Altere uma cópia antes de
confirmar o resultado e confira se outra cópia usa um nome disponível.
Reabra o aplicativo e confira os arquivos e rascunhos.

Em **Composições → Recuperação de trecho**, confira as ações em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/snippet-recovery.mjs` em sessão gráfica
isolada. Selecione um trecho e escolha uma conversa com texto digitado.
Simule uma sessão encerrada. Recuse a leitura e a gravação do rascunho.
Interrompa a confirmação após gravar e altere o rascunho antes de
verificar. Confira a seleção, a edição mais recente e uma
única inserção do trecho. Recuse a cópia pelo menu do Markdown. Reabra
o aplicativo e confira o rascunho e a ausência de envio ao agente.

Em **Composições → Recuperação da busca no conteúdo**, confira a barra
em PT e EN a 320 px com cores forçadas. Compare duas buscas em
**Composições → Buscas independentes**. Interrompa a leitura em apenas
um painel e confira a posição e os realces do outro.

Execute `node --test apps/desktop/test/find-recovery.mjs` em sessão
gráfica isolada. Use Ctrl+F no Markdown e na conversa. Compare uma
busca sem correspondências, uma leitura recusada e uma falha de realce.
Navegue com Enter e Shift+Enter. Feche com Escape e confira o foco, a
edição do documento e o rascunho da conversa. Reinicie e repita a busca
no documento com edição pendente.

Em **Composições → Recuperação do índice**, confira os avisos em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/changes-recovery.mjs` em sessão gráfica
isolada. Recuse a primeira leitura do Git, simule uma leitura parcial e
recuse a atualização de um estado conhecido. Interrompa a resposta após
preparar um arquivo. Compare o índice com os grupos exibidos antes e
depois de verificar a operação.
Recuse a retirada do índice e o descarte. Altere o arquivo durante a
confirmação e confira a preservação da nova versão. Cancele o envio
de um arquivo novo à lixeira. Reabra o aplicativo e confira o índice.

Em **Composições → Recuperação do commit**, confira os avisos em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/commit-recovery.mjs` em sessão gráfica
isolada. Pressione Ctrl+Enter com a mensagem vazia. Edite um arquivo
durante a confirmação de preparar tudo e confira a mensagem preservada.
Recuse o commit antes e depois de preparar os arquivos. Interrompa a
resposta de um commit concluído e confira o histórico antes e depois da
verificação. Reinicie o aplicativo e confira o índice e os commits.

Em **Composições → Recuperação do remoto da atividade**, confira os
avisos em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/remote-recovery.mjs` em sessão gráfica
isolada. Recuse a leitura inicial. Confira a opção de publicar a branch
e interrompa a resposta após um Push concluído. Compare o histórico e
a quantidade de envios antes e depois de verificar. Recuse o Pull e
confira a retomada por avanço direto. Troque o destino remoto e confira
a revisão antes de uma nova decisão. Reabra a atividade e confira a
branch. Com HEAD destacado, confira se Pull e Push estão desabilitados.

Em **Composições → Recuperação do diff**, confira as ações em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/diff-recovery.mjs` em sessão gráfica
isolada. Recuse a leitura inicial e a atualização da comparação.
Indisponibilize apenas a seção do índice e confira o patch local.
Compare versões completas indisponíveis com uma falha do editor.
Recuse a gravação do modo lado a lado, recupere a preferência e confira
o modo ao reiniciar. Compare um binário e um arquivo sem alterações.

Em **Composições → Recuperação da prévia da base**, confira os avisos
em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/base-preview-recovery.mjs` em sessão
gráfica isolada. Recuse a consulta da base e a abertura da prévia.
Altere um arquivo após abrir a confirmação e confira se a nova prévia
exige outra decisão. Interrompa a resposta da integração e a primeira
consulta de andamento. Confira a quantidade de integrações ao retomar
e verifique a base e as alterações locais ao reabrir a atividade.

Em **Composições → Recuperação do conflito**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/conflict-recovery.mjs` em sessão gráfica
isolada. Recuse a consulta da operação na aba de diff e depois a leitura
do conflito. Após recuperar, edite o resultado, recuse o pedido para
abortar e volte com Escape. Confira o texto antes
e depois de uma alteração externa. Interrompa a resposta da resolução
e a consulta seguinte. Verifique o índice e a quantidade de gravações.
Recuse a conclusão e confira a recuperação e o histórico ao reiniciar.

Em **Composições → Recuperação da integração**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/integration-recovery.mjs` em sessão
gráfica isolada. Interrompa a restauração com um arquivo novo em
colisão. Confira o conteúdo no disco e no stash. Simule um stash
ausente e confirme que a ação de preservação fica indisponível.
Cancele a confirmação com Escape. Recuse o encerramento e depois
interrompa a resposta e a verificação. Confira a quantidade de envios
e verifique o conteúdo das duas versões após reiniciar.

Em **Composições → Recuperação da assistência em conflitos**, confira os
avisos em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/guidance-recovery.mjs` em sessão gráfica
isolada. Simule agente indisponível, resposta inválida e perda da
resposta. Ao revisar a pergunta, confira o texto e a quantidade de envios.
Recuse a leitura de confirmação de uma proposta. Altere manualmente
um trecho antes de aplicar a sugestão e confira a edição, o arquivo
e o índice. Verifique o estado da integração ao reiniciar.

Em **Composições → Recuperação das verificações**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/checks-recovery.mjs` em sessão gráfica
isolada. Simule ausência da CLI, falha de login e remoto inválido.
Compare uma branch sem pull request, HEAD destacado e uma verificação
concluída com falha. Confira as revisões indisponíveis e o aviso
junto ao link relativo. Filtre os comentários por bots, interrompa a
consulta e confira os indicadores da lateral. Recuse o acesso e confira
a retirada dos dados antigos antes de recuperar a consulta.

Em **Composições → Recuperação do histórico da conversa**, confira os
avisos em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/conversation-recovery.mjs` em sessão
gráfica isolada. Recupere a detecção de agentes e digite um rascunho.
Recuse o pedido de acesso ao histórico. Interrompa o pedido seguinte e
a consulta. Verifique a permissão quando a conexão voltar. Autorize a
leitura e simule perda da resposta após a gravação. Confira a permissão
e o rascunho após reiniciar. Confirme que nenhuma mensagem foi enviada.

Em **Composições → Reconexão → Histórico**, confira o aviso
em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/reconnect-recovery.mjs` em sessão
gráfica isolada. Simule histórico indisponível, recuse a criação de
outra sessão e tente reconectar. Troque a causa para login necessário.
Confira as ações e os detalhes. Recuse a abertura do login e simule
perda da confirmação de reconexão. Verifique se a consulta preserva o
rascunho e confira a conversa ao reiniciar.

Em **Composições → Recuperação do histórico de mensagens**, confira os
avisos em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/timeline-recovery.mjs` em sessão gráfica
isolada. Compare interrupção, falha e limite de uso. Confira em
`npm run test:file-editor` que o turno concluído dispensa aviso mesmo
com evento repetido. Confira o rascunho ao voltar ao compositor. Recuse a cópia de uma
mensagem e repita a ação. Compare com uma falha de envio. Interrompa a
abertura de arquivo na resposta e na linha de uma ferramenta. Confira
a retomada e o histórico ao reiniciar.

Em **Composições → Recuperação do conteúdo rico**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/rich-content-recovery.mjs` em sessão
gráfica isolada. Compare um diagrama inválido com um válido. Recuse a
consulta das linguagens e a cópia do bloco. Confira as ações do terminal
após a recuperação. Simule perda de resposta da abertura para revisão
e verifique se recuperar o terminal mantém o comando sem executar.
Repita o teste com a execução de `printf` no terminal descartável. Confira
a saída e a quantidade de pedidos. Recuse o acesso a um arquivo citado
e confira a nova abertura.

Em **Composições → Recuperação de detalhes das ferramentas**, confira
os avisos em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/tool-details-recovery.mjs` em sessão
gráfica isolada. Compare falha e interrupção da ferramenta. Recuse a
consulta da saída e simule uma resposta inválida antes de recuperar.
Confira o trecho preservado. Recuse a abertura de um arquivo citado e o
cálculo do diff. Recupere a comparação e confira o aviso de trecho sem
posição. Reabra a conversa e confira o resultado da execução original.

Em **Composições → Recuperação de subagentes**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/subagent-recovery.mjs` em sessão
gráfica isolada. Compare as tarefas concluídas, interrompidas, com
falha e sem conclusão. Confira a tarefa sem vínculo na lateral e a
delegação no histórico. Abra uma aba cuja tarefa esteja indisponível.
Confira o diagnóstico e volte à conversa de origem. Verifique o
rascunho e o histórico após reiniciar.

Em **Composições → Conversa**, envie um texto longo. Confira o campo vazio
durante o envio e a volta do texto na primeira recusa. Envie de novo e
comece outro rascunho antes da confirmação. Confira se a edição permanece
e se a mensagem continua visível entre o fim de **Enviando** e a resposta.
No Electron, atrase o histórico da primeira mensagem até depois do recibo.
Confira se a mesma mensagem permanece uma única vez, sem voltar à tela de
comandos, até o agente começar a trabalhar.

Em **Composições → Recuperação do compositor**, confira os avisos em PT
e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/composer-recovery.mjs` em sessão gráfica
isolada. Recuse a gravação do rascunho e recupere o texto. Recuse o
envio e depois interrompa a consulta de confirmação. Verifique o recibo
após uma resposta perdida. Confira a quantidade de mensagens aceitas.
Recuse a interrupção do turno, retome a consulta e confira a mensagem
e o rascunho ao reabrir a conversa.

Em **Composições → Recuperação de anexos**, confira os avisos em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/attachment-recovery.mjs` em sessão
gráfica isolada. Cole e arraste imagens com um rascunho preenchido.
Compare formato incompatível, limites por arquivo e por mensagem e
imagem ilegível. Recuse o envio e confira o texto e as imagens aceitas.
Após enviar, recuse a leitura da miniatura e simule uma imagem inválida.
Recupere a imagem e confira a mensagem ao reiniciar.

Em **Composições → Recuperação de sugestões**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/mention-recovery.mjs` em sessão gráfica
isolada. Recuse a consulta de projetos, terminais e arquivos. Compare
uma lista parcial com uma consulta concluída sem correspondências.
Use F6 e confira o retorno ao campo. Troque o contexto do agente ao
consultar comandos e confira se a resposta antiga é descartada.
Verifique a inserção da sugestão e o rascunho ao reiniciar.

Em **Composições → Recuperação da fila**, confira os avisos em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/queue-recovery.mjs` em sessão gráfica
isolada. Remova um item enquanto o texto está em edição. Confira se o
texto fica disponível para cópia e se o próximo item permanece intacto.
Recuse uma edição, o envio imediato, a remoção e a retomada da fila.
Interrompa a confirmação de uma operação e verifique o resultado sem
repeti-la. Confira a ordem e o histórico ao reabrir a conversa.

Em **Composições → Recuperação do modo**, confira o aviso em PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/session-mode-recovery.mjs` em sessão
gráfica isolada. Recuse a troca para pedir aprovação e confira o modo
vigente. Interrompa a consulta do resultado e retome a verificação sem
solicitar outra troca. Durante um turno, confira o modo atual e o do
próximo turno. Cancele o agendamento. Teste `/status` com argumentos e
confira se a revisão mantém o texto. Verifique a sessão ao reabrir.

Em **Composições → Recuperação do modelo**, confira os avisos em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/model-recovery.mjs` em sessão gráfica
isolada. Simule JSON inválido. Reinicie a lista e confira a cópia local
dos dados originais. Recuse a gravação de favoritos. Confira filtro
e estrelas ao reabrir. Recuse as consultas de modelo e de esforço e
confira a escolha anterior. Recuse a aplicação e interrompa a confirmação
de uma troca. Verifique o resultado sem reaplicar e compare o modelo
efetivo antes e depois de reiniciar.

Em **Composições → Recuperação da troca**, confira os avisos em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/handoff-recovery.mjs` em sessão gráfica
isolada. Recuse a preparação e o cancelamento da prévia. Confira a
origem e o destino ao abrir nova revisão. Interrompa a confirmação,
simule falha do resumo e histórico extenso. Recuse uma consulta de
entrega, reabra a conversa e confira o recibo sem reenviar o contexto.
Recuse a retomada e revise uma nova conversa sem autorizar a troca.

Em **Composições → Recuperação de aprovações**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/approval-recovery.mjs` em sessão gráfica
isolada. Recuse o registro de uma negativa e confira a justificativa ao
revisar. Interrompa a consulta do resultado. Faça outro pedido expirar
durante a confirmação e verifique se a aprovação fica indisponível.
Simule a perda da resposta após aprovar e confira o recibo ao reabrir.

Em **Composições → Recuperação de perguntas**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/question-recovery.mjs` em sessão gráfica
isolada. Combine opções e texto livre. Troque de sessão e confira a
edição ao retornar. Recuse uma resposta por dígito e
confira a marcação ao revisar. Faça outro pedido expirar durante o envio.
Simule uma resposta concorrente e perda de confirmação. Confira o recibo
ao reabrir, sem repetir o envio.

Em **Composições → Recuperação do status**, confira os avisos em PT
e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/status-recovery.mjs` em sessão gráfica
isolada. Recuse a leitura da sessão e depois apenas a da conta. Confira
as cotas quando a sessão falhar e os dados da sessão quando o uso falhar.
Compare dados anteriores, ausência de cotas e resposta inválida. Recuse
a cópia e repita a ação. Confira o foco ao sair com Escape.

Em **Composições → Recuperação de habilidades**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/skills-recovery.mjs` em sessão gráfica
isolada. Compare a recusa do catálogo com uma busca sem correspondência
e a restrição do OpenCode no modo de aprovação. Simule leitura parcial
e resposta inválida no Codex. Recuse a cópia de caminho e repita a ação.
Insira uma habilidade pelo teclado e confira o rascunho ao reabrir.

Em **Composições → Recuperação do catálogo MCP**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/mcp-recovery.mjs` em sessão gráfica
isolada. Compare falha na leitura, configuração apenas do perfil e lista
vazia. Selecione um servidor com falha, um desativado e um ainda não
iniciado. Interrompa a atualização, confira as ações bloqueadas na lista
anterior e verifique o resultado sem repetir a recarga.

Em **Composições → Recuperação do login MCP**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/mcp-login-recovery.mjs` em sessão gráfica
isolada. Recuse a autenticação e gere um link de teste. Reconecte antes
de concluir e confira se o endereço antigo desaparece. Repita a leitura
de um recurso após uma recusa. Interrompa a confirmação da alteração do
servidor e confira o estado efetivo sem repetir a gravação.

Em **Composições → Recuperação da ferramenta MCP**, confira os avisos
em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/mcp-tools-recovery.mjs` em sessão gráfica
isolada. Use JSON incompleto e uma lista no lugar de um objeto. Confira
se ambos impedem o envio. Recuse uma leitura, recolha a ferramenta e
revise os argumentos. Provoque falhas em duas ferramentas. Confira
os nomes nos avisos, o foco em Revisar na segunda falha e o retorno
ao campo correto com os argumentos intactos, sem nova execução.
Simule uma resposta de erro e uma resposta inválida. Edite os argumentos
após uma leitura válida e confira se o resultado anterior desaparece.
Confirme que uma ferramenta de escrita não oferece botão de execução.

Em **Composições → Recuperação dos ajustes**, confira os avisos em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/settings-recovery.mjs` em sessão gráfica
isolada. Compare tamanho de fonte inválido e falha de gravação. Troque
de seção e volte ao campo. Interrompa a confirmação e confira o valor
salvo sem repetir a gravação. Recuse a restauração de um campo e
confira os demais valores após recuperar o padrão. Insira um valor inválido
no perfil de teste e confira o diagnóstico antes de corrigir o arquivo.

Em **Composições → Recuperação da fonte**, confira os avisos em PT e
EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/preference-fields-recovery.mjs` em sessão
gráfica isolada. Experimente 7, 8, 64 e 65 px. Confira o retorno ao
valor anterior pelo botão e por Escape. Altere o valor no perfil de teste
durante a edição e revise o campo. Recuse a gravação e a restauração do
padrão. Confira os valores ao reabrir as preferências.

Em **Composições → Recuperação dos padrões de sessão**, confira os
avisos em PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/session-defaults-recovery.mjs` em sessão
gráfica isolada. Recuse a detecção e a atualização do catálogo. Retire
o modelo salvo e depois o nível de esforço das opções disponíveis.
Confira as demais preferências e atualize a lista. Recuse a gravação
e a restauração. Em 500 × 620 px, interrompa a confirmação ao ocultar
as chamadas de ferramentas. Confira se o nome do campo, o valor e as
duas ações aparecem juntos, sem rolar o aviso. Use **Conferir** e
verifique se o Mirai lê o resultado sem repetir a gravação. Confira
o perfil ao reiniciar.

Em **Composições → Recuperação de atalhos**, confira os avisos em PT
e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/shortcut-recovery.mjs` em sessão gráfica
isolada. Limpe a captura, informe uma condição inválida e repita uma
atribuição. Compare o aviso de duplicidade com o conflito entre comandos.
Recuse uma gravação e a restauração. Interrompa a confirmação e confira
os arquivos antes e depois de verificar o resultado. Reinicie e confira
a combinação efetiva.

Em **Composições → Recuperação da aparência**, confira os avisos em
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/appearance-recovery.mjs` em sessão gráfica
isolada. Recuse as gravações de idioma, tema e cor. Confira o valor
efetivo ao cancelar e ao repetir. Interrompa a confirmação da posição
das atividades. Verifique o perfil sem gravar de novo. Recuse a aplicação
de idioma e cores na janela e confira o resultado após reiniciar.
Simule uma falha do canvas e recarregue as prévias. Informe no perfil
um tema indisponível e confira se a confirmação do tema padrão mantém
a cor de destaque personalizada.

Em **Composições → Recuperação do prazo**, confira PT e EN a 320 px
com cores forçadas. Execute
`node --test apps/desktop/test/archive-days-recovery.mjs` em sessão
gráfica isolada. Informe zero, uma fração e um prazo que ultrapasse a
data máxima. Troque de seção e recupere o valor anterior com Escape.
Confira o foco e o prazo gravado. Altere o perfil durante a digitação
e revise a escolha. Simule recusa e perda de confirmação da gravação.
Verifique o valor sem repetir a escrita. Restaure o padrão, reinicie
e confira o prazo. Teste também a correção de um prazo inválido no perfil.

Em **Composições → Recuperação da configuração avançada**, confira PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/advanced-recovery.mjs` em sessão gráfica
isolada. Recuse a abertura do arquivo pessoal e da referência padrão.
Recupere a leitura e confira se a referência permanece somente para leitura.
Abra JSONC inválido e corrija a sintaxe. Tente salvar uma preferência e um
atalho inválidos. Interrompa a gravação e depois a confirmação. Confira
o texto ao trocar de seção, a consulta sem nova escrita e o arquivo após
reiniciar.

Em **Composições → Recuperação de edições simultâneas**, confira PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/concurrent-settings-recovery.mjs` em sessão
gráfica isolada. Edite a mesma preferência em duas janelas e outra
preferência em apenas uma delas. Confira as versões apresentadas, a
preservação da alteração independente e a exigência de decidir cada
item. Cancele o descarte. Recuse uma gravação e perca uma confirmação.
Verifique o resultado sem repetir a escrita e confira os arquivos após
reiniciar. Repita a revisão em Atalhos, Aparência, Arquivamento e Avançado.

Em **Composições → Recuperação da importação**, confira PT e EN a
320 px com cores forçadas. Execute
`node --test apps/desktop/test/import-recovery.mjs` em sessão gráfica
isolada. Interrompa a leitura, depois abra um arquivo com sintaxe
inválida. Confira se o perfil permanece intacto. Compare uma prévia
sem itens compatíveis com outra que contém conflitos. Recuse a gravação
e confirme que a seleção permanece. Interrompa a confirmação de desfazer
e verifique o resultado sem nova gravação. Importe atalhos e confira
os arquivos após reiniciar.

Em **Composições → Recuperação da exportação**, confira PT e EN a
320 px com cores forçadas. Execute
`node --test apps/desktop/test/export-recovery.mjs` em sessão gráfica
isolada. Confira as omissões nas prévias de preferências e atalhos e
tente exportar um arquivo sem itens compatíveis. Cancele a escolha do
destino, depois recuse a gravação. Simule perda de confirmação e confira
o resultado sem repetir a escrita. Compare os arquivos exportados com
a prévia e confirme que o perfil ativo permaneceu intacto.

Em **Composições → Recuperação das atualizações**, confira PT e EN a
320 px com cores forçadas. Execute
`node --test apps/desktop/test/update-check-recovery.mjs` em sessão
gráfica isolada. Compare versão atual, pacote ausente, falha de rede e
limite de consultas. Confira o horário de liberação e a retomada após
o prazo. Interrompa a confirmação de uma consulta manual. Confira se
a verificação recupera o estado sem disparar outra consulta de versão.

Em **Composições → Recuperação da instalação**, confira PT e EN a
320 px com cores forçadas. Execute
`node --test apps/desktop/test/update-details-recovery.mjs` em sessão
gráfica isolada. Compare o aviso no rodapé e nas configurações. Simule
perda de resposta, download interrompido, falha de integridade e
bloqueio da instalação. Verifique o estado sem repetir a ação. Confira
a orientação se o aplicativo não reabrir e se o navegador não abrir a
página da versão. Confira o nome do pacote e o endereço de recuperação.

Em **Composições → Recuperação da revisão de comando**, confira PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/terminal-review-recovery.mjs` em sessão
gráfica isolada. Recuse a criação do terminal pelo bloco da conversa.
Consuma a revisão em outra operação e confira a edição local ao trocar
de aba. Envie somente espaços e confira a ausência de chamada ao serviço.
Recuse um envio válido, depois interrompa a confirmação. Verifique a
entrega sem repetir o comando e reabra o aplicativo mantendo o serviço.

Em **Composições → Recuperação do menu de blocos**, confira PT e EN a
320 px com cores forçadas. Execute
`node --test apps/desktop/test/markdown-block-recovery.mjs` em sessão
gráfica isolada. Digite `/zzzz`, apague as letras e confira a lista.
Feche com Escape, reabra e selecione um título com as setas. Simule
recusa e mudança da seleção antes de inserir. Confira a posição do
cursor, a ausência de blocos duplicados e o texto salvo após reiniciar.

Em **Composições → Recuperação da restauração de atalhos**, confira
PT e EN a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/shortcut-restore-recovery.mjs` em sessão
gráfica isolada. Atribua a outro comando a combinação original do
primeiro. Restaure o padrão, cancele com Escape e confira o foco e os
dois comandos. Recuse a gravação após confirmar. Interrompa a resposta
de outra tentativa e verifique o resultado sem gravar de novo. Reinicie
e confira se o segundo comando manteve sua combinação independente.

Em **Composições → Recuperação da edição de atalhos**, confira PT e EN
a 320 px com cores forçadas. Execute
`node --test apps/desktop/test/shortcut-pending-recovery.mjs` em sessão
gráfica isolada. Troque de comando durante a edição de uma combinação
inválida e de uma ocupada. Confira a volta ao campo com Escape.
Recuse a gravação e confira qual comando permanece em edição. Perca a
resposta de uma gravação. Feche o diálogo, recolha o grupo e verifique
o resultado sem gravar novamente. Confira os atalhos após reiniciar.

Em **Composições → Trabalho**, abra e feche abas e confira se o botão Nova aba
acompanha a última. Abra 20 abas, role a faixa e verifique se o botão continua
acessível ao lado do menu de abas ocultas.

Em **Ações → Catálogo**, conclua a detecção e confira os cinco nomes completos
na lateral em 800 e 556 px de conversa. Em 555 e 320 px, abra o menu de agentes.

Ao revisar o catálogo de modelos, compare o compositor, a configuração inicial
e os ajustes de sessão. Confira se descrições longas ocupam uma linha com
reticências e se o texto completo aparece ao passar o ponteiro. Pesquise e altere o esforço pelas setas. Verifique
os favoritos no compositor. No guia e nos ajustes, confira a busca sem estrelas
e a seleção direta na página. Confira as três etapas do guia, a ordem alfabética
em cada grupo de agentes e a troca da lista pelo menu em largura reduzida.
Abra o guia em Sessões e troque de agente e modelo. Confira a altura estável
do seletor, a ausência de moldura e a atualização do fundo só ao fechar.
Compare respostas imediatas e demoradas de modelos e esforço. O indicador
deve aparecer centralizado apenas quando a coluna sem dados esperar 200 ms.
Em **Catálogo com falhas**, confira um único aviso para os quatro agentes em
**Todos**, com uma orientação de login e outra de permissão. Abra os detalhes,
filtre por Codex e repita a consulta. Volte a **Todos** e confira que o Codex
e a orientação de login saíram do aviso. Repita as consultas
restantes e confira que o aviso desaparece sem alterar a seleção.
Com um agente que exige login, provoque falhas nas consultas de modelos
e de esforço. Confira que o aviso único orienta a entrar na conta uma
vez. Se o esforço falhar por falta de permissão, confira as duas orientações.
Em uma atividade de teste, mova a pasta temporariamente e reabra o seletor.
Escolha um modelo e um nível de esforço e clique em Aplicar. Confira que
Rascunhos continua indisponível e que o envio fica bloqueado. Restaure a pasta
original e confirme que a listagem de arquivos e o envio voltam a funcionar.
No OpenCode, selecione Enhanced com esforço alto e atrase a consulta de
Plain. Confira a espera e o retorno ao esforço padrão após a resposta.
Em alto contraste com movimento reduzido, confira a abertura do indicador
e o sinal de menos dos agentes ausentes na lista e no menu.
Abra o guia com uma prévia de agente ausente em Sessões. Detecte esse agente
no guia e salve outro modelo do agente original. Feche e reabra o guia
para confirmar que a prévia não substituiu a escolha.
Selecione um agente ausente em cinza e confira se o padrão foi preservado e se o
painel informa a ausência sem oferecer instalação. Confira o login de um
cliente detectado e a nova detecção após uma instalação externa.
Atrase dois agentes na primeira detecção e na repetição. Confira o carregamento
inicial e, na repetição, a ordem estável até a última resposta.
Simule uma falha de outro agente após o Codex ficar pronto. Confira se o
catálogo continua acessível e se o aviso aparece no agente que falhou.
Nos ajustes, restaure agente, modelo e esforço.
Confira a persistência dos padrões ao reabrir e o descarte de uma escolha
pendente no compositor com Escape.

Em Configurações, execute `node --test apps/desktop/test/settings.mjs` após o build.
Role Atalhos e busque “editor” na lateral. Troque a consulta por “terminal” e
confira o topo e o foco. Em Editor e terminal, informe zero, saia do campo e
volte ao tamanho de fonte original. Confira se o alerta desaparece e a descrição
continua vinculada. Compare com o prazo de Arquivamento. Em Aparência e idioma,
altere a posição da atividade e confira se Cores permanece no lugar.

Em **Composições → Reconexão**, confira Histórico, Login, Inicialização e Falha
em português e inglês, com 320 e 1440 px de largura e em alto contraste.
Use Tab e Enter para abrir os detalhes e acessar as ações. Confira se o
texto quebra sem ocultar os botões. Execute
`node --test apps/desktop/test/composer-commands.mjs` após o build.
Na janela mínima, acompanhe a mudança de causa entre tentativas e confira
se o aviso some e o rascunho permanece ao reconectar.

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
Repita nas variantes dos demais agentes conforme a [matriz](agent-commands.md).
Confira o filtro Só skills quando disponível, a inserção sem envio, o seletor
de modelo com `/model` nos cinco agentes e o aviso do OpenCode em Pedir aprovação.
Feche o seletor com Escape e reabra imediatamente com `/model`. A digitação
deve ir para a busca do seletor em todas as tentativas.
Em `/mcp`, alterne servidores, confira Configurado e Desativado e teste a
inserção de `/mcp show` no Copilot sem enviar a mensagem. Em **Copilot sem
comando MCP**, confirme que a lista de servidores e Atualizar continuam
disponíveis e que as ações de inserir `/mcp list` e `/mcp show` estão ausentes.

Na história **Segmentos**, alterne a visualização com teclado, confira o
nome acessível quando o texto estiver oculto e teste o bloqueio antes de
executar a consulta. Compare a troca de modo no editor, no diff, no uso da
assinatura e em MCP. Em **Trabalho**, meça o fechamento de aba com e sem
edição e os gatilhos dos menus. Em **Menus**, varie apenas o recuo do
painel e confirme que a altura das opções permanece estável.

Em **Composições → Comandos**, no Claude, digite `/usage` e pressione Enter. Confira o status, feche com Escape e repita com seta para baixo e Enter. Confira a inserção de `/usage-report` sem envio.

## Avisos de sessão

Em **Composições → Atividades**, abra **Busca** e confira o destaque
em **Testar atalhos**. Selecione a sessão pelo teclado. Confira a leitura
da linha, o foco, o alto contraste e o movimento reduzido nos dois idiomas.
Nas seis paletas, confira o contraste do título da atividade selecionada
e de **Aprovação pendente** com o destaque na intensidade máxima.

No Electron, abra a segunda sessão de uma atividade e troque de atividade.
Termine um turno da primeira sessão. Ao voltar, a segunda continua aberta
e a primeira pisca até ser selecionada. Confira a mesma situação com a
atividade recolhida, abas divididas e janela estreita. Com a janela em
foco, as sessões visíveis ficam em silêncio. Teste também falha, pergunta,
aprovação, interrupção e uma fila com duas mensagens.
Com dois pedidos pendentes na mesma sessão fora de vista, expire o mais
recente. Confira que o anterior continua destacado sem novo aviso do sistema.

Em **Composições → Notificações do sistema**, percorra as quatro opções
pelo teclado nos dois idiomas. Confira a descrição e a largura do seletor.
No Electron, abra **Configurações → Sessões**. Com **Atividade fora de
foco**, confira os avisos ao trocar de atividade e ao abrir **Arquivadas**
sem selecionar uma atividade. Nessa tela, o aviso da conversa anterior
deve permanecer até a leitura. Clique na notificação e confirme que ela
abre a sessão. Se outra sessão da mesma atividade tiver um aviso, confira
que apenas essa sessão continua piscando e o cabeçalho parou.
Com **Sessão fora de foco**, teste outra sessão da mesma
atividade e depois duas conversas visíveis lado a lado. Selecione
**Desativadas**, minimize a janela e confira que apenas as listas avisam.
Reabra o Mirai, verifique a escolha salva e restaure o padrão **Mirai
fora de foco**. A troca de opção deve manter os destaques sem repetir avisos.

Minimize o Mirai e clique na notificação do sistema. Confira a restauração
da janela, a sessão aberta e o fim do destaque. Repita com a entrega
bloqueada e verifique a lista. Reabra o aplicativo e confirme que o
histórico não produz avisos antigos.

No Windows, confira o nome **Mirai** e a andorinha no cabeçalho do
aviso. Troque de tema sem reiniciar, gere outro aviso e compare o
ícone com **Ações → Marca**. Repita com destaque personalizado e após
reabrir. Teste a instalação e o `npm start` com temas diferentes,
mantendo separados os dois remetentes nas configurações do Windows.

```sh
node --test apps/desktop/test/session-notifications.mjs
```

## Escolha do alcance

Reconstrua a tarefa e o resultado esperado a partir do pedido, das decisões
aprovadas, dos exemplos e de uma região equivalente. Retome achados e
cobertura anterior. Consulte as mudanças relevantes, inclusive arquivos novos.
Em auditoria, investigue também fora do diff. Prefira uma segunda leitura em
contexto limpo quando possível.

Informe modo, estados e limites. Use o menor alcance que cubra o pedido.
Amplie por risco ou mudança compartilhada e explique o motivo.

| Modo | Pergunta e condição de saída |
|---|---|
| `quick` | O ajuste preserva a interação? Confira o estado afetado e uma interação vizinha em uma passagem. Recheque uma vez se houver correção. |
| `feature` | A pessoa consegue concluir a tarefa? Percorra entrada, resultado, cancelamento, espera, vazio, bloqueio, erro, recuperação e reabertura aplicáveis. Confira foco e estado final. |
| `screen` | A tela continua utilizável? Compare hierarquia, ações, rolagem e sobreposições em larguras crítica e ampla, com painéis reduzidos e textos longos nos idiomas relevantes. |
| `component` | A mudança compartilhada funciona em outros usos? Compare contrato, exemplo, variantes e pelo menos dois consumidores em regiões ou densidades distintas. Inclua alto contraste e registre se não puder verificá-lo. Se houver menos usos, confira todos e informe o limite. |
| `category` | Quais equivalentes escapam ao padrão? Inventarie por finalidade em todo o escopo, incluindo alternativas locais e nativas. Classifique a cobertura de cada ocorrência e justifique exceções. |
| `theme` | O tema preserva os papéis de cor? Percorra as superfícies representativas nos temas solicitados. Confira seleção, foco, bordas, avisos, bloqueio e personalizações. Relate lacunas por tema. |
| `full` | Que inconsistências atravessam áreas? Liste áreas, estados e riscos. Percorra os seis focos, os fluxos críticos na plataforma real e todos os temas suportados. Registre evidência ou lacuna por superfície e tema. |

## Passagem comum

1. Localize o uso real, o contrato e o exemplo. Para inventários, siga
   exportações, imports, aliases e wrappers. Cruze com uma busca independente
   por ação, rótulo traduzido, ícone, controle nativo, papel acessível,
   evento ou estilo. Confronte contagens, exceções e histórias.
2. Abra o estado afetado com dados seguros. Compare o resultado renderizado
   com o exemplo e o uso equivalente. Exercite integrações no ambiente real.
   Se só houver código, registre a validação visual pendente.
3. Reproduza a tarefa. Observe legibilidade, cortes, teclado, retorno de foco,
   contraste e resposta à ação.
   Distinga texto visível exigido, dica, nome acessível, estado anunciado e
   comando executado. Inspecione árvore acessível, caixas e estilos computados
   se houver dúvida. Preserve evidências sem dados pessoais.
4. Em implementação, corrija a causa dentro do escopo e repita o cenário.
   Em auditoria somente de leitura, relate. Separe quebra de contrato,
   decisão visual em aberto e sugestão. Consulte referências aprovadas e
   leve escolhas novas de identidade ao responsável.

## Seis focos conforme o risco

Em `quick`, escolha só os itens ligados à mudança. Em `full`, percorra os seis.

1. **Reutilização.** Compare API, variantes e estilos locais. Rastreie medidas
   da escala ao papel semântico e ao controle. Procure redefinições, seletores
   internos e valores duplicados. Ao investigar acoplamento, varie um papel
   em cópia descartável e compare um consumidor afetado e outro independente.
2. **Geometria e densidade.** Meça alvo, desenho, alinhamento óptico,
   grupos e colunas. Teste menus nas bordas e após redimensionar.
   Diferencie zoom da aplicação, emulação e escala do sistema.
3. **Hierarquia e idioma.** Confira prioridade, truncamento e quebras com
   textos longos. Varie a largura do conteúdo além da janela.
4. **Interação.** Confira ponteiro, teclado, toque e gestos aplicáveis.
   Teste tabulação, setas, Home, End, Escape, confirmação, bloqueio de
   envio duplo e retorno de foco. Em listas, intercale grupos, filtre,
   esvazie e reabra. Compare ordem renderizada, destaque, rolagem, opção
   referenciada, prévia, seleção persistida e valor confirmado.
5. **Temas e acessibilidade.** Use WCAG 2.2 AA como referência. Confira
   contraste, sinais além da cor, alvos, foco, ordem de leitura e movimento
   reduzido. Compare normal, hover, foco, pressionado, desabilitado e espera.
   Diferencie automação, inspeção da árvore e uso de tecnologia assistiva.
6. **Coerência entre áreas.** Compare ações equivalentes. Confirme o motivo
   de diferenças intencionais. Retome casos antigos afetados por mudanças
   compartilhadas mesmo fora da área de origem.

Para risco de desempenho, observe listas extensas, digitação, troca de tema
e redimensionamento. Se houver lentidão ou mudança estrutural relevante,
investigue renderizações, quantidade de elementos e tamanho do pacote.

## Resultado e continuidade

Encerre ao percorrer os focos definidos ou identificar impedimentos.
Registre na tarefa, de forma proporcional ao alcance, os seguintes dados.

- Modo, escopo e ambiente relevante (plataforma, tema, idioma, largura e escala).
- Usos encontrados, só inspecionados, exercitados e pendentes, com limites da amostra.
- Para cada achado, classificação, local, estado, passos, observado, esperado
  com referência, impacto, evidência, correção proposta ou aplicada e rechecagem.
- Lacunas e próximo cenário reproduzível. Uma revisão curta pode caber em
  poucas linhas. Evite concluir conformidade geral por uma amostra.

Transfira decisões duráveis para contratos e exemplos. Se um problema
escapar ou voltar, investigue a causa, melhore o exemplo ou este roteiro
e teste a mudança em caso conhecido e controle válido. Ao mudar o alcance
do roteiro, exercite uma alteração pequena e uma auditoria de categoria.
Confira se outra sessão consegue identificar a cobertura e retomar lacunas.

## Atualização da base Git

Em perfil descartável, abra Alterações com um projeto local e outro com commits remotos. Cancele a prévia e confira o índice. Atualize com stash e provoque conflito. Confira a aba de diff em 500 × 480, teclado, rolagem e foco após cancelar o aborto. Reabra a atividade, combine trechos e conclua. Confira que um conflito do stash troca os rótulos e mantém o commit integrado. Repita o aborto em outro projeto.

Com agente simulado, abra Resolver com IA, compare as duas versões, aprove um trecho, edite outro no Monaco e aplique o lote. Confira o aviso de sugestão desatualizada e a preservação da edição manual.
