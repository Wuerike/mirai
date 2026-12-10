# Mirai verification

**Verdict**: PASS

A revisão independente de `31c733e` identificou 14 achados. A coluna Closed registra o commit e a evidência de cada correção. O orquestrador conferiu os testes alterados e executou a suíte consolidada no código corrigido. Os exemplos independentes abaixo preservam o diagnóstico original.
**Proofs**: [Provas da revisão corrigida](proofs.md). Código de produção verificado em `cf10b81`.
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `tests/ui/chat.spec.ts:23` `CHAT-01 abre dois chats após a delegação` | yes |
| C2 | `tests/ui/chat.spec.ts:31` `CHAT-02 responde à adicional no próprio chat` | yes |
| C3 | `tests/core/delivery.test.ts:43` `CHAT-03 entrega um resultado em um turno da principal` | yes — correção F1 em `dcd794c` com prova consolidada. Diagnóstico em 31c733e: A principal simulada está livre durante toda a entrega. |
| C4 | `tests/core/delivery.test.ts:86` `CHAT-04 reconcilia confirmação perdida sem duplicação` | yes - reconcilia um envio externo após perda de confirmação e reabertura. |
| C5 | `tests/core/delivery.test.ts:95` `CHAT-05 suspende reenvios de uma entrega incerta` | yes - conta as tentativas antes e depois da reabertura. |
| C6 | `tests/ui/chat.spec.ts:47` `CHAT-06 abre a conversa da entrega incerta` | yes — correção F2 em `404c12f` com prova consolidada. Diagnóstico em 31c733e: A conferência só acontece antes de qualquer reset. |
| C7 | `tests/ui/chat.spec.ts:109` `CHAT-07 preserva o destino ao trocar de chat` | yes |
| C8 | `tests/ui/catalog.spec.ts:4` `PROJ-01 reabre cadastro com ambiente caminho e referência` | yes |
| C9 | `tests/ui/catalog.spec.ts:12` `PROJ-02 preenche a referência padrão do projeto` | yes |
| C10 | `tests/ui/catalog.spec.ts:19` `PROJ-03 seleciona os projetos do grupo` | yes |
| C11 | `tests/core/groups.test.ts:10` `PROJ-04 alterar grupo preserva seleção anterior` | yes |
| C12 | `tests/ui/workspace.spec.ts:15` `WS-01 mostra o caminho antes de confirmar` | yes |
| C13 | `tests/core/folder.test.ts:9` `WS-02 normaliza título vazio acentuado e longo` | yes - compara os componentes normalizados e o limite de 64. |
| C14 | `tests/core/folder.test.ts:21` `WS-03 reserva sufixos livres sob concorrência` | yes - disputa a reserva em três processos e atravessa o sufixo de dois dígitos. |
| C15 | `tests/ui/workspace.spec.ts:21` `WS-04 abre principal na raiz sem repos` | yes |
| C16 | `tests/ui/workspace.spec.ts:32` `WS-05 renomeia sem mudar a pasta` | yes |
| C17 | `tests/ui/workspace.spec.ts:44` `WS-06 usa só a seleção e as referências confirmadas` | yes |
| C18 | `tests/core/workspace.test.ts:11` `WS-07 deriva só a seleção da atividade original` | yes |
| C19 | `tests/ui/worktrees.spec.ts:30` `WS-08 acrescenta repo mantendo notas e conversas` | yes — correção F4 em `26a1926` com prova consolidada. Diagnóstico em 31c733e: As duas referências do novo projeto apontam para o mesmo commit. |
| C20 | `tests/ui/worktrees.spec.ts:146` `WS-09 abre o arquivo escolhido com caminho visível` | yes |
| C21 | `tests/core/worktrees.test.ts:287` `WS-10 mantém nota da raiz fora do Git` | yes |
| C22 | `tests/core/restore.test.ts:27` `WS-11 restaura uma principal e a navegação` | yes - reabre SQLite e os provedores e verifica tanto a principal de cada atividade quanto a adicional selecionada. |
| C23 | `tests/core/restore.test.ts:66` `WS-12 conserva papel da principal após clear e new` | yes - confere os dois comandos e os três identificadores externos. |
| C24 | `tests/core/restore.test.ts:90` `WS-13 exige aceite para ler histórico descartado` | yes |
| C25 | `tests/core/restore.test.ts:113` `WS-14 reconecta e sinaliza falha da sessão` | yes |
| C26 | `tests/core/worktrees.test.ts:37` `TREE-01 inicia todos os repos ao confirmar` | yes |
| C27 | `tests/core/worktrees.test.ts:53` `TREE-02 deduplica inclusão e worktree concorrentes` | yes |
| C28 | `tests/core/worktrees.test.ts:113` `TREE-03 cria nova branch no commit remoto resolvido` | yes - confere branch, commit e caminho dos dois checkouts por Git. |
| C29 | `tests/core/worktrees.test.ts:134` `TREE-04 preserva índice arquivos e branch do clone` | yes |
| C30 | `tests/ui/worktrees.spec.ts:62` `TREE-05 pede escolha explícita para usar commit local` | yes — correção F3 em `6ec83e4` com prova consolidada. Diagnóstico em 31c733e: A referência local testada é origin/main. HEAD também pode ser escolhido. |
| C31 | `tests/ui/worktrees.spec.ts:87` `TREE-06 oferece nova tentativa sem referência local` | yes |
| C32 | `tests/core/worktrees.test.ts:159` `TREE-07 copia cada arquivo do manifesto da worktree` | yes |
| C33 | `tests/core/worktrees.test.ts:176` `TREE-08 rejeita escape por links nas duas raízes` | yes - testa links estáveis na origem e no destino e o conteúdo externo. |
| C34 | `tests/core/worktrees.test.ts:198` `TREE-09 identifica o arquivo ausente` | yes |
| C35 | `tests/core/worktrees.test.ts:209` `TREE-10 só marca pronta após as cópias necessárias` | yes — correção F5 em `c5e1d8d` com prova consolidada. Diagnóstico em 31c733e: O único caso positivo da prova selecionada dispensa o manifesto. |
| C36 | `tests/core/worktrees.test.ts:233` `TREE-11 retoma a mesma worktree preservando edição local` | yes |
| C37 | `tests/ui/worktrees.spec.ts:101` `TREE-12 mantém pronto utilizável ao lado da falha` | yes — correção F6 em `c27badd` com prova consolidada. Diagnóstico em 31c733e: O processo do teste altera diretamente o checkout disponível. |
| C38 | `tests/ui/worktrees.spec.ts:134` `TREE-13 exibe referência e commit fixado` | yes |
| C39 | `tests/ui/tools.spec.ts:50` `TREE-14 abre as três ferramentas na worktree escolhida` | yes |
| C40 | `tests/ui/globals.spec.ts:20` `GLOB-01 abre globais independentes na raiz do ambiente` | yes — correção F7 em `e5ad805` com prova consolidada. Diagnóstico em 31c733e: O teste substitui a raiz e não consulta a lista de workspaces pela global. |
| C41 | `tests/core/globals.test.ts:38` `GLOB-02 usa o cadastro e a regra de criação da interface` | yes |
| C42 | `tests/ui/globals.spec.ts:50` `GLOB-03 abre principal com tarefa contexto e bases` | yes |
| C43 | `tests/ui/globals.spec.ts:61` `GLOB-04 abre principal sem iniciar tarefa implícita` | yes |
| C44 | `tests/core/globals.test.ts:61` `GLOB-05 retoma criação e reconhece entrega inicial` | yes |
| C45 | `tests/ui/globals.spec.ts:70` `GLOB-06 recupera identidades e históricos das globais` | yes — correção F8 em `c0e31ea` com prova consolidada. Diagnóstico em 31c733e: A recarga do navegador mantém o mesmo serviço e suas conexões. |
| C46 | `tests/ui/assignments.spec.ts:32` `DEL-01 inicia adicional na raiz ou na linha do projeto` | yes |
| C47 | `tests/core/assignments.test.ts:33` `DEL-02 vincula intenção e destino ao mesmo workspace` | yes |
| C48 | `tests/ui/assignments.spec.ts:41` `DEL-03 exibe sessão tarefa worktree intenção e estado` | yes |
| C49 | `tests/ui/assignments.spec.ts:48` `DEL-04 reencontra a pergunta na sidebar e na delegação` | yes |
| C50 | `tests/core/assignments.test.ts:63` `DEL-05 encaminha à mesma sessão da resposta direta` | yes |
| C51 | `tests/core/assignments.test.ts:89` `DEL-06 permite revisão durante outra edição` | yes |
| C52 | `tests/ui/assignments.spec.ts:62` `DEL-07 verifica conflito ao permitir edição` | yes — correção F9 em `609be9f` com prova consolidada. Diagnóstico em 31c733e: Verifica a reserva e a indicação na interface. Nenhuma escrita é tentada nesse chat antes e depois da promoção. |
| C53 | `tests/ui/assignments.spec.ts:102` `DEL-08 bloqueia a segunda escrita e identifica as tarefas` | yes |
| C54 | `tests/ui/assignments.spec.ts:112` `DEL-09 abre a sessão que ocupa a worktree` | yes |
| C55 | `tests/core/assignments.test.ts:109` `DEL-10 registra quem autorizou antes da escrita` | yes — correção F10 em `88eff1b` com prova consolidada. Diagnóstico em 31c733e: A autorização de duas worktrees só precisa incluir o primeiro bloqueio para a prova passar. |
| C56 | `tests/ui/assignments.spec.ts:119` `DEL-11 recusar preserva somente a edição original` | yes |
| C57 | `tests/core/assignments.test.ts:48` `DEL-12 conserva resultado na delegação após reset` | yes |
| C58 | `tests/ui/tools.spec.ts:82` `PORT-01 roteia ações para a distribuição do workspace` | yes - prova local com ponte WSL e provedor de contrato. A execução Windows nativa depende do ensaio externo. |
| C59 | `tests/core/native.test.ts:5` `PORT-02 seleciona ferramentas e diretórios dos três alvos nativos` | yes - contrato local das três plataformas, conforme a cobertura aprovada. |
| C60 | `tests/core/environments.test.ts:11` `PORT-03 separa destinos Windows e WSL coexistentes` | yes - contrato de roteamento com dois processos distintos e destino cruzado recusado. |
| C61 | `tests/ui/providers.spec.ts:4` `PORT-04 guarda o provedor escolhido por sessão` | yes — correção F11 em `1448007` com prova consolidada. Diagnóstico em 31c733e: A sessão Claude fica bloqueada e o teste só consulta rótulos e linhas de cadastro. |
| C62 | `tests/core/provider-router.test.ts:22` `PORT-05 entrega resultado entre provedores nos dois sentidos` | yes - contratos dos dois adaptadores com origem e destino invertidos. |
| C63 | `tests/core/provider-router.test.ts:46` `PORT-06 mantém pergunta e autorização em delegação mista` | yes - contratos dos dois adaptadores com arquivo real, conflito e orientação. |
| C64 | `tests/ui/lifecycle.spec.ts:16` `LIFE-01 mostra o projeto alvo antes da remoção` | yes |
| C65 | `tests/core/lifecycle.test.ts:229` `LIFE-02 remove somente a inclusão e worktree selecionadas` | yes |
| C66 | `tests/core/lifecycle.test.ts:32` `LIFE-03 arquiva sem restaurar a principal como ativa` | yes |
| C67 | `tests/core/lifecycle.test.ts:50` `LIFE-04 inclui chats anteriores ao reset na revisão autorizada` | yes |
| C68 | `tests/core/lifecycle.test.ts:70` `LIFE-05 salva somente a versão aprovada` | yes — correção F12 em `eb95279` com prova consolidada. Diagnóstico em 31c733e: Confere o texto persistido para a atividade, mas omite seu estado de arquivamento. |
| C69 | `tests/core/lifecycle.test.ts:86` `LIFE-06 encerra sem memória após dispensa ou descarte` | yes |
| C70 | `tests/core/lifecycle.test.ts:114` `LIFE-07 protege worktrees durante revisão da memória` | yes — correção F13 em `3c5f660` com prova consolidada. Diagnóstico em 31c733e: A prova consulta a prévia durante a revisão e nunca aciona a limpeza. |
| C71 | `tests/ui/lifecycle.spec.ts:42` `LIFE-08 exibe prévia antes da limpeza manual` | yes |
| C72 | `tests/core/lifecycle.test.ts:134` `LIFE-09 preserva checkout ocupado ou com arquivo local` | yes — correção F14 em `e1a0605` com prova consolidada. Diagnóstico em 31c733e: A prova inspeciona motivos na prévia e uma remoção individual. A limpeza automática descarta o motivo. |
| C73 | `tests/core/lifecycle.test.ts:250` `LIFE-10 preserva branch clone notas chats e memória` | yes |
| C74 | `tests/core/lifecycle.test.ts:301` `LIFE-11 exige ativação e prazo para limpeza automática` | yes |
| C75 | `tests/core/lifecycle.test.ts:320` `LIFE-12 limpa somente elegíveis no vencimento` | yes |
| C76 | `tests/core/lifecycle.test.ts:345` `LIFE-13 reavalia elegibilidade após prazo vencido fechado` | yes - reabre com um arquivo ignorado criado enquanto o aplicativo estava fechado. |
| C77 | `tests/core/lifecycle.test.ts:275` `LIFE-14 retoma limpeza sem repetir a remoção` | yes - interrompe após o Git e antes do commit SQLite e muda a elegibilidade do próximo checkout. |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| F1 — Resultado pendente se perde entre conclusão e reset (C3) | Experimento A abaixo. O destino da fila inclui a conversa expirada e flush continua chamando session(target). | Testar a ordem conclusão → fila → reset e completar exatamente um turno mantendo o pedido de origem. Preservar a distinção entre entregas ainda sem tentativa e envios incertos. | `dcd794c`, C3 / CHAT-03 passou. |
| F2 — Conferência de entrega incerta inacessível após reset (C6) | Experimento B abaixo. App.tsx agrupa a conferência por sessionKey, que exclui conversationId. O formulário envia a identidade atual. | Abrir o histórico do destino original no painel de conferência, aplicar a decisão à entrega pertinente e testar as duas decisões sem reenvio automático. | `404c12f`, C6 / CHAT-06 passou. |
| F3 — Um HEAD local válido é informado como indisponível (C30) | Experimento C abaixo. resolveBase.ts monta refs/heads/HEAD e refs/remotes/origin/HEAD e ignora o HEAD real do clone neste caso. | Resolver HEAD local, exibir o hash para escolha explícita e testar com branch de nome diferente de main e sem remoto. | `6ec83e4`, C30 / TREE-05 passou. |
| F4 — A prova de inclusão não distingue o checkout da referência selecionada (C19) | WS-08 cria outra no mesmo commit de main e testa o rótulo da referência. | Colocar um commit exclusivo em outra e verificar o HEAD ou o arquivo exclusivo no checkout adicionado. | `26a1926`, C19 / WS-08 passou. |
| F5 — Prontidão após a última cópia não é observada na prova selecionada (C35) | TREE-10 confere Pronta sem manifesto e Falhou com manifesto incompleto. TREE-07 cobre separadamente o conteúdo de um manifesto completo. | Acrescentar à prova selecionada a conclusão com todos os arquivos obrigatórios e verificar a prontidão e os arquivos. | `c5e1d8d`, C35 / TREE-10 passou. |
| F6 — Uso do projeto pronto ocorre fora do cliente na prova C37 | TREE-12 abre detalhes e usa writeFileSync no processo Playwright. Desabilitar a abertura de arquivos do projeto nessas condições preservaria a prova. | Ler ou salvar um arquivo por uma ação do projeto pronto enquanto os outros três estados coexistem. | `c27badd`, C37 / TREE-12 passou. |
| F7 — Acesso da global à lista de atividades e raiz padrão sem prova em C40 | GLOB-01 baseia a asserção em MIRAI_WORKSPACE_ROOT e não solicita mirai_catalog. | Criar uma atividade e solicitar a lista à global, conferindo identidade e seleção. Verificar a raiz WSL padrão usando um home temporário. | `e5ad805`, C40 / GLOB-01 passou. A global recuperou a atividade com o ID e a seleção cadastrados pelo serviço, e o processo do agente informou o diretório mirai no home temporário da distribuição. |
| F8 — A prova selecionada de retomada de globais recarrega só o navegador (C45) | GLOB-06 reabre a página. O teste complementar em core/globals.test.ts reabre o banco fora da interface. | Reiniciar o serviço pela fixture antes da recarga e conferir os destinos e históricos nas duas globais. | `c0e31ea`, C45 / GLOB-06 passou. Após a troca de PID do serviço, as duas globais recuperaram seus históricos e gravaram o turno seguinte nas respectivas threads originais. |
| F9 — A prova selecionada não testa escrita pela sessão promovida (C52) | DEL-07 consulta reservas e rótulos. PORT-06 testa separadamente a escrita real através de atribuições mistas. | Pedir a escrita ao mesmo chat antes da promoção, durante a decisão e após autorização e comparar o arquivo. | `609be9f`, C52 / DEL-07 passou. A mesma revisora tentou escrever no mesmo arquivo três vezes. O conteúdo original persistiu antes e durante a decisão e a edição chegou à worktree depois da autorização. |
| F10 — A prova aceita autorização com bloqueios omitidos (C55) | DEL-10 cria dois bloqueios, mas usa arrayContaining apenas para o primeiro depois de autorizar. | Comparar todas as atribuições e worktrees autorizadas com o conjunto exibido no conflito e conferir a ordem antes da escrita. | `88eff1b`, C55 / DEL-10 passou. O aviso, o registro de auditoria e o evento de autorização continham os dois bloqueios e seus destinos. A autorização precedeu a liberação, a instrução, o turno e a confirmação do arquivo escrito. |
| F11 — A escolha de provedor na interface não é exercitada no transporte Claude (C61) | PORT-04 deixa a segunda edição bloqueada e consulta os rótulos e a coluna provider. PORT-05 exercita os adaptadores em outro ponto de entrada. | Usar sessões que possam iniciar, enviar uma mensagem em cada uma e observar o provedor de contrato selecionado no mesmo percurso da interface. | `1448007`, C61 / PORT-04 passou. A seleção pela interface abriu sessões Codex e Claude. Cada sessão recebeu a resposta com sua própria identidade pelo transporte de contrato do respectivo adaptador, incluindo o CLI local conectado pelo Claude Agent SDK. |
| F12 — Estado de arquivamento da memória aprovada não é verificado em C68 | LIFE-05 compara apenas memory.read após reabrir o banco. | Conferir a identidade e o estado arquivado da atividade que contém a versão revisada. | `eb95279`, C68 / LIFE-05 passou. Após a reabertura, o ID e o título da atividade arquivada correspondiam à memória revisada. A segunda atividade continuou sem memória. |
| F13 — Preservação durante revisão de memória só é avaliada pela prévia (C70) | LIFE-07 inspeciona reason antes e depois de dispensar. A UI de LIFE-08 esconde confirmar enquanto há revisão. | Tentar executar a limpeza enquanto o rascunho está em revisão e verificar a integridade dos arquivos antes de aprovar ou dispensar. | `3c5f660`, C70 / LIFE-07 passou. A limpeza confirmada preservou os bytes e a branch durante a revisão. Depois da dispensa, uma nova confirmação removeu o mesmo checkout. |
| F14 — A limpeza por prazo descarta o impedimento detectado (C72) | CleanupScheduler.check filtra por impediment antes de chamar removeTrees. Uma worktree impedida não recebe motivo no resultado da execução automática. LIFE-09 só consulta a prévia desses casos. | Tornar o motivo da última verificação automática consultável e testar preservação e identificação do impedimento na remoção individual, na limpeza manual e na automática. Evitar repetição ilimitada do mesmo registro. | `e1a0605`, C72 / LIFE-09 passou. Os três modos preservaram a tarefa e o arquivo ignorado e identificaram ambos os impedimentos. A prévia mostrou o motivo do último ciclo automático após a reabertura. Três ciclos idênticos mantiveram a contagem de registros. A troca de impedimento atualizou o motivo e a retirada do arquivo permitiu a limpeza. LIFE-08 conferiu o motivo na interface. |

## Independent examples

Os exemplos usaram o serviço TypeScript de produção em 31c733e, SQLite temporário e o processo de contrato Codex. A resolução de referências usou Git real. Nenhuma prova agrupada foi reexecutada.

- **A.** A principal manteve um turno aberto. A adicional respondeu com violeta-418 e concluiu. O banco registrou queued. Após /new e um turno completo na nova conversa, o banco continuou em queued, o serviço registrou Destino de conversa inválido e o total de entregas foi zero.
- **B.** Um envio de âmbar-206 perdeu a confirmação e entrou em uncertain. Após /new, a ação de autorizar reenvio com a principal que o formulário exibe retornou Entrega incerta não pertence à conversa. O pedido permaneceu incerto.
- **C.** Um clone sem remoto, na branch release e com um commit, aceitou git rev-parse HEAD. O projeto foi cadastrado com referência HEAD. A preparação devolveu Falhou e localCommit nulo. A tela deveria oferecer o hash para escolha.

Os contratos de Claude Code e macOS seguem o tipo de verificação aprovado. O relatório não os contabiliza como percursos reais.
