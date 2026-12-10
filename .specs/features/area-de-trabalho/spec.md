# Mirai workspace specification

**Approved**: 2026-12-10 - user: "sim"

As decisões e a investigação de Orca e T3 estão no [contexto](context.md).

## Problem Statement

A principal pode responder que a pasta da atividade é somente leitura ao receber um pedido de criação de arquivo. Abrir um arquivo ou terminal também substitui a conversa na área central. A pessoa precisa voltar à origem de cada item para continuar o trabalho.

## Goals

Pedir ao agente um CSV, abri-lo pelo link da resposta, alternar entre conversa, editor e terminal e retomar a atividade após sair do aplicativo. Gerenciar a criação, o arquivamento e a exclusão de atividades pelo mesmo espaço de trabalho.

## Out of Scope

| Item | Motivo |
| --- | --- |
| Copiar arquivos locais, histórico ou worktrees ao usar os repositórios de outra atividade | A pessoa pediu um novo ambiente de trabalho a partir da seleção da origem. |
| Preservar processos após reinício do sistema operacional | A persistência de processos solicitada cobre sair do Mirai e reabrir o aplicativo. |
| Novos provedores de agente | O Mirai integra Codex e Claude Code. |

## User Stories

### P1. Escolher o modo da sessão

**Acceptance Criteria**
1. WHEN a pessoa configura uma sessão delegada THEN o Mirai SHALL oferecer “Acesso total (YOLO)” entre os modos de criação.
2. WHEN uma segunda delegada em YOLO solicita edição de uma worktree já reservada por outra delegada em YOLO THEN o Mirai SHALL exibir à pessoa o aviso de conflito entre as duas tarefas.
3. WHILE o conflito entre as delegadas em YOLO persistir sem autorização explícita da pessoa o Mirai SHALL manter a segunda edição bloqueada.
4. WHEN a pessoa abre as configurações de criação de sessão THEN o Mirai SHALL oferecer “Somente leitura”, “Editar na atividade” e “Acesso total (YOLO)” como modos padrão.
5. WHEN a pessoa cria uma sessão THEN o Mirai SHALL permitir escolher seu modo antes de iniciá-la, com a preferência configurada como sugestão na criação direta.
6. WHILE a principal estiver no modo “Editar na atividade” o Mirai SHALL permitir que Codex e Claude Code criem, releiam e modifiquem arquivos na própria pasta da atividade, inclusive em uma atividade sem projetos.
7. WHILE a sessão estiver em “Somente leitura” o Mirai SHALL impedir a alteração de arquivos pelo agente.
8. WHEN o Mirai retoma uma sessão já configurada THEN o Mirai SHALL reaplicar o modo salvo para aquela sessão.

**Independent Test** — Com o Codex autenticado, solicitar à principal que grave a coluna `numero` com o valor `1953` em `numeros.csv` e confira seu conteúdo. Conferir o arquivo no disco da atividade antes e depois de retomar a sessão. O usuário escolheu validar o percurso real apenas no Codex. Os testes de contrato do adaptador Claude continuam aplicáveis.

### P1. Gerenciar atividades arquivadas

