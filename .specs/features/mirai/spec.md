# Mirai Specification

**Approved**: 2026-12-10 - user: "aprovo, mas aqui neste ambiente não vamos conseguir testar claude e nem macOs, então na hora da implementação, podem aparecer limitações dos cenários disponiveis, mas desolvama mesmo assim, mesmo quando não puder testar ponta a ponta"

## Problem Statement

Uma pessoa alterna entre atividades que compartilham clones e precisa recuperar os arquivos, conversas e alterações de cada uma. Uma instrução enviada ao chat errado ou uma edição na worktree de outra atividade pode comprometer trabalho em andamento. O Mirai dá a cada atividade uma pasta estável e coordena as sessões dentro dela.

## Goals

- Concluir uma atividade real com três apps no WSL, do pedido na global à resposta na principal.
- Demonstrar que duas atividades podem trabalhar sobre o mesmo clone sem interferir nas alterações locais uma da outra.
- Levar esse percurso ao segundo provedor, aos ambientes nativos e ao encerramento da atividade com preservação do trabalho.

## Out of Scope

| Item em avaliação | Limite da entrega |
| --- | --- |
| Comandos posteriores pela global, filas, cascata e perfis especializados | A global cria atividades. A coordenação acontece entre a principal e as adicionais do mesmo workspace. |
| Mapa de dependências, IDE avançada, navegador e cliente HTTP | O percurso usa arquivos, diffs, chat, terminal e abertura no VS Code. |
| OpenCode e outros provedores | O planejamento cobre Codex e Claude Code. |
| Canvas e rastreamento de edições externas | A interface usa sidebar e área central. A verificação de concorrência cobre atribuições de edição conhecidas pelo Mirai. |

## Assumptions & Open Questions

| Decisão | Comportamento escolhido | Fundamento | Confirmada? |
| --- | --- | --- | --- |
| Alcance | Seis fatias, segundo provedor, execução nativa e ciclo de encerramento | Design e confirmação das três recomendações | y |
| Entrega incerta | Suspender reenvio e permitir conferência no destino | Confirmação das três recomendações | y |
| Promoção da revisora | Permitir edição no mesmo chat, após verificar conflito | Confirmação das três recomendações | y |
| Encerramento | Arquivo preservado, limpeza manual e automática opcional com prazo após arquivamento | Respostas sobre limpeza e prazo | y |
| Memória | Geração opcional. A pessoa revisa e aprova o texto antes de salvá-lo | Escolha de resumo opcional revisado | y |
| Mistura de provedores | Escolha por sessão no mesmo workspace | Resposta sobre Codex e Claude Code | y |

**Open questions:** none. As escolhas de produto desta especificação estão registradas acima.

A engenharia verificará na prova real quais operações do cliente preservam ou substituem a conversa e quais evidências permitem recuperar uma confirmação perdida. O ensaio registra uma entrega inconclusiva quando o transporte não a comprova. Para esse caso, a pessoa já escolheu a conferência assistida.

## User Stories

### P1 — Chat Codex

A pessoa conversa com a principal e com a adicional em dois chats próprios do Mirai.

**Acceptance Criteria**

1. WHEN a principal delega uma tarefa THEN o Mirai SHALL abrir uma conversa adicional identificável com a instrução da principal.
2. WHEN a pessoa responde à pergunta no chat adicional THEN o Mirai SHALL entregar a resposta à sessão adicional que fez a pergunta.
3. WHEN a adicional conclui a tarefa THEN a principal SHALL usar o resultado em um único turno vinculado ao pedido de origem.
4. IF a conexão cai após o envio e há evidência da entrega THEN o Mirai SHALL associar a entrega existente ao pedido original uma única vez.
5. IF a entrega permanece incerta após reconexão THEN o Mirai SHALL manter o pedido pendente de conferência humana, com zero reenvios automáticos.
6. WHEN a pessoa abre uma entrega incerta THEN o Mirai SHALL mostrar a conversa de destino para conferir o ocorrido e decidir se ainda precisa de envio.
7. WHEN a pessoa alterna de chat durante o processamento THEN o Mirai SHALL continuar associando cada resposta ao destino original.

