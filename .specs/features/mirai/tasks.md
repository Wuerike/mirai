# Mirai Tasks

## Execution Protocol

Implementar com a skill `tlc-spec-driven`, em sequência, com um commit por tarefa incluindo os seus testes. Os locais abaixo identificam o componente principal. Cada tarefa inclui ligar o componente ao ponto de entrada usado pela pessoa, ajustar os contratos necessários e verificar o resultado pelo caminho de produção.

**Design**: [Arquitetura do Mirai](design.md)
**Status**: Done
**Approved**: 2026-12-10 - user: "aprovo, com subagentes"
**Build**: `(test -f package.json && npm run check) || (test ! -e package.json && test ! -d apps && test ! -d packages && test -z "$(git log -1 --format=%H -- package.json)" && git diff --check)`
**Run core**: `npm run test:core -- --reporter=verbose`
**Run ui**: `npm run test:ui -- --reporter=list`

## Test Coverage Matrix

O repositório começa com documentos de produto. A pessoa aprovou a criação dos comandos junto com a primeira tarefa. Usar npm workspaces, TypeScript, Vitest e Playwright. Fixar versões compatíveis, lockfile e pré-requisitos de navegador ao preparar o projeto.

| Camada | Teste | O que demonstra | Local | Comando previsto |
| --- | --- | --- | --- | --- |
| Regras e eventos | Unitário | Transições, limites, destino e decisões sobre escrita | Testes Vitest junto aos módulos | `npm run test:core` |
| Processo Node, SQLite e Git | Integração | Processo real, banco temporário em disco, reinício, Git temporário, arquivos modificados e falhas parciais | Testes de integração por componente | `npm run test:core` |
| Adaptadores | Contrato | Adaptador de produção com substituição apenas na fronteira do SDK, transporte ou processo externo. Conferir pedidos enviados e eventos observados. | Testes dos adaptadores | `npm run test:core` |
| React e cliente desktop | Interface | Ações, destino e estado após recarga pelo cliente real. Usar React com serviço Node temporário e ponte de teste no navegador. Testar preload e Electron reais nos ensaios de desktop disponíveis. | `tests/ui/` | `npm run test:ui` |
| Distribuição | Build e integração | Compilar os pontos de entrada e inspecionar conteúdo e inicialização dos pacotes locais | `apps/desktop/packaging/` | `npm run package:local` |
| Alvos reais | Percurso integrado | Identificar a combinação executada e o que aconteceu. Claude Code e macOS terão implementação e testes de contrato locais. O E2E real desses alvos segue pendente neste ambiente. | `tests/live/` | `npm run test:live -- <cenário>` |

## Gate Check Commands

| Gate | Comando e resultado esperado |
| --- | --- |
| quick | `npm run test:core` executa regras, contratos e integrações disponíveis sem depender de credenciais externas. |
| full | `npm run test:core && npm run test:ui` executa os testes locais e a interface. |
| build | `npm run check` executa compilação, typecheck e lint. A tarefa de pacote também executa `npm run package:local`. |
| live | `npm run test:live -- codex-chat`, `npm run test:live -- workspace-wsl` e `npm run test:live -- platforms` selecionam os ensaios quando implementados. Um erro observado reprova o cenário. Pré-requisito ausente gera registro de pendência com motivo. |

Antes de T1, o ramo de bootstrap do comando Build aceita apenas a árvore sem aplicação, sem manifesto prévio e com diff válido. A partir de T1 o build exige `npm run check`. Os scripts de T1 encadeiam os executores. Cada cenário real ganha seu corpo na tarefa indicada. As linhas de prova em Checks especificam os títulos esperados nos relatórios de testes futuros. Conferir títulos e marcadores contra a saída real durante a implementação. Uma prova de contrato estabelece o comportamento local do adaptador. O aceite real por plataforma usa a matriz do design.

## Execution Plan

As fases seguem a ordem do produto. Cada seta identifica uma dependência direta, inclusive quando a tarefa de origem pertence a uma fase anterior.

### Phase 1: Base do cliente e do serviço

Tarefas T1 a T7.

```
T1 → T2
T2 → T3
T2 → T4
T3 → T4
T4 → T5
T4 → T6
T5 → T6
T5 → T7
```

### Phase 2: Chat Codex e reconexão

Tarefas T8 a T12.

```
T2 → T8
T4 → T8
T3 → T9
T8 → T9
T9 → T10
T7 → T11
T10 → T11
T6 → T12
T11 → T12
```

### Phase 3: Cadastro e criação de atividades

Tarefas T13 a T19.

```
T3 → T13
T13 → T14
T7 → T15
T14 → T15
T4 → T16
T9 → T17
T14 → T17
T16 → T17
T15 → T18
T17 → T18
T10 → T19
T17 → T19
T18 → T19
```

### Phase 4: Preparação Git

Tarefas T20 a T25.

```
T17 → T20
T20 → T21
T21 → T22
T22 → T23
T23 → T24
T18 → T25
T24 → T25
```

### Phase 5: Ferramentas do workspace

Tarefas T26 a T31.

```
T17 → T26
T22 → T26
T26 → T27
T22 → T28
T4 → T29
T22 → T29
T6 → T30
T22 → T30
T25 → T31
T28 → T31
T29 → T31
T30 → T31
```

### Phase 6: Globais e delegações

Tarefas T32 a T39.

```
T8 → T32
T19 → T32
T17 → T33
T32 → T33
T10 → T33
T11 → T34
T33 → T34
T9 → T35
T19 → T35
T25 → T35
T10 → T36
T35 → T36
T35 → T37
T8 → T37
T11 → T38
T36 → T38
T37 → T38
T31 → T39
T34 → T39
T38 → T39
```

### Phase 7: Claude Code e ambientes nativos

Tarefas T40 a T46.

```
T8 → T40
T37 → T40
T35 → T41
T40 → T41
T10 → T42
T36 → T42
T37 → T42
T40 → T42
T41 → T42
T29 → T43
T30 → T43
T40 → T43
T6 → T44
T43 → T44
T44 → T45
T39 → T46
T42 → T46
T45 → T46
```

### Phase 8: Arquivamento, memória e limpeza

Tarefas T47 a T52.

```
T19 → T47
T47 → T48
T42 → T48
T37 → T49
T48 → T49
T24 → T50
T49 → T50
T50 → T51
T47 → T52
T48 → T52
T50 → T52
T51 → T52
```

## Task Breakdown

### T1: Preparar o projeto TypeScript

**What**: Preparar o projeto TypeScript.
**Where**: `package.json`
**Depends on**: None
**Requirement**: CHAT-01
**Tests**: integration + ui (fumaça dos pontos de entrada)
**Gate**: build — `npm run check`

**Done when**:

- [x] Uma instalação reproduzível compila os três pontos de entrada, executa lint e typecheck e descobre os testes de fumaça do serviço e da interface.
- [x] Passam pelo menos 2 testes específicos deste componente.

### T2: Definir o protocolo local

**What**: Definir o protocolo local.
**Where**: `packages/contracts/src/protocol.ts`
**Depends on**: T1
**Requirement**: CHAT-07, PORT-03
**Tests**: unit
**Gate**: quick — `npm run test:core`

**Done when**:

- [x] Rejeitar comandos inválidos, versões incompatíveis e respostas que não correspondam à operação e ao ambiente.
- [x] Passa pelo menos um teste específico deste componente.

### T3: Persistir eventos e destinos

**What**: Persistir eventos e destinos.
**Where**: `apps/service/src/storage/database.ts`
**Depends on**: T2
**Requirement**: CHAT-03, CHAT-07, WS-11
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Migrar um SQLite em disco, reabrir e recuperar os mesmos eventos ordenados e destinos sem repetir chaves de operação.
- [x] Passa pelo menos um teste específico deste componente.

### T4: Iniciar ou reencontrar o serviço por ambiente

**What**: Iniciar ou reencontrar o serviço por ambiente.
**Where**: `apps/service/src/server.ts`
**Depends on**: T2, T3
**Requirement**: CHAT-07, WS-14, PORT-03
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Duas conexões simultâneas usam a mesma instância. Desanexar um cliente mantém o processo e uma nova conexão recupera eventos.
- [x] Passa pelo menos um teste específico deste componente.

### T5: Conectar a janela pelo preload

**What**: Conectar a janela pelo preload.
**Where**: `apps/desktop/src/main.ts`
**Depends on**: T4
**Requirement**: CHAT-01, PORT-03
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Abrir a janela com o renderer isolado, validar origem e expor somente comandos e assinatura do protocolo. Reabrir a janela sem reiniciar o serviço.
- [x] Passa pelo menos um teste específico deste componente.

### T6: Ligar o cliente Windows ao WSL