**Acceptance Criteria**
1. WHEN uma atividade passa de ativa a arquivada THEN o Mirai SHALL calcular seu vencimento a partir desse arquivamento.
2. WHEN a pessoa desarquiva uma atividade THEN o Mirai SHALL cancelar a exclusão automática agendada para aquele arquivamento.
3. WHILE a atividade estiver arquivada o Mirai SHALL oferecer a ação “Excluir agora”.
4. WHEN a pessoa conclui a ação “Excluir agora” numa atividade arquivada elegível para exclusão THEN o Mirai SHALL excluí-la imediatamente.
5. WHILE a pessoa ainda não tiver definido um prazo global o Mirai SHALL usar 15 dias como padrão para exclusão após arquivamento.
6. WHEN a pessoa salva um novo prazo nas configurações globais THEN o Mirai SHALL usar esse prazo como padrão ao abrir o formulário de arquivamento em qualquer ambiente.
7. WHEN a pessoa informa um prazo diferente ao arquivar uma atividade THEN o Mirai SHALL calcular o vencimento daquele arquivamento usando o prazo informado.
8. WHEN a pessoa escolhe um prazo específico no formulário de arquivamento THEN o Mirai SHALL preservar o valor da preferência global.
9. WHEN a pessoa altera o prazo global THEN o Mirai SHALL preservar a data de exclusão de cada atividade já arquivada, inclusive das que usaram o padrão anterior.
10. WHEN uma exclusão definitiva ocorre por ação manual ou por vencimento THEN o Mirai SHALL remover a pasta da atividade e seu conteúdo, incluindo os arquivos e as worktrees gerenciadas para aquela atividade.
11. WHEN uma exclusão definitiva ocorre por ação manual ou por vencimento THEN o Mirai SHALL remover do Mirai as conversas daquela atividade.
12. WHEN uma exclusão definitiva ocorre por ação manual ou por vencimento THEN o Mirai SHALL preservar os arquivos, as alterações locais e a branch em uso de cada clone original.
13. WHEN uma exclusão definitiva ocorre por ação manual ou por vencimento THEN o Mirai SHALL preservar as branches Git, inclusive as associadas às worktrees removidas.
14. WHEN a pessoa solicita arquivamento THEN o Mirai SHALL verificar os arquivos da atividade abertos no Mirai, as alterações sem commit (incluindo arquivos novos não rastreados) e as branches das worktrees com commits ainda não integrados à referência de origem.
15. IF a verificação encontrar pendências THEN o Mirai SHALL apresentar os arquivos ou branches afetados e pedir confirmação antes de arquivar.
16. WHEN a pessoa cancela o aviso de pendências THEN o Mirai SHALL manter a atividade ativa e sem vencimento.
17. WHEN uma atividade arquivada com pendências confirmadas vence ou a pessoa escolhe “Excluir agora” THEN o Mirai SHALL prosseguir com a exclusão sem pedir nova confirmação dessas pendências.
18. WHEN a pessoa solicita arquivar uma atividade com terminais em execução THEN o Mirai SHALL listar no aviso os terminais que serão encerrados, inclusive os que estão em segundo plano.
19. WHEN a pessoa confirma o arquivamento THEN o Mirai SHALL encerrar os terminais daquela atividade, preservando os processos das demais atividades.
20. WHEN a pessoa cancela o arquivamento THEN o Mirai SHALL manter em execução os terminais listados no aviso.
21. WHEN uma atividade é arquivada THEN o Mirai SHALL movê-la da lista “Atividades” para “Arquivadas”.
22. WHEN a pessoa desarquiva uma atividade THEN o Mirai SHALL devolvê-la à lista “Atividades”.
23. WHEN a pessoa abre “Arquivadas” THEN o Mirai SHALL indicar o vencimento das atividades com exclusão agendada.

### P1. Retomar abas por atividade