**Independent Test**: Delegar em uma pasta temporária. Responder na adicional com um dado exclusivo. Simular perda de confirmação antes e depois da entrega.

### P1 — Projetos e grupos

A pessoa registra uma vez seus clones e reutiliza seleções recorrentes.

**Acceptance Criteria**

1. WHEN a pessoa reabre o cadastro THEN o Mirai SHALL exibir cada clone registrado com seu ambiente, caminho e referência padrão.
2. WHEN a pessoa escolhe um projeto THEN o Mirai SHALL preencher a seleção com a referência padrão cadastrada.
3. WHEN a pessoa escolhe um grupo nomeado THEN o Mirai SHALL preencher a seleção com os projetos desse grupo.
4. WHEN a pessoa altera um grupo já utilizado THEN o Mirai SHALL preservar a seleção das atividades criadas anteriormente.

**Independent Test**: Cadastrar um clone, reiniciar o Mirai, reutilizar um grupo e alterar sua composição depois de usá-lo.

### P1 — Atividades, arquivos e retomada

A pessoa inicia uma investigação sem repo e volta a ela mesmo depois de renomeá-la ou fechar o aplicativo.

**Acceptance Criteria**

1. WHEN a pessoa informa um título THEN o Mirai SHALL mostrar o caminho de criação antes da confirmação.
2. The Mirai SHALL gerar o componente final do caminho em minúsculas, sem acentos, com palavras separadas por hífen e até 64 caracteres, usando `workspace` quando a conversão resultar vazia.
3. IF o nome estiver ocupado THEN o Mirai SHALL usar o primeiro sufixo disponível a partir de `-2`, respeitando os 64 caracteres inclusive em criações simultâneas.
4. WHEN a pessoa confirma uma atividade com zero projetos THEN o Mirai SHALL abrir a principal na pasta própria da atividade.
5. WHEN a pessoa renomeia a atividade THEN o Mirai SHALL exibir o novo título com a grafia digitada e manter o caminho original.
6. WHEN a pessoa confirma a seleção após retirar projetos ou trocar suas referências THEN o Mirai SHALL aplicar apenas a seleção final àquela atividade.
7. WHEN a pessoa parte de outro workspace THEN o Mirai SHALL usar somente a seleção atual de projetos como ponto de partida para novos checkouts.
8. WHEN a pessoa acrescenta um projeto THEN o Mirai SHALL iniciar a preparação na referência confirmada, preservando os arquivos e conversas da atividade.
9. WHEN a pessoa cria ou abre um arquivo na raiz ou em um projeto pronto THEN o Mirai SHALL abrir o arquivo do local escolhido na área central com o caminho visível.
10. The Mirai SHALL manter notas e resultados salvos fora de `worktrees/` fora dos checkouts Git dos projetos.
11. WHEN a pessoa reabre o Mirai THEN o Mirai SHALL restabelecer exatamente uma principal por workspace ativo e a navegação na atividade e conversa selecionadas.
12. WHEN a pessoa usa `/clear` ou `/new` THEN o Mirai SHALL preservar o papel da principal e o vínculo com as conversas anteriores mesmo que o identificador do provedor mude.
13. WHILE a pessoa não tiver pedido ou aceitado a leitura do histórico anterior ao reset, a principal SHALL usar apenas o contexto atual e os arquivos disponíveis.
14. IF o agente cair durante o uso THEN o Mirai SHALL tentar reconectar a sessão e indicar naquela sessão quando a recuperação exigir intervenção.

**Independent Test**: Criar uma atividade vazia, produzir uma nota, acrescentar um repo, abrir uma segunda atividade e reabrir a primeira.

### P1 — Preparação e uso das worktrees

Duas atividades podem usar o mesmo clone sem misturar branches, diffs ou configuração local.

**Acceptance Criteria**