**What**: Ligar o cliente Windows ao WSL.
**Where**: `apps/desktop/src/wslBridge.ts`
**Depends on**: T4, T5
**Requirement**: PORT-01, PORT-03
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Escolher distribuição explícita, iniciar a ponte e recuperar o mesmo serviço após queda do transporte. Verificar caminhos Linux e em /mnt/c/ com espaços.
- [x] Passa pelo menos um teste específico deste componente.

### T7: Montar a navegação React

**What**: Montar a navegação React.
**Where**: `apps/ui/src/App.tsx`
**Depends on**: T5
**Requirement**: CHAT-01, CHAT-07
**Tests**: e2e (Playwright)
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Navegar entre sessões identificadas, apresentar estado vazio ou desconectado e associar eventos atrasados ao item de origem.
- [x] Passa pelo menos um teste específico deste componente.

### T8: Implementar o adaptador Codex

**What**: Implementar o adaptador Codex.
**Where**: `apps/service/src/providers/codex.ts`
**Depends on**: T2, T4
**Requirement**: CHAT-01, CHAT-02, WS-12, WS-14
**Tests**: integration (contrato)
**Gate**: quick — `npm run test:core`

**Done when**:

- [x] Usar App Server real em produção, negociar versão e converter eventos de thread, turno, pergunta e resultado. Exercitar erro do processo e retomada com o ID persistido.
- [x] Passa pelo menos um teste específico deste componente.

### T9: Despachar uma delegação pela principal

**What**: Despachar uma delegação pela principal.
**Where**: `apps/service/src/sessions/delegate.ts`
**Depends on**: T3, T8
**Requirement**: CHAT-01, DEL-02
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Uma chamada da ferramenta da principal cria uma adicional no mesmo workspace e entrega a instrução no diretório de teste. Rejeitar destino alheio.
- [x] Passa pelo menos um teste específico deste componente.

### T10: Entregar o resultado uma vez

**What**: Entregar o resultado uma vez.
**Where**: `apps/service/src/sessions/delivery.ts`
**Depends on**: T9
**Requirement**: CHAT-03, CHAT-04, CHAT-05
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Perder a confirmação antes e depois da entrega, reiniciar o serviço e conferir os turnos no destino. Com evidência, recuperar o resultado uma vez. Sem evidência, suspender o reenvio.
- [x] Passam pelo menos 3 testes específicos deste componente, incluindo CHAT-03, CHAT-04, CHAT-05.

### T11: Operar os dois chats na interface

**What**: Operar os dois chats na interface.
**Where**: `apps/ui/src/chat/Conversation.tsx`
**Depends on**: T7, T10
**Requirement**: CHAT-01, CHAT-02, CHAT-06, CHAT-07
**Tests**: e2e (Playwright)
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Responder com dado exclusivo na adicional, trocar de chat durante o envio e abrir o destinatário do pedido incerto. A principal usa o resultado sem retransmissão manual.
- [x] Passam pelo menos 4 testes específicos deste componente, incluindo CHAT-01, CHAT-02, CHAT-06, CHAT-07.

### T12: Executar a prova de duas conversas

**What**: Executar a prova de duas conversas.
**Where**: `tests/live/codex-chat.ts`
**Depends on**: T6, T11
**Requirement**: CHAT-01, CHAT-02, CHAT-03, CHAT-04, CHAT-05
**Tests**: integration + percurso real por disponibilidade
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Produzir um roteiro repetível que confira o destinatário e conte resultados. Exercitar perda de confirmação e registrar separadamente reset, compactação, retomada e o resultado do ensaio real.
- [x] Passa pelo menos um teste específico deste componente. O ensaio registra resultado e ambiente separadamente.

**Ensaio de 10/12/2026.** Base `09cdd1c` com as alterações de T12. WSL2 Linux 6.18.33.2, Electron 45.7.0 via WSLg, Node 24.21.0, Codex CLI 0.175.0. Pastas temporárias com conteúdo sintético. O roteiro completo é `npm run test:live -- codex-chat`. O terceiro argumento opcional seleciona `chat` ou `lifecycle`.

| Percurso | Resultado observado |
| --- | --- |
| Chat real, gpt-6.2-astra | A pessoa abriu a principal pela pasta. A ferramenta abriu Pesquisa. Após a pergunta, o Electron fechou, abriu novamente no mesmo serviço e aceitou o dado exclusivo na adicional. A principal usou o dado no turno de resultado. O histórico real confirmou um único turno vinculado. |
| Perda antes do envio | O transporte interrompeu a solicitação antes de encaminhá-la ao Codex. O Mirai abriu a conferência na principal. Recarregar a janela manteve zero reenvios. A pessoa autorizou um reenvio. |
| Perda após o envio | O transporte encaminhou o resultado ao Codex e suprimiu a confirmação. O Mirai vinculou a evidência externa à delegação e confirmou uma única entrega. A primeira tentativa de verificação encontrou uma contagem zero. A correção relê o histórico ao terminar o turno. O percurso completo passou após o ajuste. |
| Reset do provedor, gpt-6.2-sol | Abrir uma thread nova retornou outra identidade. O reset da sessão lógica do Mirai será exercitado em T19. |
| Retomada e compactação, gpt-6.2-sol | Um segundo processo retomou a mesma thread com o turno anterior. O item de compactação do protocolo confirmou a compactação na mesma thread e o turno continuou consultável. |
| Limites observados | Com gpt-6.2-sol, a sondagem inicial parou sem pergunta em 150 s e a repetição no Electron parou após o envio da resposta exclusiva em 150 s. Com gpt-6.2-astra, o chat completou o percurso. O cliente Windows nativo com ponte WSL permanece pendente neste ambiente. |

### T13: Cadastrar clones e referências

**What**: Cadastrar clones e referências.
**Where**: `apps/service/src/projects/catalog.ts`
**Depends on**: T3
**Requirement**: PROJ-01, PROJ-02
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Reabrir o cadastro de dois ambientes e obter o caminho e a referência padrão do clone correto.
- [x] Passa pelo menos um teste específico deste componente.

### T14: Salvar e aplicar grupos

**What**: Salvar e aplicar grupos.
**Where**: `apps/service/src/projects/groups.ts`
**Depends on**: T13
**Requirement**: PROJ-03, PROJ-04
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Editar o grupo após a primeira seleção e demonstrar cópias independentes com a composição de cada momento.
- [x] Passa pelo menos um teste específico deste componente, incluindo PROJ-04.

### T15: Editar o cadastro na interface

**What**: Editar o cadastro na interface.
**Where**: `apps/ui/src/projects/Catalog.tsx`
**Depends on**: T7, T14
**Requirement**: PROJ-01, PROJ-02, PROJ-03
**Tests**: e2e (Playwright)
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Cadastrar clone e grupo pela UI, reabrir a tela e escolher o grupo para uma atividade.
- [x] Passam pelo menos 3 testes específicos deste componente, incluindo PROJ-01, PROJ-02, PROJ-03.

### T16: Reservar a pasta de atividade

**What**: Reservar a pasta de atividade.
**Where**: `apps/service/src/workspaces/folder.ts`
**Depends on**: T4
**Requirement**: WS-01, WS-02, WS-03
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Conferir prévia e reserva com títulos acentuados, vazios após conversão e longos. Disputar o mesmo caminho, respeitando sufixo e limite de 64 caracteres.
- [x] Passam pelo menos 2 testes específicos deste componente, incluindo WS-02, WS-03.

### T17: Criar a atividade com a seleção confirmada

**What**: Criar a atividade com a seleção confirmada.
**Where**: `apps/service/src/workspaces/create.ts`
**Depends on**: T9, T14, T16
**Requirement**: WS-04, WS-06, WS-07, TREE-02
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Criar com zero ou vários repos, grupo ou seleção de origem. Persistir uma principal na raiz, manter apenas os repos confirmados e recuperar criação interrompida.
- [x] Passa pelo menos um teste específico deste componente, incluindo WS-07.

### T18: Abrir e renomear atividades na interface

**What**: Abrir e renomear atividades na interface.
**Where**: `apps/ui/src/workspaces/WorkspaceForm.tsx`
**Depends on**: T15, T17
**Requirement**: WS-01, WS-04, WS-05, WS-06, WS-07
**Tests**: e2e (Playwright)
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Exibir a prévia, permitir retirar um projeto e mudar a referência antes de criar. Renomear preserva o caminho e a grafia digitada.
- [x] Passam pelo menos 4 testes específicos deste componente, incluindo WS-01, WS-04, WS-05, WS-06.

### T19: Restaurar sessões e navegação