**Acceptance Criteria**
1. WHEN a pessoa alterna da atividade A para a atividade B THEN o Mirai SHALL exibir o conjunto de abas abertas de B.
2. WHEN a pessoa retorna à atividade A THEN o Mirai SHALL recuperar as abas que estavam abertas em A antes da troca.
3. WHEN a pessoa fecha e reabre o Mirai e volta a uma atividade THEN o Mirai SHALL recuperar o conjunto de abas daquela atividade tal como estava ao fechar o aplicativo, incluindo sessões, arquivos e terminais que estavam abertos.
4. WHEN a pessoa fecha uma aba de uma atividade THEN o Mirai SHALL remover essa aba do conjunto persistido daquela atividade.
5. WHEN a pessoa fecha pelo × a aba de um terminal em execução THEN o Mirai SHALL manter o processo do terminal em segundo plano.
6. WHEN a pessoa reabre um terminal que continua em execução após fechar sua aba THEN o Mirai SHALL reconectar a aba ao mesmo processo.
7. WHEN a pessoa escolhe “Encerrar terminal” THEN o Mirai SHALL encerrar o processo do terminal selecionado.
8. WHILE o explorador da direita estiver visível o Mirai SHALL listar os terminais abertos da atividade atual, inclusive os que estão em segundo plano com a aba fechada.
9. WHEN a pessoa seleciona um terminal no explorador da direita THEN o Mirai SHALL ativar a aba daquele terminal, reabrindo-a caso esteja fechada.
10. WHEN a pessoa aciona “Encerrar terminal” na lista do explorador THEN o Mirai SHALL retirar o terminal encerrado da lista de terminais abertos.
11. WHEN a pessoa abre Global 2 enquanto Global 1 está aberta THEN o Mirai SHALL exibir as duas conversas em abas da mesma faixa de “Globais”.
12. WHEN a pessoa alterna de “Globais” para uma atividade THEN o Mirai SHALL preservar o conjunto de abas de “Globais” para a próxima visita.
13. WHEN a pessoa sai completamente do aplicativo com terminais em execução THEN o Mirai SHALL manter esses processos em execução, inclusive os terminais cujas abas já estavam fechadas.
14. WHEN a pessoa reabre o Mirai com uma aba restaurada de terminal cujo processo continua em execução THEN o Mirai SHALL reconectar a aba ao processo original sem repetir o comando.
15. WHEN a pessoa reabre o Mirai após fechar a aba de um terminal que continua em execução THEN o Mirai SHALL disponibilizar o terminal no explorador da atividade, preservando a aba fechada.
16. WHEN a pessoa aciona o botão “+” após a última aba da atividade THEN o Mirai SHALL oferecer a escolha de sessão, arquivo ou terminal para abrir na faixa de abas.
17. WHEN a pessoa reabre o Mirai após sair com edições pendentes em uma aba de arquivo THEN o Mirai SHALL restaurar o texto editado na aba com a indicação “Não salvo”.
18. WHILE houver apenas um rascunho no editor o Mirai SHALL preservar o conteúdo do arquivo em disco até a pessoa acionar “Salvar”.
19. WHEN a pessoa seleciona outra aba ou atividade e retorna ao editor THEN o Mirai SHALL preservar o rascunho da aba.
20. WHEN a pessoa escolhe um item no seletor “+” THEN o Mirai SHALL focar a aba do item, abrindo-a se necessário e preservando as outras abas.
21. WHEN a pessoa fecha a última aba de uma atividade THEN o Mirai SHALL manter o controle “+” disponível para abrir a próxima.

**Independent Test** — Editar o CSV, alternar para outra atividade, fechar o Mirai e reabrir. Comparar os bytes em disco antes de salvar e conferir a atualização após “Salvar”. Em paralelo, manter um processo de terminal identificado e conferir o mesmo processo ao voltar.

### P1. Orientar-se pelo cabeçalho

**Acceptance Criteria**
1. WHEN a pessoa abre “Nova atividade” THEN o Mirai SHALL exibir uma única trilha de navegação com ambiente e “Nova atividade” na tela de `captures/01-nova-atividade.png`.
2. WHEN a pessoa abre o catálogo THEN o Mirai SHALL exibir uma única trilha com ambiente e “Projetos e grupos” na tela de `captures/02-projetos-e-grupos.png`.
3. WHEN a pessoa abre a conversa principal THEN o Mirai SHALL exibir uma única trilha no formato “Windows / Atividades / Teste-2 / Principal” usando o ambiente e os títulos reais na tela de `captures/03-conversa-atividade-teste-2.png`.
4. WHEN a pessoa abre um arquivo da atividade THEN o Mirai SHALL mostrar o nome do arquivo no último segmento da mesma trilha, como “Windows / Atividades / Teste-2 / numeros.csv”, na tela de `captures/04-arquivo-csv-atividade-teste-2.png`.
5. WHEN a pessoa abre uma global THEN o Mirai SHALL exibir uma única trilha com ambiente, “Globais” e título da conversa na tela de `captures/05-sessão-global.png`.
6. The Mirai SHALL identificar o ambiente por seu nome na trilha sem o ícone variável e sem expor o caminho interno da sessão ou do arquivo no cabeçalho.