1. WHEN a pessoa confirma vários projetos THEN o Mirai SHALL iniciar a preparação de cada inclusão independentemente de abrir sua pasta.
2. The Mirai SHALL manter uma inclusão por par workspace–projeto e no máximo uma worktree por inclusão.
3. WHEN o remoto fornece a referência escolhida THEN o Mirai SHALL criar a worktree sob `worktrees/` em uma nova branch de trabalho baseada no commit resolvido.
4. The Mirai SHALL preservar a branch e os arquivos em uso no clone cadastrado durante a preparação.
5. IF o remoto falhar e houver referência local utilizável THEN o Mirai SHALL mostrar o commit local em AguardaEscolha com as ações de usar aquele commit ou tentar novamente.
6. IF o remoto falhar sem referência local utilizável THEN o Mirai SHALL marcar o projeto como Falhou e permitir nova tentativa.
7. WHEN a preparação encontra `mirai.json` na raiz da worktree THEN o Mirai SHALL copiar cada arquivo de `worktree.copyFromLocalClone` do clone para o mesmo caminho relativo no checkout.
8. IF um caminho do manifesto escapar da origem ou do destino após resolver links THEN o Mirai SHALL rejeitar a cópia desse caminho.
9. IF um arquivo obrigatório estiver ausente THEN o Mirai SHALL identificar o caminho faltante no estado de falha do projeto.
10. WHEN o checkout e todas as cópias obrigatórias estiverem concluídos THEN o Mirai SHALL marcar a inclusão como pronta, inclusive quando o checkout dispensar manifesto.
11. WHEN a pessoa tenta de novo após preparação parcial THEN o Mirai SHALL retomar a mesma inclusão preservando a worktree criada e as alterações locais.
12. WHILE um projeto estiver em preparação, falha ou espera, o Mirai SHALL manter utilizáveis os projetos já prontos.
13. WHEN a pessoa consulta uma worktree pronta THEN o Mirai SHALL mostrar a referência de origem e o commit fixado na preparação.
14. WHEN a pessoa abre o diff, o terminal ou o VS Code para um projeto pronto THEN o Mirai SHALL usar o checkout da atividade e o ambiente desse workspace em cada ação.

**Independent Test**: Preparar dois checkouts do mesmo clone com trabalho pendente no original. Simular falha remota e falta de um arquivo durante a cópia.

### P1 — Conversas globais

A pessoa cria atividades a partir de conversas independentes.

**Acceptance Criteria**

1. WHEN a pessoa abre uma nova global no WSL THEN o Mirai SHALL iniciar a sessão em `~/mirai/` com histórico próprio e acesso à lista de workspaces.
2. WHEN a global cria uma atividade THEN o Mirai SHALL aplicar o mesmo cadastro, seleção e regra de caminho usados pela interface.
3. WHEN o pedido de criação inclui trabalho THEN o Mirai SHALL abrir a principal com objetivo, contexto relevante, projetos e referências da atividade.
4. WHEN o pedido solicita somente criar a atividade THEN o Mirai SHALL abrir a principal na raiz aguardando a primeira instrução.
5. WHEN uma criação global é retomada THEN o Mirai SHALL reencontrar a mesma atividade e reconhecer a mensagem inicial já entregue.
6. WHEN a pessoa reabre o Mirai THEN o Mirai SHALL disponibilizar cada conversa global existente com a respectiva identidade e histórico.

**Independent Test**: Abrir duas globais, criar pela primeira com objetivo, pela segunda sem objetivo e repetir o pedido de criação após uma desconexão.

### P1 — Sessões adicionais e concorrência

A pessoa distribui trabalho e intervém diretamente onde uma sessão precisa de orientação.

**Acceptance Criteria**