**What**: Restaurar sessões e navegação.
**Where**: `apps/service/src/sessions/restore.ts`
**Depends on**: T10, T17, T18
**Requirement**: WS-11, WS-12, WS-13, WS-14
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Restabelecer uma principal por atividade ativa e a seleção da UI. Reset troca a conversa, conserva os vínculos e só consulta histórico anterior após aceite. Expor falha de reconexão.
- [x] Passam pelo menos 4 testes específicos deste componente, incluindo WS-11, WS-12, WS-13, WS-14.

**Ensaio de 10/12/2026.** No WSL2 com Electron 45.7.0 via WSLg e Codex CLI 0.175.0, `npm run test:live -- codex-chat` passou com a implementação de T19 sobre `7fbc275`. A mesma principal conservou os três vínculos reais após `/clear` e `/new`. Ao reabrir uma conversa vazia o provedor indicou `no rollout found`. O serviço passou a iniciar outra thread apenas quando o Codex informa essa ausência e o registro local confirma que a conversa nunca recebeu turno, mensagem ou entrega. A prova da adicional passou em gpt-6.2-astra com a reabertura da janela, os dois cortes de confirmação e um único turno de resultado. A retomada e a compactação passaram em gpt-6.2-sol. A recuperação automática de queda do agente e a autorização para leitura do histórico foram exercitadas com processo de teste no contrato Codex.

### T20: Acrescentar inclusões e iniciar preparação

**What**: Acrescentar inclusões e iniciar preparação.
**Where**: `apps/service/src/worktrees/prepare.ts`
**Depends on**: T17
**Requirement**: WS-08, TREE-01, TREE-02, TREE-12
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Confirmar cinco repos, inclusive um repetido. Preparar cada inclusão uma vez. Incluir depois um sexto repo enquanto outra inclusão aguarda escolha.
- [x] Passam pelo menos 2 testes específicos deste componente, incluindo TREE-01, TREE-02.

### T21: Resolver a referência remota ou local

**What**: Resolver a referência remota ou local.
**Where**: `apps/service/src/worktrees/resolveBase.ts`
**Depends on**: T20
**Requirement**: TREE-05, TREE-06, TREE-13
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Usar um remoto Git temporário. Simular falha com e sem ref local e só usar o commit local exibido após escolha explícita.
- [x] Passa pelo menos um teste específico deste componente.

### T22: Criar checkout e branch de trabalho

**What**: Criar checkout e branch de trabalho.
**Where**: `apps/service/src/worktrees/checkout.ts`
**Depends on**: T21
**Requirement**: TREE-03, TREE-04, TREE-13
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Duas atividades com a mesma base produzem branches e caminhos distintos. Comparar HEAD, índice e arquivos de um clone sujo antes e depois.
- [x] Passam pelo menos 2 testes específicos deste componente, incluindo TREE-03, TREE-04.

### T23: Aplicar o manifesto de arquivos locais

**What**: Aplicar o manifesto de arquivos locais.
**Where**: `apps/service/src/worktrees/copyManifest.ts`
**Depends on**: T22
**Requirement**: TREE-07, TREE-08, TREE-09, TREE-10
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Ler o manifesto da worktree, copiar todos os arquivos e rejeitar escapes por link nas duas raízes. Sem manifesto, o checkout basta. Identificar arquivo ausente.
- [x] Passam pelo menos 4 testes específicos deste componente, incluindo TREE-07, TREE-08, TREE-09, TREE-10.

### T24: Retomar uma preparação interrompida

**What**: Retomar uma preparação interrompida.
**Where**: `apps/service/src/worktrees/retry.ts`
**Depends on**: T23
**Requirement**: TREE-10, TREE-11, TREE-12
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Interromper após checkout e após a primeira cópia. Nova tentativa conserva edições feitas no intervalo e só publica Pronta ao concluir as cópias.
- [x] Passa pelo menos um teste específico deste componente, incluindo TREE-11.

### T25: Apresentar estado e ações por inclusão

**What**: Apresentar estado e ações por inclusão.
**Where**: `apps/ui/src/worktrees/ProjectRow.tsx`
**Depends on**: T18, T24
**Requirement**: WS-08, TREE-05, TREE-06, TREE-12, TREE-13
**Tests**: e2e (Playwright)
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Adicionar projeto, inspecionar ref e commit, usar a ref local ou tentar novamente pela linha correta enquanto outros projetos continuam disponíveis.
- [x] Passam pelo menos 5 testes específicos deste componente, incluindo WS-08, TREE-05, TREE-06, TREE-12, TREE-13.

### T26: Operar arquivos da atividade

**What**: Operar arquivos da atividade.
**Where**: `apps/service/src/files/files.ts`
**Depends on**: T17, T22
**Requirement**: WS-09, WS-10
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Criar, ler e salvar uma nota na raiz e um arquivo na worktree selecionada. Conferir que o Git lista somente o arquivo do repo.
- [x] Passa pelo menos um teste específico deste componente, incluindo WS-10.

### T27: Navegar e abrir arquivos

**What**: Navegar e abrir arquivos.
**Where**: `apps/ui/src/files/FileView.tsx`
**Depends on**: T26
**Requirement**: WS-09, WS-10
**Tests**: e2e (Playwright)
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Criar e abrir arquivos pela árvore. Exibir na área central o conteúdo e o caminho do item escolhido com dois arquivos homônimos.
- [x] Passa pelo menos um teste específico deste componente, incluindo WS-09.

### T28: Ler diffs do checkout selecionado

**What**: Ler diffs do checkout selecionado.
**Where**: `apps/service/src/worktrees/diff.ts`
**Depends on**: T22
**Requirement**: TREE-14
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Produzir conteúdo diferente na mesma linha em duas worktrees e retornar o diff do destino indicado.
- [x] Passa pelo menos um teste específico deste componente.

### T29: Manter terminal no ambiente da atividade

**What**: Manter terminal no ambiente da atividade.
**Where**: `apps/service/src/environment/terminal.ts`
**Depends on**: T4, T22
**Requirement**: TREE-14, PORT-01
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Iniciar pseudoterminal no checkout, encaminhar entrada e saída e redimensionar. A troca de visualização permite reencontrar o terminal.
- [x] Passa pelo menos um teste específico deste componente.

### T30: Abrir o editor no destino correto

**What**: Abrir o editor no destino correto.
**Where**: `apps/service/src/environment/editor.ts`
**Depends on**: T6, T22
**Requirement**: TREE-14, PORT-01
**Tests**: integration (contrato)
**Gate**: quick — `npm run test:core`

**Done when**:

- [x] Enviar argumentos distintos para paths com espaços. Cobrir lançamento VS Code no WSL e falha de localização do executável.
- [x] Passa pelo menos um teste específico deste componente.

### T31: Integrar diff, terminal e editor à sidebar

**What**: Integrar diff, terminal e editor à sidebar.
**Where**: `apps/ui/src/worktrees/Tools.tsx`
**Depends on**: T25, T28, T29, T30
**Requirement**: TREE-14, PORT-01
**Tests**: e2e (Playwright)
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Abrir as três ações alternando entre duas atividades. Conferir diff e diretório no terminal e a chamada ao editor. Rodar a aplicação de teste com a configuração copiada.
- [x] Passam pelo menos 2 testes específicos deste componente, incluindo TREE-14, PORT-01.

### T32: Criar conversas globais recuperáveis

**What**: Criar conversas globais recuperáveis.
**Where**: `apps/service/src/globals/sessions.ts`
**Depends on**: T8, T19
**Requirement**: GLOB-01, GLOB-06
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Abrir duas globais independentes no diretório do ambiente. Após reinício, recuperar a lista, os IDs e os históricos.
- [x] Passa pelo menos um teste específico deste componente.

### T33: Criar workspace a partir de uma global

**What**: Criar workspace a partir de uma global.
**Where**: `apps/service/src/globals/createWorkspace.ts`
**Depends on**: T17, T32, T10
**Requirement**: GLOB-02, GLOB-03, GLOB-04, GLOB-05
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Reutilizar a criação da UI. Repetir a solicitação antes e depois de entregar contexto e contar um workspace e zero ou uma instrução inicial conforme o pedido.
- [x] Passam pelo menos 2 testes específicos deste componente, incluindo GLOB-02, GLOB-05.

### T34: Expor globais na navegação

**What**: Expor globais na navegação.
**Where**: `apps/ui/src/globals/GlobalChats.tsx`
**Depends on**: T11, T33
**Requirement**: GLOB-01, GLOB-03, GLOB-04, GLOB-06
**Tests**: e2e (Playwright)
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Abrir duas globais, criar por conversa e entrar na principal na raiz. Voltar à global original após alternar atividade.
- [x] Passam pelo menos 4 testes específicos deste componente, incluindo GLOB-01, GLOB-03, GLOB-04, GLOB-06.

### T35: Iniciar adicionais e acompanhar atribuições