### P1. Ler a resposta do agente e abrir arquivos

**Acceptance Criteria**
1. WHEN uma resposta contém Markdown THEN o Mirai SHALL renderizar títulos, listas, tabelas, citações, ênfase, código inline e blocos de código com suas respectivas semânticas.
2. WHEN a resposta contém uma frase entre marcas de destaque (`==frase==`) THEN o Mirai SHALL exibir a frase com marca-texto.
3. WHEN um bloco informa uma linguagem reconhecida THEN o Mirai SHALL exibir o código com realce de sintaxe e ação de cópia do bloco.
4. WHEN a pessoa aciona um link para arquivo da atividade ou worktree THEN o Mirai SHALL resolver o destino no ambiente da conversa e abrir ou focar a aba do arquivo correspondente.
5. IF o arquivo indicado estiver indisponível THEN o Mirai SHALL identificar o destino indisponível mantendo a conversa acessível.
6. The Mirai SHALL renderizar as mensagens sem executar instruções de shell ou scripts contidos nelas.

**Independent Test** — Abrir `numeros.csv` pelo link na resposta da principal, voltar à conversa e abrir o mesmo link novamente. Conferir a existência de uma única aba desse arquivo. Testar uma resposta com frase destacada e bloco de código.

### P1. Usar um comando sugerido no chat

**Acceptance Criteria**
1. WHEN o chat exibe um bloco de comando compatível com o shell da sessão THEN o Mirai SHALL apresentar três botões de ícone com descrições ao passar o mouse e nomes acessíveis: “Copiar”, “Revisar no terminal” e “Executar no terminal”.
2. WHEN a pessoa aciona “Copiar” THEN o Mirai SHALL copiar o conteúdo do bloco de comando para a área de transferência.
3. WHEN a pessoa aciona “Revisar no terminal” THEN o Mirai SHALL abrir a aba de um novo terminal na pasta da sessão de origem com o comando disponível para edição, aguardando Enter para executá-lo.
4. WHEN a pessoa aciona “Executar no terminal” THEN o Mirai SHALL executar o comando em um novo terminal na pasta da sessão de origem e exibir sua aba.

### P1. Cadastrar um clone em Projetos e grupos

**Acceptance Criteria**
1. WHEN a pessoa abre o cadastro de projeto THEN o Mirai SHALL oferecer um seletor de pasta para o caminho do clone no ambiente escolhido.
2. The Mirai SHALL usar o nome da pasta raiz do clone como nome do projeto no catálogo, inclusive para projetos cadastrados anteriormente.
3. The Mirai SHALL apresentar o formulário de cadastro sem o campo “Nome do projeto”.
4. WHEN a pessoa seleciona um clone Git válido THEN o Mirai SHALL listar no seletor de referência padrão as branches locais e remotas conhecidas por aquele clone.
5. WHEN a pessoa cadastra o projeto THEN o Mirai SHALL aceitar como referência padrão apenas uma branch selecionada na lista, sem entrada manual de referências.

### P1. Criar uma atividade com os repositórios de outra

**Acceptance Criteria**
1. WHEN a pessoa escolhe “Nova atividade com estes repositórios…” no menu de contexto da origem THEN o Mirai SHALL abrir o formulário “Nova atividade” com o ambiente, os projetos e suas referências preenchidos a partir da origem.
2. WHEN o formulário é aberto pela atividade de origem THEN o Mirai SHALL preencher os campos editáveis de provedor e modo de acesso com os valores da sessão principal de origem, inclusive YOLO quando configurado.
3. WHEN a pessoa altera título, seleção de projetos, referências, provedor ou modo de acesso nesse formulário THEN o Mirai SHALL manter essas alterações no rascunho da nova atividade até a confirmação.
4. WHEN a pessoa confirma “Criar atividade” THEN o Mirai SHALL criar uma atividade independente com os valores finais do formulário, uma conversa principal nova e worktrees próprias para os projetos selecionados.
5. The Mirai SHALL manter as conversas, o contexto e os arquivos da atividade de origem fora da nova atividade.
6. WHEN a pessoa abre “Nova atividade” diretamente THEN o Mirai SHALL apresentar o formulário sem o campo “Partir de atividade”.