1. WHEN a pessoa inicia uma adicional na sidebar THEN o Mirai SHALL usar a raiz da atividade ou a worktree pronta correspondente à linha acionada.
2. WHEN a principal distribui uma atribuição THEN o Mirai SHALL vincular objetivo, intenção e worktrees à sessão de destino no mesmo workspace.
3. WHILE uma atribuição estiver em andamento, o Mirai SHALL identificar sessão, tarefa, worktree, intenção e estado na sidebar.
4. WHEN uma adicional pede uma decisão THEN o Mirai SHALL indicar a pergunta na sidebar e na delegação, inclusive após reinício enquanto a pergunta estiver pendente.
5. WHEN a pessoa pede à principal que encaminhe uma orientação THEN o Mirai SHALL entregá-la à mesma sessão que receberia a resposta direta.
6. WHEN uma sessão revisa uma worktree com edição em curso THEN o Mirai SHALL permitir a leitura.
7. IF o provedor não interceptar com segurança a mudança de leitura para edição THEN o Mirai SHALL manter a sessão em leitura até a pessoa acionar **Permitir edição** no próprio chat e passar pela verificação de conflito.
8. IF duas atribuições de edição concorrerem pela mesma worktree THEN o Mirai SHALL bloquear a segunda antes da escrita e apresentar à pessoa a worktree e as duas tarefas na conversa em uso.
9. WHEN a pessoa abre a sessão em andamento pelo aviso THEN o Mirai SHALL mostrar o chat da tarefa que já ocupa a worktree.
10. WHEN a pessoa autoriza a segunda edição THEN o Mirai SHALL vincular a autorização humana às atribuições em conflito antes de liberar a segunda escrita.
11. WHEN a pessoa recusa a segunda edição THEN o Mirai SHALL manter somente a edição original em andamento.
12. WHEN a adicional conclui após troca da conversa principal THEN o Mirai SHALL disponibilizar o resultado no workspace vinculado à delegação de origem.

**Independent Test**: Delegar para três apps, alternar de chat, promover uma revisão à edição e fazer duas atribuições de escrita simultâneas.

### P2 — Provedores e ambientes

A pessoa combina provedores em uma atividade e executa cada workspace no ambiente escolhido.

**Acceptance Criteria**

1. WHEN a pessoa trabalha pelo Windows com executor WSL THEN o Mirai SHALL executar Git, agentes e terminal na distribuição do workspace, inclusive para clones acessíveis por `/mnt/c/`.
2. WHEN a pessoa abre um workspace nativo em Windows, Linux ou macOS THEN o Mirai SHALL executar o percurso de chat, worktree, terminal e editor nesse ambiente.
3. WHEN workspaces Windows nativo e WSL coexistem na mesma máquina THEN o Mirai SHALL resolver cada ação no ambiente da atividade destinatária.
4. WHEN a pessoa cria uma sessão de workspace com Codex ou Claude Code THEN o Mirai SHALL usar o provedor escolhido para aquela sessão independentemente do provedor das demais.
5. WHEN a principal delega a uma adicional de outro provedor THEN o Mirai SHALL entregar o resultado à delegação de origem tanto de Codex para Claude Code quanto no sentido inverso.
6. WHILE houver uma pergunta ou conflito em sessões de provedores diferentes, o Mirai SHALL aplicar as mesmas regras de destino e autorização humana usadas na delegação com um único provedor.

**Independent Test**: Exercitar chat, Git, terminal e editor no WSL e em cada SO nativo. Repetir o percurso entre provedores nos dois sentidos.

### P2 — Remoção, encerramento e memória

A pessoa encerra atividades, mantém o que produziu e libera espaço das worktrees elegíveis.

**Acceptance Criteria**

1. WHEN a pessoa solicita remover um projeto de uma atividade ativa THEN o Mirai SHALL mostrar o projeto e a worktree afetados antes da confirmação manual.
2. WHEN a pessoa confirma a remoção de um projeto elegível THEN o Mirai SHALL retirar a inclusão e a worktree somente daquela atividade, preservando o cadastro do clone.
3. WHEN a pessoa encerra a atividade THEN o Mirai SHALL arquivá-la com arquivos e chats acessíveis e deixar de restabelecer sua principal como ativa.
4. WHEN a pessoa autoriza gerar a memória THEN o Mirai SHALL oferecer um rascunho para revisão considerando todas as conversas associadas à atividade, inclusive as anteriores a resets.
5. WHEN a pessoa aprova o texto revisado THEN o Mirai SHALL guardar essa versão com a atividade arquivada.
6. WHEN a pessoa dispensa o resumo ou descarta o rascunho THEN o Mirai SHALL permitir encerrar sem salvar memória.
7. WHILE a memória solicitada estiver em revisão, o Mirai SHALL preservar os arquivos de trabalho até a aprovação ou dispensa do resumo.
8. WHEN a pessoa solicita limpeza manual THEN o Mirai SHALL apresentar as worktrees previstas para remoção antes de pedir confirmação.
9. IF houver tarefa usando a worktree ou arquivo local que seria perdido THEN o Mirai SHALL preservar a worktree e identificar o impedimento, tanto na remoção individual quanto na limpeza manual ou automática.
10. The Mirai SHALL preservar branches, clone cadastrado, notas, resultados fora das worktrees, conversas e memória aprovada ao limpar worktrees.
11. WHILE a pessoa não ativar a limpeza automática com prazo em dias, o Mirai SHALL executar limpeza apenas por ação manual.
12. WHEN o prazo configurado desde o arquivamento vencer com o Mirai aberto THEN o Mirai SHALL recolher somente as worktrees elegíveis das atividades vencidas.
13. WHEN o Mirai reabre após o vencimento de um prazo ativo THEN o Mirai SHALL verificar novamente a elegibilidade antes de recolher as worktrees vencidas.
14. WHEN uma limpeza interrompida for retomada THEN o Mirai SHALL reconhecer as worktrees já removidas e reavaliar as que ainda existem.