**What**: Iniciar adicionais e acompanhar atribuições.
**Where**: `apps/service/src/delegations/assign.ts`
**Depends on**: T9, T19, T25
**Requirement**: DEL-01, DEL-02, DEL-12
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Iniciar adicional pela raiz ou linha de repo pronto. Validar worktrees do workspace e entregar resultado vinculado mesmo após reset da principal.
- [x] Passam pelo menos 2 testes específicos deste componente, incluindo DEL-02, DEL-12.

### T36: Persistir perguntas e orientações

**What**: Persistir perguntas e orientações.
**Where**: `apps/service/src/delegations/questions.ts`
**Depends on**: T10, T35
**Requirement**: DEL-04, DEL-05
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Reiniciar com pergunta pendente. Resposta direta e orientação encaminhada pela principal alcançam o mesmo destinatário.
- [x] Passa pelo menos um teste específico deste componente, incluindo DEL-05.

### T37: Reservar edições concorrentes

**What**: Reservar edições concorrentes.
**Where**: `apps/service/src/delegations/writeAccess.ts`
**Depends on**: T35, T8
**Requirement**: DEL-06, DEL-07, DEL-08, DEL-10, DEL-11
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Disputar a mesma worktree simultaneamente e múltiplas worktrees em ordem inversa. Registrar autorização humana antes de liberar e manter a original após recusa. Revalidar promoção com ferramentas efetivamente restritas.
- [x] Passam pelo menos 2 testes específicos deste componente, incluindo DEL-06, DEL-10.

### T38: Decidir conflitos no chat e na sidebar

**What**: Decidir conflitos no chat e na sidebar.
**Where**: `apps/ui/src/delegations/AssignmentPanel.tsx`
**Depends on**: T11, T36, T37
**Requirement**: DEL-01, DEL-03, DEL-04, DEL-07, DEL-08, DEL-09, DEL-10, DEL-11
**Tests**: e2e (Playwright)
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Exibir intenção, tarefa, pergunta e worktree. Abrir a sessão ocupada, recusar ou autorizar na conversa em uso, inclusive pelo controle Permitir edição.
- [x] Passam pelo menos 7 testes específicos deste componente, incluindo DEL-01, DEL-03, DEL-04, DEL-07, DEL-08, DEL-09, DEL-11.

### T39: Exercitar a atividade completa no WSL

**What**: Exercitar a atividade completa no WSL.
**Where**: `tests/live/workspace-wsl.ts`
**Depends on**: T31, T34, T38
**Requirement**: GLOB-03, DEL-03, DEL-05, DEL-10, DEL-12
**Tests**: integration + percurso real por disponibilidade
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Usar três apps, responder a uma adicional, disputar edição e conferir autoria, destino e resultados na principal. Registrar ambiente e o que a pessoa pôde demonstrar.
- [x] Passa pelo menos um teste específico deste componente. O ensaio registra resultado e ambiente separadamente.

**Ensaio de 10/12/2026.** `npm run test:live -- workspace-wsl` passou sobre a base `acaf3eb` com as alterações de T39. Ubuntu no WSL2, kernel 6.18.33.2-microsoft-standard-WSL2, Electron 45.7.0 via WSLg, serviço Node 24.21.0, Git 2.43.0 e Codex CLI 0.175.0 com `gpt-6.2-astra`. A global consultou o cadastro e criou a atividade com três projetos temporários. A principal recebeu objetivo, contexto e bases. Os PTYs das três worktrees executaram os apps API, Web e Jobs. A principal delegou à Original a edição de API e Web. A pessoa abriu a Revisora em Web e a Terceira em Jobs pela sidebar. A revisora leu o arquivo da aplicação, registrou uma pergunta e aguardou. Ao permitir edição, a pessoa encontrou o conflito, abriu o chat da Original, voltou e autorizou a segunda edição. O serviço registrou a conta local e a atribuição ocupante. O código fornecido exclusivamente à Revisora foi gravado na worktree Web depois dessa autorização. A principal encaminhou uma orientação para a Original e recebeu um resultado de cada adicional com o sinal do respectivo app. Os três clones conservaram a branch `main` e os arquivos limpos. O ensaio removeu os projetos e o perfil temporário ao encerrar.

Na primeira execução, o Codex informou que a thread recém-criada ainda não tinha histórico materializado. O adaptador passou a reconhecer a resposta explícita de histórico vazio e a prova de contrato a reproduz. A segunda execução chegou à delegação, mas a primeira adicional não emitiu a pergunta no prazo de 180 segundos. O percurso completo passou na repetição com prazo de até 360 segundos por etapa. A janela e o executor rodaram dentro da distribuição. O lançamento pelo Windows continua pendente devido à falha de interoperabilidade observada nos ensaios anteriores. Claude Code e macOS nativo estavam indisponíveis neste ensaio.

### T40: Implementar o adaptador Claude Code

**What**: Implementar o adaptador Claude Code.
**Where**: `apps/service/src/providers/claude.ts`
**Depends on**: T8, T37
**Requirement**: PORT-04, PORT-05, PORT-06
**Tests**: integration (contrato)
**Gate**: quick — `npm run test:core`

**Done when**:

- [x] Integrar o SDK de produção com criação, retomada por ID, streaming, ferramenta de delegação e permissões. Usar fixtures no limite do SDK e verificar a configuração real de ferramentas.
- [x] Passa pelo menos um teste específico deste componente.

### T41: Selecionar provedor por sessão

**What**: Selecionar provedor por sessão.
**Where**: `apps/ui/src/sessions/ProviderPicker.tsx`
**Depends on**: T35, T40
**Requirement**: PORT-04
**Tests**: e2e (Playwright)
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Escolher Codex para uma sessão e Claude Code para outra no mesmo workspace. Após reabrir, confirmar a escolha entregue ao serviço para cada sessão.
- [x] Passa pelo menos um teste específico deste componente, incluindo PORT-04.

### T42: Encaminhar delegações entre provedores

**What**: Encaminhar delegações entre provedores.
**Where**: `apps/service/src/providers/router.ts`
**Depends on**: T10, T36, T37, T40, T41
**Requirement**: PORT-04, PORT-05, PORT-06
**Tests**: integration (contrato)
**Gate**: quick — `npm run test:core`

**Done when**:

- [x] Exercitar os dois adaptadores reais com transportes controlados nos dois sentidos, inclusive pergunta pendente, conflito, reset e resultado.
- [x] Passam pelo menos 2 testes específicos deste componente, incluindo PORT-05, PORT-06.

### T43: Executar ferramentas nos três sistemas nativos

**What**: Executar ferramentas nos três sistemas nativos.
**Where**: `apps/service/src/environment/native.ts`
**Depends on**: T29, T30, T40
**Requirement**: PORT-02
**Tests**: integration (contrato)
**Gate**: quick — `npm run test:core`

**Done when**:

- [x] Resolver diretório, agentes, Git, PTY e VS Code nos executores Windows, Linux e macOS. Cobrir nomes com espaços e falha de executável ausente.
- [x] Passa pelo menos um teste específico deste componente, incluindo PORT-02.

### T44: Conectar múltiplos ambientes à janela

**What**: Conectar múltiplos ambientes à janela.
**Where**: `apps/desktop/src/environments.ts`
**Depends on**: T6, T43
**Requirement**: PORT-02, PORT-03
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Abrir workspaces Windows e WSL com o mesmo nome. Confirmar que comandos e eventos ficam no ambiente original mesmo após alternar a seleção.
- [x] Passa pelo menos um teste específico deste componente, incluindo PORT-03.

### T45: Empacotar a aplicação e o serviço

**What**: Empacotar a aplicação e o serviço.
**Where**: `apps/desktop/packaging`
**Depends on**: T44
**Requirement**: PORT-01, PORT-02, PORT-03
**Tests**: integration (conteúdo e inicialização do pacote)
**Gate**: build — `npm run check` e `npm run package:local`

**Done when**:

- [x] Definir pacotes reais para Windows, Linux e macOS, incluindo o serviço e seu runtime, dependências de PTY por alvo e ponte WSL no Windows. Inspecionar o conteúdo do pacote gerado localmente.
- [x] Passa pelo menos um teste específico deste componente.

**Distribuição local de 10/12/2026.** Electron 45.7.0, Node 24.21.0, Claude Agent SDK 0.3.337. O pacote Linux x64 abriu em WSLg com perfil temporário e consultou o serviço pelo preload. O Node incluído carregou o PTY e executou um processo. No pacote Windows x64, os cabeçalhos PE e ELF confirmaram o sistema e a arquitetura dos binários nativos. A ponte Linux desse pacote iniciou o serviço por stdio e devolveu seu PID no WSL. A janela Windows e o aplicativo macOS aguardam execução nativa. As instruções de geração e abertura estão em [Distribuição local](../../../apps/desktop/packaging/README.md).

### T46: Executar a matriz de alvos disponíveis