## Assumptions & Open Questions

| Assunto | Comportamento | Fundamentação |
| --- | --- | --- |
| Modo inicial sugerido | Editar na atividade nas principais novas em uma instalação sem preferências | Resolve o caso do CSV e mantém YOLO como uma escolha explícita. |
| Arquivamentos anteriores à atualização | Conservar o vencimento existente, inclusive a ausência de agendamento de exclusão da atividade | O prazo global só preenche o formulário ao iniciar um novo arquivamento. |
| Dados e ambiente | Usar a identidade da atividade, do ambiente e do recurso para restaurar abas e rascunhos | Duas atividades ou ambientes podem conter arquivos e sessões com o mesmo nome. |
| Realce de frase | Aceitar a convenção `==texto==` | Permite ao agente marcar um trecho no texto que envia. |
| Trabalho do provedor | Respeitar as reservas de edição das atribuições e o estado arquivado durante a retomada | Regras existentes do Mirai e decisão explícita sobre YOLO. |

**Open questions: none.** As propostas de rótulo, sintaxe e modo inicial acima integram esta revisão.

## Requirement Traceability

| Requirement ID | Story | Status |
| --- | --- | --- |
| AGENT-01 | Escolher o modo da sessão e escrever na atividade | Implemented |
| ARCH-01 | Gerenciar atividades arquivadas | Implemented |
| TABS-01 | Retomar abas, terminais e rascunhos | Implemented |
| HEAD-01 | Orientar-se pelo cabeçalho | Implemented |
| CHAT-01 | Ler a resposta do agente e abrir arquivos | Implemented |
| TERM-01 | Usar um comando sugerido no chat | Implemented |
| REPO-01 | Cadastrar um clone em Projetos e grupos | Implemented |
| REUSE-01 | Criar uma atividade com os repositórios de outra | Implemented |

## Differences from the source

As capturas identificam o estado original de cada tela. O pedido especifica as mudanças abaixo. As ações do editor e do explorador continuam acessíveis.

| Capturas | Mudança solicitada | Decisão |
| --- | --- | --- |
| Todas | Remover o ícone variável do ambiente e usar uma única trilha. | y - AD-002 |
| Conversa de atividade, arquivo e conversa global | Reunir os níveis do título e retirar o caminho interno. As sessões e os arquivos passam a ter abas. | y - AD-002 |
| Nova atividade e navegação lateral | Retirar “Partir de atividade”. Expor a ação na atividade existente. Separar as atividades arquivadas. | y - AD-002 |
| Projetos e grupos | Derivar o nome da pasta, selecionar o clone e escolher uma branch na lista. | y - AD-002 |
| Conversa de atividade e global em largura estreita | Manter a lateral recolhível e o botão Navegação nas larguras de 649 e 701 px. | y - AD-004 |

As referências foram fornecidas para avaliar as inconsistências nos cabeçalhos. A conferência de C53–C57 verifica a trilha, as abas aplicáveis e o acesso às ações de cada tela. A revisão documenta à parte as diferenças de recorte, moldura nativa e dados do perfil de teste.

## Sources

- ![Nova atividade](captures/01-nova-atividade.png) - binding - Formulário de criação.
- ![Projetos e grupos](captures/02-projetos-e-grupos.png) - binding - Cadastro no ambiente escolhido.
- ![Conversa da atividade](captures/03-conversa-atividade-teste-2.png) - binding - Orientação na sessão principal.
- ![Arquivo da atividade](captures/04-arquivo-csv-atividade-teste-2.png) - binding - Identificação e salvamento do arquivo aberto.
- ![Conversa global](captures/05-sessão-global.png) - binding - Navegação para uma global.
- [Investigação e decisões](context.md) — código do Mirai e referências locais do Orca e do T3.