**Independent Test**: Arquivar uma investigação sem commit e outra com resumo revisado. Comparar arquivos e branches antes e depois da limpeza manual e de uma limpeza vencida com o app fechado.

## Edge Cases

| Situação | Critérios que a cobrem |
| --- | --- |
| Perda de confirmação ou navegação durante o envio | CHAT-04 a CHAT-07 |
| Colisão de pasta, retomada ou reset | WS-03, WS-11 a WS-14 |
| Origem remota indisponível, manifesto parcial ou caminho que escapa por link | TREE-05 a TREE-12 |
| Corrida entre atribuições, permissão e resultado após reset | DEL-06 a DEL-12 |
| Limpeza interrompida, trabalho local ignorado pelo Git ou prazo vencido com app fechado | LIFE-09 a LIFE-14 |

## Verification Coverage

Claude Code e macOS fazem parte da implementação. Neste ambiente, exercitar o código de produção com testes de contrato do provedor e testes da seleção de caminhos, executáveis e diretórios do macOS. Onde houver suporte local, executar também os fluxos com ferramentas reais. Para cada cenário, registrar ambiente, provedor, tipo de teste e resultado. Uma combinação sem provedor real ou sem o sistema nativo fica com a validação ponta a ponta pendente. Essa pendência permite seguir com a implementação e as demais verificações.

| Dimensão | Como verificar dentro deste escopo |
| --- | --- |
| Entradas e limites | Conferir a geração de caminhos, os 64 caracteres com sufixo e a contenção dos caminhos do manifesto em WS e TREE. |
| Falhas parciais e dependências externas | Derrubar a conexão com o provedor e indisponibilizar o remoto Git. Conferir os estados por pedido e projeto em CHAT e TREE. |
| Repetição e duplicatas | Repetir entrega, preparação, criação global e limpeza após interrupção em CHAT, TREE, GLOB e LIFE. |
| Autorização e limites de uso | Conferir aceite para acessar histórico, promover uma revisão, permitir escrita concorrente e consolidar memória em WS, DEL e LIFE. Cotas por usuário não se aplicam ao aplicativo local de uma pessoa. |
| Concorrência e ordem | Disputar o mesmo nome de pasta e a mesma worktree. Trocar a conversa principal antes da chegada do resultado em WS e DEL. |
| Ciclo de vida e expiração | Conferir arquivamento, retenção e prazo de limpeza em LIFE. |
| Observabilidade | Conferir destino e estado da entrega, referência e commit do checkout, tarefa bloqueadora e autoria da autorização em CHAT, TREE e DEL. |
| Transições de estado | Exercitar preparação → espera ou falha → nova tentativa → pronta, leitura → edição e atividade ativa → arquivada em TREE, DEL e LIFE. |

## Requirement Traceability