**What**: Executar a matriz de alvos disponíveis.
**Where**: `tests/live/platforms.ts`
**Depends on**: T39, T42, T45
**Requirement**: PORT-01, PORT-02, PORT-03, PORT-04, PORT-05, PORT-06
**Tests**: integration + percurso real por disponibilidade
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Selecionar provedor e ambiente explicitamente. Registrar versão, checkout, terminal, editor e chat que participaram. Diferenciar falha observada de alvo indisponível e incluir o roteiro para macOS e Claude Code.
- [x] Passa pelo menos um teste específico deste componente. O ensaio registra resultado e ambiente separadamente.

**Matriz de 10/12/2026.** Código do produto em `e28b6e1`, com o roteiro T46. WSL2 Ubuntu, kernel 6.18.33.2, Electron 45.7.0 via WSLg, Node 24.21.0, Git 2.43.0 e Codex CLI 0.175.0.

| Perfil e tipo de prova | Resultado |
| --- | --- |
| WSLg + Codex, execução real | `npm run test:live -- platforms wslg codex`. O clone com espaço estava em `/mnt/c/Windows/Temp/mirai-platform-LVcAgi/Clone com espaço`. A worktree Linux em `/tmp/mirai-platform-tFx4dP/atividades/ensaio/worktrees/app-aad0b0ed-a832-4991-9821-cacf3990e940` chegou ao commit `0598c8b94868ec2c05a5ceeb5a5779ca1cf57ed7`. O PTY (PID 220240) devolveu esse hash. A principal `da421837-eed6-44f0-a7b0-347118cc4171` leu do checkout o sinal exclusivo do ensaio. |
| Distribuição Linux x64, execução real via WSLg | Com `MIRAI_LIVE_DESKTOP` apontando ao executável em `dist/packages/Mirai-linux-x64/Mirai`, o pacote abriu o Electron. A worktree chegou ao commit `4769fcfe0f46c6492f93f7ac727e9fa464015b17`, o PTY 231828 conferiu o hash e a principal real devolveu o sinal do segundo checkout. O editor reproduziu a falha abaixo. |
| VS Code no mesmo percurso | Falhou. O lançador Windows na distribuição recebeu o checkout e saiu na linha 62 ao executar `Code.exe`, com `Exec format error`. O roteiro prosseguiu até verificar o chat e terminou com código 1. |
| Cliente Windows, distribuição WSL | Pacote Windows x64 inspecionado. Seu runtime e sua ponte Linux abriram o serviço em WSL por stdio. A chamada a `wsl.exe` a partir deste WSL já apresentou `Exec format error`. A janela Windows com o transporte lançado pelo Windows aguarda execução nativa. |
| Windows, Linux fora de WSL e macOS | Caminhos, comandos e isolamento do serviço cobertos por contrato. Os percursos de chat, Git, terminal e editor nesses desktops aguardam execução nativa. |
| Claude Code e delegações mistas | SDK 0.3.337 e CLI incluída 2.1.337. Os dois adaptadores de produção passaram por contrato nos dois sentidos, com pergunta, resultado, reset e conflito de edição. O ensaio autenticado Claude e o E2E misto permanecem pendentes. |

**Reprodução em outros alvos.** Instalar os pré-requisitos de [Distribuição local](../../../apps/desktop/packaging/README.md), autenticar os provedores escolhidos e executar a partir da raiz. O comando `npm run test:live -- platforms` apresenta os perfis. Em macOS, executar `npm run test:live -- platforms macos claude`. Para delegação mista, executar `npm run test:live -- platforms macos claude codex` e depois `npm run test:live -- platforms macos codex claude`. Para executar pela distribuição local, definir `MIRAI_LIVE_DESKTOP` como o caminho absoluto do executável Mirai. Em Windows nativo, usar o perfil `windows`. Para a ponte Windows → WSL, gerar o pacote Windows e usar `wsl:Ubuntu` com o nome da distribuição instalada. O perfil `linux` exige desktop Linux nativo. O roteiro usa diretórios temporários, registra o provedor e o destino e imprime o resultado de cada etapa. O editor registra o retorno do lançador. A confirmação visual da janela requer observar o VS Code na máquina do ensaio.

### T47: Arquivar o workspace

**What**: Arquivar o workspace.
**Where**: `apps/service/src/lifecycle/archive.ts`
**Depends on**: T19
**Requirement**: LIFE-03, LIFE-06
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Arquivar, reiniciar e abrir as notas e conversas. A principal arquivada permanece fora da restauração das ativas.
- [x] Passa pelo menos um teste específico deste componente, incluindo LIFE-03.

### T48: Gerar e revisar a memória da atividade

**What**: Gerar e revisar a memória da atividade.
**Where**: `apps/service/src/lifecycle/memory.ts`
**Depends on**: T47, T42
**Requirement**: LIFE-04, LIFE-05, LIFE-06, LIFE-07
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Após autorização, reunir todos os chats daquele workspace, incluindo resets, e guardar somente o texto aprovado. Exercitar dispensa, falha de geração e retomada de revisão.
- [x] Passam pelo menos 3 testes específicos deste componente, incluindo LIFE-04, LIFE-05, LIFE-06.

### T49: Calcular elegibilidade de remoção

**What**: Calcular elegibilidade de remoção.
**Where**: `apps/service/src/lifecycle/eligibility.ts`
**Depends on**: T37, T48
**Requirement**: LIFE-07, LIFE-09, LIFE-10
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Variar tarefa em uso, revisão de memória, alterações staged e unstaged, arquivos ignorados e não rastreados, erro de inspeção e checkout limpo. Apresentar o impedimento por worktree.
- [x] Passam pelo menos 2 testes específicos deste componente, incluindo LIFE-07, LIFE-09.

### T50: Remover worktrees preservando o trabalho

**What**: Remover worktrees preservando o trabalho.
**Where**: `apps/service/src/lifecycle/remove.ts`
**Depends on**: T24, T49
**Requirement**: LIFE-02, LIFE-09, LIFE-10, LIFE-14
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Revalidar sob reserva, remover com Git e reconciliar interrupção em cada fronteira entre Git e banco. Preservar branches, arquivos livres e outras atividades.
- [x] Passam pelo menos 3 testes específicos deste componente, incluindo LIFE-02, LIFE-10, LIFE-14.

### T51: Agendar limpeza por prazo de arquivamento

**What**: Agendar limpeza por prazo de arquivamento.
**Where**: `apps/service/src/lifecycle/scheduler.ts`
**Depends on**: T50
**Requirement**: LIFE-11, LIFE-12, LIFE-13, LIFE-14
**Tests**: integration
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Com relógio controlado, testar desativado, instante anterior, vencimento em uso, reabertura após vencer e repetição. A remoção explícita em atividade ativa continua manual.
- [x] Passam pelo menos 3 testes específicos deste componente, incluindo LIFE-11, LIFE-12, LIFE-13.

### T52: Operar encerramento e limpeza na interface

**What**: Operar encerramento e limpeza na interface.
**Where**: `apps/ui/src/lifecycle/ArchivePanel.tsx`
**Depends on**: T47, T48, T50, T51
**Requirement**: LIFE-01, LIFE-03, LIFE-04, LIFE-05, LIFE-06, LIFE-08, LIFE-09, LIFE-11
**Tests**: e2e (Playwright)
**Gate**: full — `npm run test:core && npm run test:ui`

**Done when**:

- [x] Exibir alvo e prévia da limpeza, motivo dos itens preservados, autorização e edição do resumo, arquivos arquivados e ajuste do prazo em dias.
- [x] Passam pelo menos 2 testes específicos deste componente, incluindo LIFE-01, LIFE-08.

**Ensaio de 10/12/2026.** `npm run test:live -- lifecycle` abriu o Electron 45.7.0 no WSLg com Git 2.43.0, Node 24.21.0 e Codex CLI 0.175.0. Na atividade temporária, a principal recebeu a decisão “Jacarandá”, foi reiniciada com `/new` e recebeu o resultado “Sabiá”. Em Encerramento e limpeza, a pessoa autorizou o resumo. O Codex incluiu os dois nomes no rascunho. A pessoa editou o texto, aprovou e configurou um dia de retenção. Com a janela fechada, o ensaio antecipou o instante de arquivamento no banco temporário e gravou um arquivo ignorado em Web. A reabertura recolheu API. A prévia identificou o arquivo preservado em Web. A pessoa abriu a memória aprovada e a nota da atividade. O Git confirmou a branch de API no clone. O ensaio removeu seu perfil e seus repositórios temporários ao terminar.

## Checks

**C1** - WHEN a principal delega uma tarefa THEN o Mirai SHALL abrir uma conversa adicional identificável com a instrução da principal. (CHAT-01, AC 1, T11)
Proof: run ui | ✓ CHAT-01 abre dois chats após a delegação

**C2** - WHEN a pessoa responde à pergunta no chat adicional THEN o Mirai SHALL entregar a resposta à sessão adicional que fez a pergunta. (CHAT-02, AC 2, T11)
Proof: run ui | ✓ CHAT-02 responde à adicional no próprio chat

**C3** - WHEN a adicional conclui a tarefa THEN a principal SHALL usar o resultado em um único turno vinculado ao pedido de origem. (CHAT-03, AC 3, T10)
Proof: run core | ✓ CHAT-03 entrega um resultado em um turno da principal

**C4** - IF a conexão cai após o envio e há evidência da entrega THEN o Mirai SHALL associar a entrega existente ao pedido original uma única vez. (CHAT-04, AC 4, T10)
Proof: run core | ✓ CHAT-04 reconcilia confirmação perdida sem duplicação

**C5** - IF a entrega permanece incerta após reconexão THEN o Mirai SHALL manter o pedido pendente de conferência humana, com zero reenvios automáticos. (CHAT-05, AC 5, T10)
Proof: run core | ✓ CHAT-05 suspende reenvios de uma entrega incerta

**C6** - WHEN a pessoa abre uma entrega incerta THEN o Mirai SHALL mostrar a conversa de destino para conferir o ocorrido e decidir se ainda precisa de envio. (CHAT-06, AC 6, T11)
Proof: run ui | ✓ CHAT-06 abre a conversa da entrega incerta

**C7** - WHEN a pessoa alterna de chat durante o processamento THEN o Mirai SHALL continuar associando cada resposta ao destino original. (CHAT-07, AC 7, T11)
Proof: run ui | ✓ CHAT-07 preserva o destino ao trocar de chat

**C8** - WHEN a pessoa reabre o cadastro THEN o Mirai SHALL exibir cada clone registrado com seu ambiente, caminho e referência padrão. (PROJ-01, AC 1, T15)
Proof: run ui | ✓ PROJ-01 reabre cadastro com ambiente caminho e referência

**C9** - WHEN a pessoa escolhe um projeto THEN o Mirai SHALL preencher a seleção com a referência padrão cadastrada. (PROJ-02, AC 2, T15)
Proof: run ui | ✓ PROJ-02 preenche a referência padrão do projeto

**C10** - WHEN a pessoa escolhe um grupo nomeado THEN o Mirai SHALL preencher a seleção com os projetos desse grupo. (PROJ-03, AC 3, T15)
Proof: run ui | ✓ PROJ-03 seleciona os projetos do grupo

**C11** - WHEN a pessoa altera um grupo já utilizado THEN o Mirai SHALL preservar a seleção das atividades criadas anteriormente. (PROJ-04, AC 4, T14)
Proof: run core | ✓ PROJ-04 alterar grupo preserva seleção anterior

**C12** - WHEN a pessoa informa um título THEN o Mirai SHALL mostrar o caminho de criação antes da confirmação. (WS-01, AC 1, T18)
Proof: run ui | ✓ WS-01 mostra o caminho antes de confirmar

**C13** - The Mirai SHALL gerar o componente final do caminho em minúsculas, sem acentos, com palavras separadas por hífen e até 64 caracteres, usando `workspace` quando a conversão resultar vazia. (WS-02, AC 2, T16)
Proof: run core | ✓ WS-02 normaliza título vazio acentuado e longo

**C14** - IF o nome estiver ocupado THEN o Mirai SHALL usar o primeiro sufixo disponível a partir de `-2`, respeitando os 64 caracteres inclusive em criações simultâneas. (WS-03, AC 3, T16)
Proof: run core | ✓ WS-03 reserva sufixos livres sob concorrência

**C15** - WHEN a pessoa confirma uma atividade com zero projetos THEN o Mirai SHALL abrir a principal na pasta própria da atividade. (WS-04, AC 4, T18)
Proof: run ui | ✓ WS-04 abre principal na raiz sem repos

**C16** - WHEN a pessoa renomeia a atividade THEN o Mirai SHALL exibir o novo título com a grafia digitada e manter o caminho original. (WS-05, AC 5, T18)
Proof: run ui | ✓ WS-05 renomeia sem mudar a pasta

**C17** - WHEN a pessoa confirma a seleção após retirar projetos ou trocar suas referências THEN o Mirai SHALL aplicar apenas a seleção final àquela atividade. (WS-06, AC 6, T18)
Proof: run ui | ✓ WS-06 usa só a seleção e as referências confirmadas

**C18** - WHEN a pessoa parte de outro workspace THEN o Mirai SHALL usar somente a seleção atual de projetos como ponto de partida para novos checkouts. (WS-07, AC 7, T17)
Proof: run core | ✓ WS-07 deriva só a seleção da atividade original

**C19** - WHEN a pessoa acrescenta um projeto THEN o Mirai SHALL iniciar a preparação na referência confirmada, preservando os arquivos e conversas da atividade. (WS-08, AC 8, T25)
Proof: run ui | ✓ WS-08 acrescenta repo mantendo notas e conversas

**C20** - WHEN a pessoa cria ou abre um arquivo na raiz ou em um projeto pronto THEN o Mirai SHALL abrir o arquivo do local escolhido na área central com o caminho visível. (WS-09, AC 9, T27)
Proof: run ui | ✓ WS-09 abre o arquivo escolhido com caminho visível

**C21** - The Mirai SHALL manter notas e resultados salvos fora de `worktrees/` fora dos checkouts Git dos projetos. (WS-10, AC 10, T26)
Proof: run core | ✓ WS-10 mantém nota da raiz fora do Git

**C22** - WHEN a pessoa reabre o Mirai THEN o Mirai SHALL restabelecer exatamente uma principal por workspace ativo e a navegação na atividade e conversa selecionadas. (WS-11, AC 11, T19)
Proof: run core | ✓ WS-11 restaura uma principal e a navegação

**C23** - WHEN a pessoa usa `/clear` ou `/new` THEN o Mirai SHALL preservar o papel da principal e o vínculo com as conversas anteriores mesmo que o identificador do provedor mude. (WS-12, AC 12, T19)
Proof: run core | ✓ WS-12 conserva papel da principal após clear e new

**C24** - WHILE a pessoa não tiver pedido ou aceitado a leitura do histórico anterior ao reset, a principal SHALL usar apenas o contexto atual e os arquivos disponíveis. (WS-13, AC 13, T19)
Proof: run core | ✓ WS-13 exige aceite para ler histórico descartado

**C25** - IF o agente cair durante o uso THEN o Mirai SHALL tentar reconectar a sessão e indicar naquela sessão quando a recuperação exigir intervenção. (WS-14, AC 14, T19)
Proof: run core | ✓ WS-14 reconecta e sinaliza falha da sessão

**C26** - WHEN a pessoa confirma vários projetos THEN o Mirai SHALL iniciar a preparação de cada inclusão independentemente de abrir sua pasta. (TREE-01, AC 1, T20)
Proof: run core | ✓ TREE-01 inicia todos os repos ao confirmar

**C27** - The Mirai SHALL manter uma inclusão por par workspace–projeto e no máximo uma worktree por inclusão. (TREE-02, AC 2, T20)
Proof: run core | ✓ TREE-02 deduplica inclusão e worktree concorrentes

**C28** - WHEN o remoto fornece a referência escolhida THEN o Mirai SHALL criar a worktree sob `worktrees/` em uma nova branch de trabalho baseada no commit resolvido. (TREE-03, AC 3, T22)
Proof: run core | ✓ TREE-03 cria nova branch no commit remoto resolvido

**C29** - The Mirai SHALL preservar a branch e os arquivos em uso no clone cadastrado durante a preparação. (TREE-04, AC 4, T22)
Proof: run core | ✓ TREE-04 preserva índice arquivos e branch do clone

**C30** - IF o remoto falhar e houver referência local utilizável THEN o Mirai SHALL mostrar o commit local em AguardaEscolha com as ações de usar aquele commit ou tentar novamente. (TREE-05, AC 5, T25)
Proof: run ui | ✓ TREE-05 pede escolha explícita para usar commit local

**C31** - IF o remoto falhar sem referência local utilizável THEN o Mirai SHALL marcar o projeto como Falhou e permitir nova tentativa. (TREE-06, AC 6, T25)
Proof: run ui | ✓ TREE-06 oferece nova tentativa sem referência local

**C32** - WHEN a preparação encontra `mirai.json` na raiz da worktree THEN o Mirai SHALL copiar cada arquivo de `worktree.copyFromLocalClone` do clone para o mesmo caminho relativo no checkout. (TREE-07, AC 7, T23)
Proof: run core | ✓ TREE-07 copia cada arquivo do manifesto da worktree