Cada ID corresponde ao critério numerado na história indicada. P1 identifica o primeiro marco de produto no WSL. P2 identifica as entregas previstas depois dele. Os 77 critérios estão mapeados nas verificações do [plano de tarefas](tasks.md#checks).

| Requirement ID | História | Critério | Status |
| --- | --- | --- | --- |
| CHAT-01 | Chat Codex | 1 | Implementado e verificado localmente |
| CHAT-02 | Chat Codex | 2 | Implementado e verificado localmente |
| CHAT-03 | Chat Codex | 3 | Implementado e verificado localmente |
| CHAT-04 | Chat Codex | 4 | Implementado e verificado localmente |
| CHAT-05 | Chat Codex | 5 | Implementado e verificado localmente |
| CHAT-06 | Chat Codex | 6 | Implementado e verificado localmente |
| CHAT-07 | Chat Codex | 7 | Implementado e verificado localmente |
| PROJ-01 | Projetos e grupos | 1 | Implementado e verificado localmente |
| PROJ-02 | Projetos e grupos | 2 | Implementado e verificado localmente |
| PROJ-03 | Projetos e grupos | 3 | Implementado e verificado localmente |
| PROJ-04 | Projetos e grupos | 4 | Implementado e verificado localmente |
| WS-01 | Atividades, arquivos e retomada | 1 | Implementado e verificado localmente |
| WS-02 | Atividades, arquivos e retomada | 2 | Implementado e verificado localmente |
| WS-03 | Atividades, arquivos e retomada | 3 | Implementado e verificado localmente |
| WS-04 | Atividades, arquivos e retomada | 4 | Implementado e verificado localmente |
| WS-05 | Atividades, arquivos e retomada | 5 | Implementado e verificado localmente |
| WS-06 | Atividades, arquivos e retomada | 6 | Implementado e verificado localmente |
| WS-07 | Atividades, arquivos e retomada | 7 | Implementado e verificado localmente |
| WS-08 | Atividades, arquivos e retomada | 8 | Implementado e verificado localmente |
| WS-09 | Atividades, arquivos e retomada | 9 | Implementado e verificado localmente |
| WS-10 | Atividades, arquivos e retomada | 10 | Implementado e verificado localmente |
| WS-11 | Atividades, arquivos e retomada | 11 | Implementado e verificado localmente |
| WS-12 | Atividades, arquivos e retomada | 12 | Implementado e verificado localmente |
| WS-13 | Atividades, arquivos e retomada | 13 | Implementado e verificado localmente |
| WS-14 | Atividades, arquivos e retomada | 14 | Implementado e verificado localmente |
| TREE-01 | Preparação e uso das worktrees | 1 | Implementado e verificado localmente |
| TREE-02 | Preparação e uso das worktrees | 2 | Implementado e verificado localmente |
| TREE-03 | Preparação e uso das worktrees | 3 | Implementado e verificado localmente |
| TREE-04 | Preparação e uso das worktrees | 4 | Implementado e verificado localmente |
| TREE-05 | Preparação e uso das worktrees | 5 | Implementado e verificado localmente |
| TREE-06 | Preparação e uso das worktrees | 6 | Implementado e verificado localmente |
| TREE-07 | Preparação e uso das worktrees | 7 | Implementado e verificado localmente |
| TREE-08 | Preparação e uso das worktrees | 8 | Implementado e verificado localmente |
| TREE-09 | Preparação e uso das worktrees | 9 | Implementado e verificado localmente |
| TREE-10 | Preparação e uso das worktrees | 10 | Implementado e verificado localmente |
| TREE-11 | Preparação e uso das worktrees | 11 | Implementado e verificado localmente |
| TREE-12 | Preparação e uso das worktrees | 12 | Implementado e verificado localmente |
| TREE-13 | Preparação e uso das worktrees | 13 | Implementado e verificado localmente |
| TREE-14 | Preparação e uso das worktrees | 14 | Implementado e verificado localmente |
| GLOB-01 | Conversas globais | 1 | Implementado e verificado localmente |
| GLOB-02 | Conversas globais | 2 | Implementado e verificado localmente |
| GLOB-03 | Conversas globais | 3 | Implementado e verificado localmente |
| GLOB-04 | Conversas globais | 4 | Implementado e verificado localmente |
| GLOB-05 | Conversas globais | 5 | Implementado e verificado localmente |
| GLOB-06 | Conversas globais | 6 | Implementado e verificado localmente |
| DEL-01 | Sessões adicionais e concorrência | 1 | Implementado e verificado localmente |
| DEL-02 | Sessões adicionais e concorrência | 2 | Implementado e verificado localmente |
| DEL-03 | Sessões adicionais e concorrência | 3 | Implementado e verificado localmente |
| DEL-04 | Sessões adicionais e concorrência | 4 | Implementado e verificado localmente |
| DEL-05 | Sessões adicionais e concorrência | 5 | Implementado e verificado localmente |
| DEL-06 | Sessões adicionais e concorrência | 6 | Implementado e verificado localmente |
| DEL-07 | Sessões adicionais e concorrência | 7 | Implementado e verificado localmente |
| DEL-08 | Sessões adicionais e concorrência | 8 | Implementado e verificado localmente |
| DEL-09 | Sessões adicionais e concorrência | 9 | Implementado e verificado localmente |
| DEL-10 | Sessões adicionais e concorrência | 10 | Implementado e verificado localmente |
| DEL-11 | Sessões adicionais e concorrência | 11 | Implementado e verificado localmente |
| DEL-12 | Sessões adicionais e concorrência | 12 | Implementado e verificado localmente |
| PORT-01 | Provedores e ambientes | 1 | Implementado e verificado localmente |
| PORT-02 | Provedores e ambientes | 2 | Implementado e verificado por contrato local |
| PORT-03 | Provedores e ambientes | 3 | Implementado e verificado por contrato local |
| PORT-04 | Provedores e ambientes | 4 | Implementado e verificado por contrato local |
| PORT-05 | Provedores e ambientes | 5 | Implementado e verificado por contrato local |
| PORT-06 | Provedores e ambientes | 6 | Implementado e verificado por contrato local |
| LIFE-01 | Remoção, encerramento e memória | 1 | Implementado e verificado localmente |
| LIFE-02 | Remoção, encerramento e memória | 2 | Implementado e verificado localmente |
| LIFE-03 | Remoção, encerramento e memória | 3 | Implementado e verificado localmente |
| LIFE-04 | Remoção, encerramento e memória | 4 | Implementado e verificado localmente |
| LIFE-05 | Remoção, encerramento e memória | 5 | Implementado e verificado localmente |
| LIFE-06 | Remoção, encerramento e memória | 6 | Implementado e verificado localmente |
| LIFE-07 | Remoção, encerramento e memória | 7 | Implementado e verificado localmente |
| LIFE-08 | Remoção, encerramento e memória | 8 | Implementado e verificado localmente |
| LIFE-09 | Remoção, encerramento e memória | 9 | Implementado e verificado localmente |
| LIFE-10 | Remoção, encerramento e memória | 10 | Implementado e verificado localmente |
| LIFE-11 | Remoção, encerramento e memória | 11 | Implementado e verificado localmente |
| LIFE-12 | Remoção, encerramento e memória | 12 | Implementado e verificado localmente |
| LIFE-13 | Remoção, encerramento e memória | 13 | Implementado e verificado localmente |
| LIFE-14 | Remoção, encerramento e memória | 14 | Implementado e verificado localmente |

## Sources

- Comportamentos por fatia, ordem, entidades e decisões D1–D6. [Design do Mirai](../../../.design/mirai.md)
- Escolhas da pessoa sobre alcance, conferência de entrega, edição concorrente, limpeza, memória e provedores. [Contexto e decisões](context.md)

## Success Criteria

- [x] Na demonstração do chat, a principal usa exatamente uma vez o dado fornecido exclusivamente à adicional. Se a entrega ficar incerta, a pessoa consegue conferir o destinatário e o Mirai suspende o reenvio automático.
- [ ] Duas atividades abrem o mesmo projeto no VS Code em caminhos distintos, com branches e diffs independentes. A aplicação roda com a configuração copiada e o clone original mantém sua branch e arquivos.
- [x] Em atividade real no WSL, a pessoa acompanha três adicionais, responde a uma delas e confere o resultado e a autorização da edição concorrente.
- [ ] Os percursos de chat, Git, terminal e editor passam em cada ambiente suportado, com evidência de delegação entre Codex e Claude Code nos dois sentidos.
- [x] A atividade arquivada conserva artefatos, branches, chats e memória aprovada. Uma limpeza vencida recupera espaço das worktrees elegíveis e identifica as que ainda têm trabalho a preservar.