**C33** - IF um caminho do manifesto escapar da origem ou do destino após resolver links THEN o Mirai SHALL rejeitar a cópia desse caminho. (TREE-08, AC 8, T23)
Proof: run core | ✓ TREE-08 rejeita escape por links nas duas raízes

**C34** - IF um arquivo obrigatório estiver ausente THEN o Mirai SHALL identificar o caminho faltante no estado de falha do projeto. (TREE-09, AC 9, T23)
Proof: run core | ✓ TREE-09 identifica o arquivo ausente

**C35** - WHEN o checkout e todas as cópias obrigatórias estiverem concluídos THEN o Mirai SHALL marcar a inclusão como pronta, inclusive quando o checkout dispensar manifesto. (TREE-10, AC 10, T23)
Proof: run core | ✓ TREE-10 só marca pronta após as cópias necessárias

**C36** - WHEN a pessoa tenta de novo após preparação parcial THEN o Mirai SHALL retomar a mesma inclusão preservando a worktree criada e as alterações locais. (TREE-11, AC 11, T24)
Proof: run core | ✓ TREE-11 retoma a mesma worktree preservando edição local

**C37** - WHILE um projeto estiver em preparação, falha ou espera, o Mirai SHALL manter utilizáveis os projetos já prontos. (TREE-12, AC 12, T25)
Proof: run ui | ✓ TREE-12 mantém pronto utilizável ao lado da falha

**C38** - WHEN a pessoa consulta uma worktree pronta THEN o Mirai SHALL mostrar a referência de origem e o commit fixado na preparação. (TREE-13, AC 13, T25)
Proof: run ui | ✓ TREE-13 exibe referência e commit fixado

**C39** - WHEN a pessoa abre o diff, o terminal ou o VS Code para um projeto pronto THEN o Mirai SHALL usar o checkout da atividade e o ambiente desse workspace em cada ação. (TREE-14, AC 14, T31)
Proof: run ui | ✓ TREE-14 abre as três ferramentas na worktree escolhida

**C40** - WHEN a pessoa abre uma nova global no WSL THEN o Mirai SHALL iniciar a sessão em `~/mirai/` com histórico próprio e acesso à lista de workspaces. (GLOB-01, AC 1, T34)
Proof: run ui | ✓ GLOB-01 abre globais independentes na raiz do ambiente

**C41** - WHEN a global cria uma atividade THEN o Mirai SHALL aplicar o mesmo cadastro, seleção e regra de caminho usados pela interface. (GLOB-02, AC 2, T33)
Proof: run core | ✓ GLOB-02 usa o cadastro e a regra de criação da interface

**C42** - WHEN o pedido de criação inclui trabalho THEN o Mirai SHALL abrir a principal com objetivo, contexto relevante, projetos e referências da atividade. (GLOB-03, AC 3, T34)
Proof: run ui | ✓ GLOB-03 abre principal com tarefa contexto e bases

**C43** - WHEN o pedido solicita somente criar a atividade THEN o Mirai SHALL abrir a principal na raiz aguardando a primeira instrução. (GLOB-04, AC 4, T34)
Proof: run ui | ✓ GLOB-04 abre principal sem iniciar tarefa implícita

**C44** - WHEN uma criação global é retomada THEN o Mirai SHALL reencontrar a mesma atividade e reconhecer a mensagem inicial já entregue. (GLOB-05, AC 5, T33)
Proof: run core | ✓ GLOB-05 retoma criação e reconhece entrega inicial

**C45** - WHEN a pessoa reabre o Mirai THEN o Mirai SHALL disponibilizar cada conversa global existente com a respectiva identidade e histórico. (GLOB-06, AC 6, T34)
Proof: run ui | ✓ GLOB-06 recupera identidades e históricos das globais

**C46** - WHEN a pessoa inicia uma adicional na sidebar THEN o Mirai SHALL usar a raiz da atividade ou a worktree pronta correspondente à linha acionada. (DEL-01, AC 1, T38)
Proof: run ui | ✓ DEL-01 inicia adicional na raiz ou na linha do projeto

**C47** - WHEN a principal distribui uma atribuição THEN o Mirai SHALL vincular objetivo, intenção e worktrees à sessão de destino no mesmo workspace. (DEL-02, AC 2, T35)
Proof: run core | ✓ DEL-02 vincula intenção e destino ao mesmo workspace

**C48** - WHILE uma atribuição estiver em andamento, o Mirai SHALL identificar sessão, tarefa, worktree, intenção e estado na sidebar. (DEL-03, AC 3, T38)
Proof: run ui | ✓ DEL-03 exibe sessão tarefa worktree intenção e estado

**C49** - WHEN uma adicional pede uma decisão THEN o Mirai SHALL indicar a pergunta na sidebar e na delegação, inclusive após reinício enquanto a pergunta estiver pendente. (DEL-04, AC 4, T38)
Proof: run ui | ✓ DEL-04 reencontra a pergunta na sidebar e na delegação

**C50** - WHEN a pessoa pede à principal que encaminhe uma orientação THEN o Mirai SHALL entregá-la à mesma sessão que receberia a resposta direta. (DEL-05, AC 5, T36)
Proof: run core | ✓ DEL-05 encaminha à mesma sessão da resposta direta

**C51** - WHEN uma sessão revisa uma worktree com edição em curso THEN o Mirai SHALL permitir a leitura. (DEL-06, AC 6, T37)
Proof: run core | ✓ DEL-06 permite revisão durante outra edição

**C52** - IF o provedor não interceptar com segurança a mudança de leitura para edição THEN o Mirai SHALL manter a sessão em leitura até a pessoa acionar **Permitir edição** no próprio chat e passar pela verificação de conflito. (DEL-07, AC 7, T38)
Proof: run ui | ✓ DEL-07 verifica conflito ao permitir edição

**C53** - IF duas atribuições de edição concorrerem pela mesma worktree THEN o Mirai SHALL bloquear a segunda antes da escrita e apresentar à pessoa a worktree e as duas tarefas na conversa em uso. (DEL-08, AC 8, T38)
Proof: run ui | ✓ DEL-08 bloqueia a segunda escrita e identifica as tarefas

**C54** - WHEN a pessoa abre a sessão em andamento pelo aviso THEN o Mirai SHALL mostrar o chat da tarefa que já ocupa a worktree. (DEL-09, AC 9, T38)
Proof: run ui | ✓ DEL-09 abre a sessão que ocupa a worktree

**C55** - WHEN a pessoa autoriza a segunda edição THEN o Mirai SHALL vincular a autorização humana às atribuições em conflito antes de liberar a segunda escrita. (DEL-10, AC 10, T37)
Proof: run core | ✓ DEL-10 registra quem autorizou antes da escrita

**C56** - WHEN a pessoa recusa a segunda edição THEN o Mirai SHALL manter somente a edição original em andamento. (DEL-11, AC 11, T38)
Proof: run ui | ✓ DEL-11 recusar preserva somente a edição original

**C57** - WHEN a adicional conclui após troca da conversa principal THEN o Mirai SHALL disponibilizar o resultado no workspace vinculado à delegação de origem. (DEL-12, AC 12, T35)
Proof: run core | ✓ DEL-12 conserva resultado na delegação após reset

**C58** - WHEN a pessoa trabalha pelo Windows com executor WSL THEN o Mirai SHALL executar Git, agentes e terminal na distribuição do workspace, inclusive para clones acessíveis por `/mnt/c/`. (PORT-01, AC 1, T31)
Proof: run ui | ✓ PORT-01 roteia ações para a distribuição do workspace

**C59** - WHEN a pessoa abre um workspace nativo em Windows, Linux ou macOS THEN o Mirai SHALL executar o percurso de chat, worktree, terminal e editor nesse ambiente. (PORT-02, AC 2, T43)
Proof: run core | ✓ PORT-02 seleciona ferramentas e diretórios dos três alvos nativos

**C60** - WHEN workspaces Windows nativo e WSL coexistem na mesma máquina THEN o Mirai SHALL resolver cada ação no ambiente da atividade destinatária. (PORT-03, AC 3, T44)
Proof: run core | ✓ PORT-03 separa destinos Windows e WSL coexistentes

**C61** - WHEN a pessoa cria uma sessão de workspace com Codex ou Claude Code THEN o Mirai SHALL usar o provedor escolhido para aquela sessão independentemente do provedor das demais. (PORT-04, AC 4, T41)
Proof: run ui | ✓ PORT-04 guarda o provedor escolhido por sessão

**C62** - WHEN a principal delega a uma adicional de outro provedor THEN o Mirai SHALL entregar o resultado à delegação de origem tanto de Codex para Claude Code quanto no sentido inverso. (PORT-05, AC 5, T42)
Proof: run core | ✓ PORT-05 entrega resultado entre provedores nos dois sentidos

**C63** - WHILE houver uma pergunta ou conflito em sessões de provedores diferentes, o Mirai SHALL aplicar as mesmas regras de destino e autorização humana usadas na delegação com um único provedor. (PORT-06, AC 6, T42)
Proof: run core | ✓ PORT-06 mantém pergunta e autorização em delegação mista

**C64** - WHEN a pessoa solicita remover um projeto de uma atividade ativa THEN o Mirai SHALL mostrar o projeto e a worktree afetados antes da confirmação manual. (LIFE-01, AC 1, T52)
Proof: run ui | ✓ LIFE-01 mostra o projeto alvo antes da remoção

**C65** - WHEN a pessoa confirma a remoção de um projeto elegível THEN o Mirai SHALL retirar a inclusão e a worktree somente daquela atividade, preservando o cadastro do clone. (LIFE-02, AC 2, T50)
Proof: run core | ✓ LIFE-02 remove somente a inclusão e worktree selecionadas

**C66** - WHEN a pessoa encerra a atividade THEN o Mirai SHALL arquivá-la com arquivos e chats acessíveis e deixar de restabelecer sua principal como ativa. (LIFE-03, AC 3, T47)
Proof: run core | ✓ LIFE-03 arquiva sem restaurar a principal como ativa

**C67** - WHEN a pessoa autoriza gerar a memória THEN o Mirai SHALL oferecer um rascunho para revisão considerando todas as conversas associadas à atividade, inclusive as anteriores a resets. (LIFE-04, AC 4, T48)
Proof: run core | ✓ LIFE-04 inclui chats anteriores ao reset na revisão autorizada

**C68** - WHEN a pessoa aprova o texto revisado THEN o Mirai SHALL guardar essa versão com a atividade arquivada. (LIFE-05, AC 5, T48)
Proof: run core | ✓ LIFE-05 salva somente a versão aprovada

**C69** - WHEN a pessoa dispensa o resumo ou descarta o rascunho THEN o Mirai SHALL permitir encerrar sem salvar memória. (LIFE-06, AC 6, T48)
Proof: run core | ✓ LIFE-06 encerra sem memória após dispensa ou descarte

**C70** - WHILE a memória solicitada estiver em revisão, o Mirai SHALL preservar os arquivos de trabalho até a aprovação ou dispensa do resumo. (LIFE-07, AC 7, T49)
Proof: run core | ✓ LIFE-07 protege worktrees durante revisão da memória

**C71** - WHEN a pessoa solicita limpeza manual THEN o Mirai SHALL apresentar as worktrees previstas para remoção antes de pedir confirmação. (LIFE-08, AC 8, T52)
Proof: run ui | ✓ LIFE-08 exibe prévia antes da limpeza manual

**C72** - IF houver tarefa usando a worktree ou arquivo local que seria perdido THEN o Mirai SHALL preservar a worktree e identificar o impedimento, tanto na remoção individual quanto na limpeza manual ou automática. (LIFE-09, AC 9, T49)
Proof: run core | ✓ LIFE-09 preserva checkout ocupado ou com arquivo local

**C73** - The Mirai SHALL preservar branches, clone cadastrado, notas, resultados fora das worktrees, conversas e memória aprovada ao limpar worktrees. (LIFE-10, AC 10, T50)
Proof: run core | ✓ LIFE-10 preserva branch clone notas chats e memória

**C74** - WHILE a pessoa não ativar a limpeza automática com prazo em dias, o Mirai SHALL executar limpeza apenas por ação manual. (LIFE-11, AC 11, T51)
Proof: run core | ✓ LIFE-11 exige ativação e prazo para limpeza automática

**C75** - WHEN o prazo configurado desde o arquivamento vencer com o Mirai aberto THEN o Mirai SHALL recolher somente as worktrees elegíveis das atividades vencidas. (LIFE-12, AC 12, T51)
Proof: run core | ✓ LIFE-12 limpa somente elegíveis no vencimento

**C76** - WHEN o Mirai reabre após o vencimento de um prazo ativo THEN o Mirai SHALL verificar novamente a elegibilidade antes de recolher as worktrees vencidas. (LIFE-13, AC 13, T51)
Proof: run core | ✓ LIFE-13 reavalia elegibilidade após prazo vencido fechado

**C77** - WHEN uma limpeza interrompida for retomada THEN o Mirai SHALL reconhecer as worktrees já removidas e reavaliar as que ainda existem. (LIFE-14, AC 14, T50)
Proof: run core | ✓ LIFE-14 retoma limpeza sem repetir a remoção

## Handoff

**Settled mid-build:** Execução sequencial autorizada em lotes. As decisões de produto e arquitetura constam no [contexto](context.md).
**Dispatched:** base T1–T7 @ 6f903d7 (returned, 431fb50). chat T8–T12 @ 431fb50 (returned, 047458b). projetos T13–T19 @ 047458b (returned, bdc6e0b). worktrees T20–T25 @ bdc6e0b (returned, ee36368). ferramentas T26–T31 @ ee36368 (returned, 6539116). coordenacao T32–T39 @ 6539116 (returned, 8655240). plataformas T40–T46 @ 8655240 (returned, 6d9df42). ciclo T47–T52 @ 6d9df42 (returned, 2ecfd09). verifier @ 31c733e (returned, 14 achados). fix-chat-git F1–F6 @ a79d4fe (returned, 3c67142). fix-coord F7–F11 @ 3c67142 (returned, f0257b5). fix-ciclo F12–F14 @ f0257b5 (returned, be7bddd).
**Walked:** O ensaio real com Codex CLI 0.175.0 e gpt-6.2-astra em cf10b81 passou pelos dois cortes de confirmação e pela decisão de reenvio. O histórico real mostrou um turno de resultado. Electron Linux empacotado em WSLg, perfil temporário. Pela janela, cadastrar clone com alteração prévia, salvar grupo, criar Análise A e Análise B, gravar CSV na raiz e arquivo na worktree A, comparar branches e clone, renomear B e fechar e reabrir a janela. Checkout B independente e mesmo PID confirmado. Chat Codex em Electron/WSLg. A partir da tela vazia, indicar uma pasta, abrir Principal, delegar para Pesquisa, responder na adicional, reabrir a janela, conferir a entrega na principal e autorizar o reenvio. A principal usou o dado e o histórico mostrou um turno de resultado. Projetos e atividades percorridos no navegador com o serviço local. Cadastrar projetos e um grupo, abrir Nova atividade, aplicar o grupo ou partir de outra atividade, editar referências, criar, renomear e reabrir. Selecionar a adicional, recarregar, voltar à principal, usar /new e autorizar a consulta ao histórico. Na barra lateral da atividade, acrescentar um projeto escolhendo outra referência, inspecionar o commit e o caminho de um checkout pronto, aceitar o hash local e repetir uma tentativa depois de restabelecer o remoto. O checkout pronto permaneceu utilizável com os demais projetos em preparação, falha e espera. O lançador real do VS Code recebeu `--new-window --remote wsl+Ubuntu` e uma worktree Git temporária com espaço no caminho. A CLI Windows instalada saiu com código 126 ao tentar executar `Code.exe` pelo WSL, com `Exec format error` na linha 62 de `bin/code`. A janela gráfica permanece pendente de confirmação. Na árvore da atividade e do projeto, criar e reabrir arquivos homônimos com caminhos distintos. Alternar entre duas atividades, consultar os diffs, executar no PTY um app que usa a configuração copiada e voltar ao mesmo processo. Conferir na CLI de teste os dois destinos do editor. Na distribuição Ubuntu, usar o caminho Linux da ponte de produção para acessar um clone em `/mnt/c/`; o agente de contrato e o terminal informaram seus diretórios no ambiente do workspace. Nesse ensaio a chamada Windows a `wsl.exe` foi substituída na fronteira de lançamento. Na global, criar uma atividade com API, Web e Jobs. Acompanhar três adicionais, abrir a ocupante pelo conflito, permitir a segunda edição, responder diretamente à revisora e pedir à principal que encaminhe a orientação à original. Conferir os três resultados na principal e o arquivo gravado em Web. Na mesma atividade, escolher Codex para a principal e a primeira editora, selecionar Claude Code para a segunda e reabrir o serviço. A seleção na interface mostrou Claude Code e o conflito na segunda editora e Codex na principal. O ensaio do pacote em WSLg abriu o Electron e consultou o serviço pelo preload. Em Encerramento e limpeza, autorizar o resumo de duas conversas separadas por reset, revisar, aprovar e ativar o prazo. Reabrir uma atividade vencida, conferir a memória, abrir a nota pela árvore e identificar o arquivo ignorado na prévia. No navegador, tentar remover API com o editor interno aberto, voltar à principal, conferir o caminho e confirmar. Pré-visualizar também a limpeza de uma atividade arquivada e recolher apenas a worktree limpa.
