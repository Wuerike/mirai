# Mirai workspace implementation tasks

**Approved**: 2026-12-10 - user: "1"

[Especificação aprovada](spec.md) · [Desenho técnico](design.md). A opção 1 aprova a execução com subagentes em lotes sequenciais. Cada tarefa entrega um comportamento pelos pontos de entrada normais, inclui seus testes e gera um commit local após a passagem do gate.

**Build**: `npm run check`
**Run core**: `npm run test:core -- --reporter=verbose`
**Run ui**: `npm run test:ui -- --workers=1 --reporter=list`
**Run live**: `npm run test:live -- agent-files`
**Run desktop**: `node tests/live/desktop-reopen.mjs`

## Test Coverage Matrix

| Camada | Teste exigido | Resultado que deve ser observado | Local | Comando |
| --- | --- | --- | --- | --- |
| Serviço, persistência e Git | Integração Vitest | Estado no SQLite, efeitos em arquivos e refs, concorrência, replay, recuperação e leitura legada | `tests/core/` | `npm run test:core` |
| Provedores | Contrato e percurso real | Pedidos de início/retomada e efeito das permissões; criação e releitura do CSV pela principal real do Codex | `tests/core/`, `tests/live/` | Grupos core e live |
| Interface e gateway | Playwright com serviço temporário | Ação via seletor acessível, estado do serviço e resultado após reconexão, com fluxos de erro e cancelamento | `tests/ui/` | `npm run test:ui` |
| Ciclo de vida do desktop | Electron real | Reabrir o mesmo perfil, verificar PIDs dos shells, saída e marcador gravado uma vez, recuperar rascunho e faixa | `tests/live/desktop-reopen.mjs` | Grupo desktop |
| Cinco estados visuais | Playwright e revisão independente | Capturas no tamanho de origem e navegação por teclado. Aplicar as diferenças aprovadas para cada estado | `captures/` | Gate visual em T27 |
| Build | TypeScript, Biome, Node e Vite | Compilar os pontos de entrada e validar tipos e lint | `package.json` | `npm run check` |

A matriz segue `package.json`, `vitest.config.ts`, `playwright.config.ts` e as práticas de `tests/ui/fixture.ts`, `tests/core/lifecycle.test.ts`, `tests/core/restore.test.ts` e `tests/live/desktop-reopen.mjs`. Os novos cenários isolam perfis, bancos e clones temporários. Ensaios que requerem provedores autenticados ou Electron precisam registrar falha ou pré-requisito ausente; um teste simulado não comprova o ensaio real.

## Gate Check Commands

Os filtros `WT<n> ` identificam a tarefa nos títulos de teste. Incluir o espaço final para que WT1 não selecione WT10. Os títulos e linhas abaixo são **previstos para os testes a implementar**. Conferir a saída do executor antes de concluir cada tarefa. Nos cenários live e desktop, emitir cada linha PASS somente após a respectiva asserção, encerrar com erro em qualquer falha. O ensaio autenticado de C6 cobre Codex por decisão do usuário. A cobertura do Claude vem dos testes de adaptador.

| Gate | Comando | Critério |
| --- | --- | --- |
| Serviço | `npm run test:core -- -t 'WT<n> ' --reporter=verbose` | Todos os cenários da tarefa executados e aprovados |
| Interface | `npm run test:ui -- --grep 'WT<n> ' --reporter=list` | Fluxo pela interface, estado do serviço e efeitos externos esperados |
| Regressão final | `npm run check`, grupos core, ui, live e desktop | Build e suítes completas no mesmo HEAD |
| Visual | Guardar as cinco imagens no percurso de T27 e revisar no mesmo HEAD | Estado correto no viewport de origem; capturas sem redimensionamento posterior |

## Execution Plan

### Phase 1: Modos dos agentes

T1, T2, T3, T4, T5, T6.

```
T1 → T2
T1 → T3
T2 → T4
T3 → T4
T1 → T5
T4 → T5
T2 → T6
T3 → T6
T5 → T6
```

### Phase 2: Abas, rascunhos e cabeçalho

T7, T8, T9, T10, T11.

```
T7 → T8
T7 → T9
T8 → T10
T9 → T10
T9 → T11
T10 → T11
```

### Phase 3: Terminais e chat

T12, T13, T14, T15, T16, T17.

```
T9 → T13
T12 → T13
T10 → T14
T13 → T14
T9 → T16
T15 → T16
T12 → T17
T13 → T17
T15 → T17
```

### Phase 4: Catálogo e criação

T18, T19, T20.

```
T18 → T19
T5 → T20
T18 → T20
T19 → T20
```

### Phase 5: Arquivamento e integração

T21, T22, T23, T24, T25, T26, T27.

```
T7 → T21
T8 → T21
T12 → T21
T21 → T22
T22 → T23
T23 → T24
T22 → T25
T24 → T25
T9 → T26
T21 → T26
T22 → T26
T24 → T26
T25 → T26
T11 → T27
T14 → T27
T16 → T27
T17 → T27
T20 → T27
T26 → T27
```

## Task Breakdown

### Phase 1: Modos dos agentes

### T1: Guardar o modo em cada sessão

**Reuses**: Chats, createPrincipal e registro de operações.
**Where**: `apps/service/src/sessions/delegate.ts`
**Depends on**: None
**Requirement**: AGENT-01
**Tests**: Integração e contrato com Vitest. Cobrir diretamente o resultado da tarefa e os casos de falha indicados.
**Gate**: `npm run test:core -- -t 'WT1 ' --reporter=verbose`

**Done when**:

- [x] Persistir o modo na criação direta, criação global de atividade, reset e retomada. Verificar migração de banco anterior e ausência de escalonamento para sessões legadas.
- [x] Executar pelo menos dois casos próprios, sucesso e falha ou repetição e passar o gate com testes realmente selecionados.

### T2: Aplicar o modo no adaptador Codex

**Reuses**: Codex.open, thread/start e thread/resume.
**Where**: `apps/service/src/providers/codex.ts`
**Depends on**: T1
**Requirement**: AGENT-01
**Tests**: Integração e contrato com Vitest. Cobrir diretamente o resultado da tarefa e os casos de falha indicados.
**Gate**: `npm run test:core -- -t 'WT2 ' --reporter=verbose`

**Done when**:

- [x] Usar a mesma política em início e retomada. Verificar leitura, escrita limitada e YOLO pelos efeitos em arquivos de teste e pelo contrato do provedor.
- [x] Executar pelo menos dois casos próprios, sucesso e falha ou repetição e passar o gate com testes realmente selecionados.

### T3: Aplicar o modo no adaptador Claude

**Reuses**: Claude.open, ferramentas do SDK e mirai_file.
**Where**: `apps/service/src/providers/claude.ts`
**Depends on**: T1
**Requirement**: AGENT-01
**Tests**: Integração e contrato com Vitest. Checks C7, C8.
**Gate**: `npm run test:core -- -t 'WT3 ' --reporter=verbose`

**Done when**:

- [x] Negociar ferramentas coerentes com o papel e o modo. Provar que escrita limitada permite o CSV na raiz, inclusive sem repo, e rejeita destino fora dela.
- [x] Comprovar 2 critérios identificados acima e passar o gate com testes realmente selecionados.

### T4: Reservar a edição antes do turno delegado

**Reuses**: requestEdit, write_reservations e UI de conflitos.
**Where**: `apps/service/src/delegations/writeAccess.ts`
**Depends on**: T2, T3
**Requirement**: AGENT-01
**Tests**: Integração e contrato com Vitest. Check C3.
**Gate**: `npm run test:core -- -t 'WT4 ' --reporter=verbose`

**Done when**:

- [x] Cobrir criação, promoção de revisão a edição e retomada. Enquanto houver conflito, impedir iniciar ferramentas de escrita; aceitar ou recusar na conversa existente.
- [x] Comprovar 1 critério identificado acima e passar o gate com testes realmente selecionados.

### T5: Expor o modo na criação e nas configurações

**Reuses**: ProviderPicker, SessionDialog, WorkspaceForm e SessionDefaultsContext.
**Where**: `apps/ui/src/sessions/SessionDialog.tsx`
**Depends on**: T1, T4
**Requirement**: AGENT-01
**Tests**: Playwright com o serviço do ambiente. Checks C1, C2, C4, C5.
**Gate**: `npm run test:ui -- --grep 'WT5 ' --reporter=list`

**Done when**:

- [x] Aplicar o padrão na criação direta de principal, global e adicional. Mostrar o modo efetivo e permitir escolher outro inclusive na criação delegada pela principal.
- [x] Comprovar 4 critérios identificados acima e passar o gate com testes realmente selecionados.

### T6: Comprovar o CSV pelo Codex

**Reuses**: executor tests/live/run.mjs e serviços em perfis temporários.
**Where**: `tests/live/agent-files.ts`
**Depends on**: T2, T3, T5
**Requirement**: AGENT-01
**Tests**: Percurso com o Codex autenticado e arquivos reais. Checks C6.
**Gate**: `npm run test:live -- agent-files`

**Done when**:

- [x] Adicionar cenário ao executor live. O Codex cria, relê e altera numeros.csv via conversa; conferir bytes na pasta temporária e retomar a sessão. Gravar o resultado do Codex.
- [x] Comprovar 1 critério identificado acima e passar o gate com testes realmente selecionados.

### Phase 2: Abas, rascunhos e cabeçalho

### T7: Guardar e recuperar abas no serviço

**Reuses**: Store.transaction, dispatch e identidades de Target.
**Where**: `apps/service/src/workspaces/tabs.ts`
**Depends on**: None
**Requirement**: TABS-01
**Tests**: Integração e contrato com Vitest. Cobrir diretamente o resultado da tarefa e os casos de falha indicados.
**Gate**: `npm run test:core -- -t 'WT7 ' --reporter=verbose`

**Done when**:

- [x] Migrar uma base existente e tratar ordem, seleção, operações repetidas e nomes homônimos. Mutações validam o destino e a revisão. Reconectar sem perder o conjunto.
- [x] Executar pelo menos dois casos próprios, sucesso e falha ou repetição e passar o gate com testes realmente selecionados.

### T8: Persistir rascunhos com revisão

**Reuses**: serviço de arquivos e transações do Store.
**Where**: `apps/service/src/files/drafts.ts`
**Depends on**: T7
**Requirement**: TABS-01
**Tests**: Integração e contrato com Vitest. Cobrir diretamente o resultado da tarefa e os casos de falha indicados.
**Gate**: `npm run test:core -- -t 'WT8 ' --reporter=verbose`

**Done when**:

- [x] Chave por ambiente, atividade, checkout e arquivo; testar escrita fora de ordem, concorrência com Salvar e mudança externa no arquivo. Evitar cópias do texto no log de operações.
- [x] Executar pelo menos dois casos próprios, sucesso e falha ou repetição e passar o gate com testes realmente selecionados.

### T9: Abrir recursos e alternar entre faixas

**Reuses**: App, sessionKey, projeções por ambiente e callbacks existentes de navegação.
**Where**: `apps/ui/src/App.tsx`
**Depends on**: T7
**Requirement**: TABS-01
**Tests**: Playwright com o serviço do ambiente. Checks C32, C33, C35, C42, C43, C47, C51, C52.
**Gate**: `npm run test:ui -- --grep 'WT9 ' --reporter=list`

**Done when**:

- [x] Ligar sessões, explorador, arquivos, diffs, globais e seletor + ao modelo de abas. Testar reabrir o mesmo item, fechar o último, navegar por teclado e restaurar faixas ao reconectar.
- [x] Comprovar 8 critérios identificados acima e passar o gate com testes realmente selecionados.

### T10: Restaurar o editor com rascunho pendente

**Reuses**: FileView, eventos de saída do desktop e gravação pelo serviço.
**Where**: `apps/ui/src/files/FileView.tsx`
**Depends on**: T8, T9
**Requirement**: TABS-01
**Tests**: Playwright com o serviço do ambiente. Checks C49, C50.
**Gate**: `npm run test:ui -- --grep 'WT10 ' --reporter=list`

**Done when**:

- [x] Integrar edição, troca, saída normal e confirmação de persistência antes de fechar a janela. Conferir o texto Não salvo e os bytes em disco antes e depois de Salvar.
- [x] Comprovar 2 critérios identificados acima e passar o gate com testes realmente selecionados.

### T11: Unificar a trilha de navegação

**Reuses**: workspace-bar, Icon e tokens existentes em app.css.
**Where**: `apps/ui/src/App.tsx`
**Depends on**: T9, T10
**Requirement**: HEAD-01
**Tests**: Playwright com o serviço do ambiente. Checks C58.
**Gate**: `npm run test:ui -- --grep 'WT11 ' --reporter=list`

**Done when**:

- [x] Usar o recurso selecionado para compor uma só trilha. Preservar controles do editor, sessão, navegação e explorador. Cobrir títulos que diferem da pasta e os cinco estados de captura.
- [x] Comprovar 1 critério identificado acima e passar o gate com testes realmente selecionados.

### Phase 3: Terminais e chat

### T12: Manter um registro de terminais por ID

**Reuses**: registro node-pty, readyCheckout, nativeTools e cursores de saída.
**Where**: `apps/service/src/environment/terminal.ts`
**Depends on**: None
**Requirement**: TABS-01, TERM-01
**Tests**: Integração e contrato com Vitest. Checks C38.
**Gate**: `npm run test:core -- -t 'WT12 ' --reporter=verbose`

**Done when**:

- [x] Criar vários PTYs na mesma pasta, inclusive raiz sem projetos e diretório de global; listar, reconectar por cursor e encerrar por identidade. Respeitar o ambiente e a atividade; retry de criação não duplica shell.
- [x] Comprovar 1 critério identificado acima e passar o gate com testes realmente selecionados.

### T13: Integrar os terminais ao explorador e às abas

**Reuses**: TerminalView, xterm e explorador WorkspaceProjects.
**Where**: `apps/ui/src/worktrees/TerminalView.tsx`
**Depends on**: T9, T12
**Requirement**: TABS-01
**Tests**: Playwright com o serviço do ambiente. Checks C36, C37, C39, C40, C41.
**Gate**: `npm run test:ui -- --grep 'WT13 ' --reporter=list`

**Done when**:

- [x] Selecionar no explorador reabre ou foca a aba existente. O × fecha a aba. Encerrar finaliza apenas o processo selecionado e atualiza a listagem. A reconexão não cria novo PTY.
- [x] Comprovar 5 critérios identificados acima e passar o gate com testes realmente selecionados.

### T14: Provar a reconexão depois de sair do Electron

**Reuses**: ensaio Electron desktop-reopen e perfil temporário.
**Where**: `tests/live/desktop-reopen.mjs`
**Depends on**: T10, T13
**Requirement**: TABS-01
**Tests**: Reabertura de Electron com processos reais. Checks C34, C44, C45, C46, C48.
**Gate**: `node tests/live/desktop-reopen.mjs`

**Done when**:

- [x] Ampliar o ensaio existente. Observar PID e saída de dois shells, manter uma aba fechada, sair completamente e reabrir. Conferir conjunto, rascunho e terminações; usar marcador gravado uma única vez.
- [x] Comprovar 5 critérios identificados acima e passar o gate com testes realmente selecionados.

### T15: Renderizar respostas em Markdown

**Reuses**: Conversation, estilos do chat e Icon.
**Where**: `apps/ui/src/chat/Conversation.tsx`
**Depends on**: None
**Requirement**: CHAT-01
**Tests**: Playwright com o serviço do ambiente. Checks C59, C60, C61, C64.
**Gate**: `npm run test:ui -- --grep 'WT15 ' --reporter=list`

**Done when**:

- [x] Usar parser GFM, realce e marca-texto em nós de prosa. Conferir semântica, código literal, cópia por bloco e inércia de scripts ou comandos, inclusive em histórico restaurado.
- [x] Comprovar 4 critérios identificados acima e passar o gate com testes realmente selecionados.

### T16: Resolver links de arquivo na conversa de origem

**Reuses**: activityFiles, normalização nativa e comando de abertura de aba.
**Where**: `apps/service/src/files/files.ts`
**Depends on**: T9, T15
**Requirement**: CHAT-01
**Tests**: Playwright com o serviço do ambiente. Checks C62, C63.
**Gate**: `npm run test:ui -- --grep 'WT16 ' --reporter=list`

**Done when**:

- [x] Normalizar caminhos no ambiente correto, reutilizar a validação de escopo e abrir ou focar a aba certa. Cobrir relativos e absolutos Windows/WSL, nomes repetidos, links inválidos e arquivo removido.
- [x] Comprovar 2 critérios identificados acima e passar o gate com testes realmente selecionados.

### T17: Ligar ações de comando ao terminal novo

**Reuses**: componentes dos blocos Markdown, área editável e operações do terminal.
**Where**: `apps/ui/src/chat/Conversation.tsx`
**Depends on**: T12, T13, T15
**Requirement**: TERM-01
**Tests**: Playwright com o serviço do ambiente. Checks C65, C66, C67, C68.
**Gate**: `npm run test:ui -- --grep 'WT17 ' --reporter=list`

**Done when**:

- [x] Três ícones rotulados. Copiar preserva o conteúdo. Revisar mantém texto inclusive multilinha editável até Enter. Executar envia uma vez por gesto no novo terminal da origem. Um replay da mensagem nada dispara.
- [x] Comprovar 4 critérios identificados acima e passar o gate com testes realmente selecionados.

### Phase 4: Catálogo e criação

### T18: Listar branches e derivar nomes de clones

**Reuses**: initCatalog, saveProject e resolução de base Git.
**Where**: `apps/service/src/projects/catalog.ts`
**Depends on**: None
**Requirement**: REPO-01
**Tests**: Integração e contrato com Vitest. Checks C70, C73.
**Gate**: `npm run test:core -- -t 'WT18 ' --reporter=verbose`

**Done when**:

- [x] Listar heads locais e remotas do clone selecionado e validar a seleção no cadastro. Manter o ID, os grupos e o uso de referências já salvas. Testar repo sem branches, referência removida e alias remoto.
- [x] Comprovar 2 critérios identificados acima e passar o gate com testes realmente selecionados.

### T19: Selecionar diretório no ambiente do catálogo

**Reuses**: Catalog, gateway verificado e consultas ao catálogo do ambiente.
**Where**: `apps/ui/src/projects/Catalog.tsx`
**Depends on**: T18
**Requirement**: REPO-01
**Tests**: Playwright com o serviço do ambiente. Checks C69, C71, C72.
**Gate**: `npm run test:ui -- --grep 'WT19 ' --reporter=list`

**Done when**:

- [x] Resolver o picker no ambiente selecionado, validar raiz Git e carregar branches somente do clone atual. Remover Nome do projeto; cobrir cancelamento, troca rápida de ambiente, falha de leitura e lista vazia.
- [x] Comprovar 3 critérios identificados acima e passar o gate com testes realmente selecionados.

### T20: Abrir criação a partir da atividade de origem

**Reuses**: workspace.selection, WorkspaceForm, ProjectPicker e workspace.create.
**Where**: `apps/ui/src/workspaces/WorkspaceForm.tsx`
**Depends on**: T5, T18, T19
**Requirement**: REUSE-01
**Tests**: Playwright com o serviço do ambiente. Checks C74, C75, C76, C77, C78, C79.
**Gate**: `npm run test:ui -- --grep 'WT20 ' --reporter=list`

**Done when**:

- [x] Abrir pelo menu de contexto, carregar seleção, provedor e modo e permitir alterar ou cancelar. Remover Partir de atividade. Verificar os arquivos, sessões, referências e worktrees nos dois destinos após criar.
- [x] Comprovar 6 critérios identificados acima e passar o gate com testes realmente selecionados.

### Phase 5: Arquivamento e integração

### T21: Preparar a prévia de arquivamento

**Reuses**: candidates, checkoutRegistration, localGit e registros de abas e PTYs.
**Where**: `apps/service/src/lifecycle/eligibility.ts`
**Depends on**: T7, T8, T12
**Requirement**: ARCH-01
**Tests**: Integração e contrato com Vitest. Checks C22.
**Gate**: `npm run test:core -- -t 'WT21 ' --reporter=verbose`

**Done when**:

- [x] Combinar abas, arquivos e terminais com as inspeções de cada worktree. Enumerar arquivos novos e modificados e branches com commits não integrados ao ref de origem, incluindo impedimento de inspeção.
- [x] Comprovar 1 critério identificado acima e passar o gate com testes realmente selecionados.

### T22: Aplicar arquivamento e restauração por geração

**Reuses**: markArchived, recuperação do serviço e caminhos de memória aprovada ou dispensada.
**Where**: `apps/service/src/lifecycle/archive.ts`
**Depends on**: T21
**Requirement**: ARCH-01
**Tests**: Integração e contrato com Vitest. Checks C9, C10, C15, C27.
**Gate**: `npm run test:core -- -t 'WT22 ' --reporter=verbose`

**Done when**:

- [x] Gravar vencimento confirmado e geração do arquivamento, encerrar agentes e terminais no aceite e recuperar interrupções. Desarquivar cancela o agendamento. Ligar também às entradas por memória. Testar cancelar e restaurar em corrida.
- [x] Comprovar 4 critérios identificados acima e passar o gate com testes realmente selecionados.

### T23: Remover somente a pasta e as worktrees pertencentes à atividade

**Reuses**: checagens de identidade e diário de trabalhos do módulo remove.
**Where**: `apps/service/src/lifecycle/remove.ts`
**Depends on**: T22
**Requirement**: ARCH-01
**Tests**: Integração e contrato com Vitest. Cobrir diretamente o resultado da tarefa e os casos de falha indicados.
**Gate**: `npm run test:core -- -t 'WT23 ' --reporter=verbose`

**Done when**:

- [x] Implementar as etapas recuperáveis de remoção física comuns à exclusão manual e por prazo. Verificar identidade e registro Git, testar links, clone vizinho, branches com commits e retomada após cada efeito em disco.
- [x] Executar pelo menos dois casos próprios, sucesso e falha ou repetição e passar o gate com testes realmente selecionados.

### T24: Expurgar dados da atividade e concluir a exclusão

**Reuses**: Store.once, histórico do serviço, tabelas filhas e diário de exclusão.
**Where**: `apps/service/src/lifecycle/delete.ts`
**Depends on**: T23
**Requirement**: ARCH-01
**Tests**: Integração e contrato com Vitest. Checks C12.
**Gate**: `npm run test:core -- -t 'WT24 ' --reporter=verbose`

**Done when**:

- [x] Concluir o pedido manual após reconciliar o disco. Remover descendentes e dados replicados no histórico/operations sem atingir registros independentes. Persistir marcador mínimo para replay; duas chamadas repetidas terminam no mesmo resultado.
- [x] Comprovar 1 critério identificado acima e passar o gate com testes realmente selecionados.

### T25: Processar vencimentos mesmo com a janela fechada

**Reuses**: CleanupScheduler, recuperação na inicialização e jobs idempotentes.
**Where**: `apps/service/src/lifecycle/scheduler.ts`
**Depends on**: T22, T24
**Requirement**: ARCH-01
**Tests**: Integração e contrato com Vitest. Checks C18, C19, C20, C21, C25.
**Gate**: `npm run test:core -- -t 'WT25 ' --reporter=verbose`

**Done when**:

- [x] Acordar na inicialização e no próximo vencimento; executar o mesmo fluxo da ação manual. Conservar política anterior das worktrees e arquivos legados sem vencimento. Testar serviço sem cliente, timer atrasado e desarquivamento.
- [x] Comprovar 5 critérios identificados acima e passar o gate com testes realmente selecionados.

### T26: Exibir arquivadas, prazo e ações de ciclo de vida

**Reuses**: ArchivePanel, projeção de atividades, preferências no perfil e fluxo de memória.
**Where**: `apps/ui/src/lifecycle/ArchivePanel.tsx`
**Depends on**: T9, T21, T22, T24, T25
**Requirement**: ARCH-01
**Tests**: Playwright com o serviço do ambiente. Checks C11, C13, C14, C16, C17, C23, C24, C26, C28, C29, C30, C31.
**Gate**: `npm run test:ui -- --grep 'WT26 ' --reporter=list`

**Done when**:

- [x] Retirar arquivadas da navegação ativa, exibir vencimento e restaurar ou excluir agora. Usar o padrão global atual no formulário e permitir substituição apenas naquele arquivamento. Mostrar prévia e testar confirmar ou cancelar com terminais reais.
- [x] Comprovar 12 critérios identificados acima e passar o gate com testes realmente selecionados.

### T27: Conferir os fluxos visuais integrados

**Reuses**: fixture Playwright com serviço temporário e estados de layout.
**Where**: `tests/ui/layout.spec.ts`
**Depends on**: T11, T14, T16, T17, T20, T26
**Requirement**: HEAD-01, TABS-01, CHAT-01, ARCH-01
**Tests**: Playwright com o serviço do ambiente. Checks C53, C54, C55, C56, C57.
**Gate**: `npm run test:ui -- --grep 'WT27 ' --reporter=list`

**Done when**:

- [x] Percorrer pedido do CSV, navegação por links, arquivo editado, abas, cabeçalho, criação a partir da origem e arquivamento. Produzir cinco screenshots no tamanho original pelos fluxos reais; validar também foco e acesso às ações.
- [x] Registrar as cinco imagens nos caminhos e tamanhos abaixo.
  - `.specs/features/area-de-trabalho/captures/01-nova-atividade.running.png` — 1093 × 671
  - `.specs/features/area-de-trabalho/captures/02-projetos-e-grupos.running.png` — 1948 × 772
  - `.specs/features/area-de-trabalho/captures/03-conversa-atividade-teste-2.running.png` — 649 × 544
  - `.specs/features/area-de-trabalho/captures/04-arquivo-csv-atividade-teste-2.running.png` — 2559 × 568
  - `.specs/features/area-de-trabalho/captures/05-sessão-global.running.png` — 701 × 748
- [x] Comprovar 5 critérios identificados acima e passar o gate com testes realmente selecionados.

## Checks

Cada linha referencia exatamente um critério da especificação. As imagens são as provas de composição das cinco telas. T11 e T27 também verificam por seletores a trilha e as ações de cada tela.

**C1** - Quando a pessoa configura uma sessão delegada o Mirai deve oferecer “Acesso total (YOLO)” entre os modos de criação. (AGENT-01, AC 1, T5)
Proof: run ui | ✓ WT5 AGENT-01.01 YOLO disponível na criação delegada

**C2** - Quando uma segunda delegada em YOLO solicita edição de uma worktree já reservada por outra delegada em YOLO o Mirai deve exibir à pessoa o aviso de conflito entre as duas tarefas. (AGENT-01, AC 2, T5)
Proof: run ui | ✓ WT5 AGENT-01.02 duas delegadas em YOLO mostram conflito

**C3** - Enquanto o conflito entre as delegadas em YOLO persistir sem autorização explícita da pessoa o Mirai deve manter a segunda edição bloqueada. (AGENT-01, AC 3, T4)
Proof: run core | ✓ WT4 AGENT-01.03 segunda delegada aguarda autorização antes de escrever

**C4** - Quando a pessoa abre as configurações de criação de sessão o Mirai deve oferecer “Somente leitura”, “Editar na atividade” e “Acesso total (YOLO)” como modos padrão. (AGENT-01, AC 4, T5)
Proof: run ui | ✓ WT5 AGENT-01.04 configurações oferecem os três modos

**C5** - Quando a pessoa cria uma sessão o Mirai deve permitir escolher seu modo antes de iniciá-la, com a preferência configurada como sugestão na criação direta. (AGENT-01, AC 5, T5)
Proof: run ui | ✓ WT5 AGENT-01.05 criação direta permite substituir a preferência

**C6** - Enquanto a principal estiver no modo “Editar na atividade” o Mirai deve permitir que Codex e Claude Code criem, releiam e modifiquem arquivos na própria pasta da atividade, inclusive em uma atividade sem projetos. (AGENT-01, AC 6, T6)
Proof: run live | PASS WT6 AGENT-01.06 Codex escreve e relê CSV sem projeto
Proof: run core | ✓ WT3 AGENT-01.06 contrato da principal Claude cria relê e modifica CSV sem projetos

**C7** - Enquanto a sessão estiver em “Somente leitura” o Mirai deve impedir a alteração de arquivos pelo agente. (AGENT-01, AC 7, T3)
Proof: run core | ✓ WT3 AGENT-01.07 ambos os provedores preservam arquivo em leitura

**C8** - Quando o Mirai retoma uma sessão já configurada o Mirai deve reaplicar o modo salvo para aquela sessão. (AGENT-01, AC 8, T3)
Proof: run core | ✓ WT3 AGENT-01.08 os dois provedores reaplicam modo na retomada

**C9** - Quando uma atividade passa de ativa a arquivada o Mirai deve calcular seu vencimento a partir desse arquivamento. (ARCH-01, AC 1, T22)
Proof: run core | ✓ WT22 ARCH-01.01 vencimento parte do instante do arquivamento

**C10** - Quando a pessoa desarquiva uma atividade o Mirai deve cancelar a exclusão automática agendada para aquele arquivamento. (ARCH-01, AC 2, T22)
Proof: run core | ✓ WT22 ARCH-01.02 restaurar cancela a geração agendada

**C11** - Enquanto a atividade estiver arquivada o Mirai deve oferecer a ação “Excluir agora”. (ARCH-01, AC 3, T26)
Proof: run ui | ✓ WT26 ARCH-01.03 arquivada oferece Excluir agora

**C12** - Quando a pessoa conclui a ação “Excluir agora” numa atividade arquivada elegível para exclusão o Mirai deve excluí-la imediatamente. (ARCH-01, AC 4, T24)
Proof: run core | ✓ WT24 ARCH-01.04 exclusão manual conclui antes do vencimento

**C13** - Enquanto a pessoa ainda não tiver definido um prazo global o Mirai deve usar 15 dias como padrão para exclusão após arquivamento. (ARCH-01, AC 5, T26)
Proof: run ui | ✓ WT26 ARCH-01.05 primeiro arquivamento sugere 15 dias

**C14** - Quando a pessoa salva um novo prazo nas configurações globais o Mirai deve usar esse prazo como padrão ao abrir o formulário de arquivamento em qualquer ambiente. (ARCH-01, AC 6, T26)
Proof: run ui | ✓ WT26 ARCH-01.06 prazo global preenche o formulário em dois ambientes

**C15** - Quando a pessoa informa um prazo diferente ao arquivar uma atividade o Mirai deve calcular o vencimento daquele arquivamento usando o prazo informado. (ARCH-01, AC 7, T22)
Proof: run core | ✓ WT22 ARCH-01.07 prazo escolhido determina o vencimento individual

**C16** - Quando a pessoa escolhe um prazo específico no formulário de arquivamento o Mirai deve preservar o valor da preferência global. (ARCH-01, AC 8, T26)
Proof: run ui | ✓ WT26 ARCH-01.08 editar prazo da atividade conserva preferência global

**C17** - Quando a pessoa altera o prazo global o Mirai deve preservar a data de exclusão de cada atividade já arquivada, inclusive das que usaram o padrão anterior. (ARCH-01, AC 9, T26)
Proof: run ui | ✓ WT26 ARCH-01.09 alterar padrão preserva vencimento anterior

**C18** - Quando uma exclusão definitiva ocorre por ação manual ou por vencimento o Mirai deve remover a pasta da atividade e seu conteúdo, incluindo os arquivos e as worktrees gerenciadas para aquela atividade. (ARCH-01, AC 10, T25)
Proof: run core | ✓ WT25 ARCH-01.10 remoção manual e por prazo apaga a raiz e checkouts

**C19** - Quando uma exclusão definitiva ocorre por ação manual ou por vencimento o Mirai deve remover do Mirai as conversas daquela atividade. (ARCH-01, AC 11, T25)
Proof: run core | ✓ WT25 ARCH-01.11 remoção manual e por prazo expurga conversas da atividade

**C20** - Quando uma exclusão definitiva ocorre por ação manual ou por vencimento o Mirai deve preservar os arquivos, as alterações locais e a branch em uso de cada clone original. (ARCH-01, AC 12, T25)
Proof: run core | ✓ WT25 ARCH-01.12 clone original conserva arquivos branch e mudanças locais

**C21** - Quando uma exclusão definitiva ocorre por ação manual ou por vencimento o Mirai deve preservar as branches Git, inclusive as associadas às worktrees removidas. (ARCH-01, AC 13, T25)
Proof: run core | ✓ WT25 ARCH-01.13 todas as referências de branches mantêm o mesmo commit

**C22** - Quando a pessoa solicita arquivamento o Mirai deve verificar os arquivos da atividade abertos no Mirai, as alterações sem commit (incluindo arquivos novos não rastreados) e as branches das worktrees com commits ainda não integrados à referência de origem. (ARCH-01, AC 14, T21)
Proof: run core | ✓ WT21 ARCH-01.14 prévia identifica arquivo aberto alterações e branch sem merge

**C23** - Se a verificação encontrar pendências o Mirai deve apresentar os arquivos ou branches afetados e pedir confirmação antes de arquivar. (ARCH-01, AC 15, T26)
Proof: run ui | ✓ WT26 ARCH-01.15 pendências identificadas exigem confirmação

**C24** - Quando a pessoa cancela o aviso de pendências o Mirai deve manter a atividade ativa e sem vencimento. (ARCH-01, AC 16, T26)
Proof: run ui | ✓ WT26 ARCH-01.16 cancelamento mantém atividade ativa sem prazo

**C25** - Quando uma atividade arquivada com pendências confirmadas vence ou a pessoa escolhe “Excluir agora” o Mirai deve prosseguir com a exclusão sem pedir nova confirmação dessas pendências. (ARCH-01, AC 17, T25)
Proof: run core | ✓ WT25 ARCH-01.17 pendências aceitas permitem exclusão manual e automática

**C26** - Quando a pessoa solicita arquivar uma atividade com terminais em execução o Mirai deve listar no aviso os terminais que serão encerrados, inclusive os que estão em segundo plano. (ARCH-01, AC 18, T26)
Proof: run ui | ✓ WT26 ARCH-01.18 aviso lista terminal visível e em segundo plano

**C27** - Quando a pessoa confirma o arquivamento o Mirai deve encerrar os terminais daquela atividade, preservando os processos das demais atividades. (ARCH-01, AC 19, T22)
Proof: run core | ✓ WT22 ARCH-01.19 confirmar encerra apenas terminais da atividade

**C28** - Quando a pessoa cancela o arquivamento o Mirai deve manter em execução os terminais listados no aviso. (ARCH-01, AC 20, T26)
Proof: run ui | ✓ WT26 ARCH-01.20 cancelar preserva o mesmo processo de terminal

**C29** - Quando uma atividade é arquivada o Mirai deve movê-la da lista “Atividades” para “Arquivadas”. (ARCH-01, AC 21, T26)
Proof: run ui | ✓ WT26 ARCH-01.21 arquivamento move item para Arquivadas

**C30** - Quando a pessoa desarquiva uma atividade o Mirai deve devolvê-la à lista “Atividades”. (ARCH-01, AC 22, T26)
Proof: run ui | ✓ WT26 ARCH-01.22 restaurar devolve atividade à navegação ativa

**C31** - Quando a pessoa abre “Arquivadas” o Mirai deve indicar o vencimento das atividades com exclusão agendada. (ARCH-01, AC 23, T26)
Proof: run ui | ✓ WT26 ARCH-01.23 Arquivadas mostra o vencimento individual

**C32** - Quando a pessoa alterna da atividade A para a atividade B o Mirai deve exibir o conjunto de abas abertas de B. (TABS-01, AC 1, T9)
Proof: run ui | ✓ WT9 TABS-01.01 selecionar B troca para as abas de B

**C33** - Quando a pessoa retorna à atividade A o Mirai deve recuperar as abas que estavam abertas em A antes da troca. (TABS-01, AC 2, T9)
Proof: run ui | ✓ WT9 TABS-01.02 retornar a A restaura as abas de A

**C34** - Quando a pessoa fecha e reabre o Mirai e volta a uma atividade o Mirai deve recuperar o conjunto de abas daquela atividade tal como estava ao fechar o aplicativo, incluindo sessões, arquivos e terminais que estavam abertos. (TABS-01, AC 3, T14)
Proof: run desktop | PASS WT14 TABS-01.03 reabrir Electron recupera os três tipos de aba

**C35** - Quando a pessoa fecha uma aba de uma atividade o Mirai deve remover essa aba do conjunto persistido daquela atividade. (TABS-01, AC 4, T9)
Proof: run ui | ✓ WT9 TABS-01.04 fechar aba remove o item do conjunto persistido

**C36** - Quando a pessoa fecha pelo × a aba de um terminal em execução o Mirai deve manter o processo do terminal em segundo plano. (TABS-01, AC 5, T13)
Proof: run ui | ✓ WT13 TABS-01.05 fechar aba mantém shell em execução

**C37** - Quando a pessoa reabre um terminal que continua em execução após fechar sua aba o Mirai deve reconectar a aba ao mesmo processo. (TABS-01, AC 6, T13)
Proof: run ui | ✓ WT13 TABS-01.06 reabrir terminal oculto recupera o mesmo processo

**C38** - Quando a pessoa escolhe “Encerrar terminal” o Mirai deve encerrar o processo do terminal selecionado. (TABS-01, AC 7, T12)
Proof: run core | ✓ WT12 TABS-01.07 encerrar terminal finaliza somente o PID escolhido

**C39** - Enquanto o explorador da direita estiver visível o Mirai deve listar os terminais abertos da atividade atual, inclusive os que estão em segundo plano com a aba fechada. (TABS-01, AC 8, T13)
Proof: run ui | ✓ WT13 TABS-01.08 explorador lista terminais visíveis e ocultos da atividade

**C40** - Quando a pessoa seleciona um terminal no explorador da direita o Mirai deve ativar a aba daquele terminal, reabrindo-a caso esteja fechada. (TABS-01, AC 9, T13)
Proof: run ui | ✓ WT13 TABS-01.09 seleção no explorador ativa ou reabre a mesma aba

**C41** - Quando a pessoa aciona “Encerrar terminal” na lista do explorador o Mirai deve retirar o terminal encerrado da lista de terminais abertos. (TABS-01, AC 10, T13)
Proof: run ui | ✓ WT13 TABS-01.10 encerramento no explorador remove o terminal da lista

**C42** - Quando a pessoa abre Global 2 enquanto Global 1 está aberta o Mirai deve exibir as duas conversas em abas da mesma faixa de “Globais”. (TABS-01, AC 11, T9)
Proof: run ui | ✓ WT9 TABS-01.11 duas globais compartilham uma faixa

**C43** - Quando a pessoa alterna de “Globais” para uma atividade o Mirai deve preservar o conjunto de abas de “Globais” para a próxima visita. (TABS-01, AC 12, T9)
Proof: run ui | ✓ WT9 TABS-01.12 faixa global sobrevive à visita à atividade

**C44** - Quando a pessoa sai completamente do aplicativo com terminais em execução o Mirai deve manter esses processos em execução, inclusive os terminais cujas abas já estavam fechadas. (TABS-01, AC 13, T14)
Proof: run desktop | PASS WT14 TABS-01.13 processos com abas abertas e fechadas sobrevivem à saída

**C45** - Quando a pessoa reabre o Mirai com uma aba restaurada de terminal cujo processo continua em execução o Mirai deve reconectar a aba ao processo original sem repetir o comando. (TABS-01, AC 14, T14)
Proof: run desktop | PASS WT14 TABS-01.14 reconexão chega ao PID original sem repetir comando

**C46** - Quando a pessoa reabre o Mirai após fechar a aba de um terminal que continua em execução o Mirai deve disponibilizar o terminal no explorador da atividade, preservando a aba fechada. (TABS-01, AC 15, T14)
Proof: run desktop | PASS WT14 TABS-01.15 terminal oculto reaparece só no explorador

**C47** - Quando a pessoa aciona o botão “+” após a última aba da atividade o Mirai deve oferecer a escolha de sessão, arquivo ou terminal para abrir na faixa de abas. (TABS-01, AC 16, T9)
Proof: run ui | ✓ WT9 TABS-01.16 mais oferece sessão arquivo e terminal

**C48** - Quando a pessoa reabre o Mirai após sair com edições pendentes em uma aba de arquivo o Mirai deve restaurar o texto editado na aba com a indicação “Não salvo”. (TABS-01, AC 17, T14)
Proof: run desktop | PASS WT14 TABS-01.17 rascunho recupera texto e estado Não salvo

**C49** - Enquanto houver apenas um rascunho no editor o Mirai deve preservar o conteúdo do arquivo em disco até a pessoa acionar “Salvar”. (TABS-01, AC 18, T10)
Proof: run ui | ✓ WT10 TABS-01.18 arquivo muda no disco apenas após Salvar

**C50** - Quando a pessoa seleciona outra aba ou atividade e retorna ao editor o Mirai deve preservar o rascunho da aba. (TABS-01, AC 19, T10)
Proof: run ui | ✓ WT10 TABS-01.19 rascunho permanece ao trocar de aba e atividade

**C51** - Quando a pessoa escolhe um item no seletor “+” o Mirai deve focar a aba do item, abrindo-a se necessário e preservando as outras abas. (TABS-01, AC 20, T9)
Proof: run ui | ✓ WT9 TABS-01.20 seletor abre ou foca sem perder abas irmãs

**C52** - Quando a pessoa fecha a última aba de uma atividade o Mirai deve manter o controle “+” disponível para abrir a próxima. (TABS-01, AC 21, T9)
Proof: run ui | ✓ WT9 TABS-01.21 mais continua disponível na faixa vazia

**C53** - Quando a pessoa abre “Nova atividade” o Mirai deve exibir uma única trilha de navegação com ambiente e “Nova atividade” na tela de `captures/01-nova-atividade.png`. (HEAD-01, AC 1, T27)
Proof: browser captures/01-nova-atividade.running.png

**C54** - Quando a pessoa abre o catálogo o Mirai deve exibir uma única trilha com ambiente e “Projetos e grupos” na tela de `captures/02-projetos-e-grupos.png`. (HEAD-01, AC 2, T27)
Proof: browser captures/02-projetos-e-grupos.running.png

**C55** - Quando a pessoa abre a conversa principal o Mirai deve exibir uma única trilha no formato “Windows / Atividades / Teste-2 / Principal” usando o ambiente e os títulos reais na tela de `captures/03-conversa-atividade-teste-2.png`. (HEAD-01, AC 3, T27)
Proof: browser captures/03-conversa-atividade-teste-2.running.png

**C56** - Quando a pessoa abre um arquivo da atividade o Mirai deve mostrar o nome do arquivo no último segmento da mesma trilha, como “Windows / Atividades / Teste-2 / numeros.csv”, na tela de `captures/04-arquivo-csv-atividade-teste-2.png`. (HEAD-01, AC 4, T27)
Proof: browser captures/04-arquivo-csv-atividade-teste-2.running.png

**C57** - Quando a pessoa abre uma global o Mirai deve exibir uma única trilha com ambiente, “Globais” e título da conversa na tela de `captures/05-sessão-global.png`. (HEAD-01, AC 5, T27)
Proof: browser captures/05-sessão-global.running.png

**C58** - O Mirai deve identificar o ambiente por seu nome na trilha sem o ícone variável e sem expor o caminho interno da sessão ou do arquivo no cabeçalho. (HEAD-01, AC 6, T11)
Proof: run ui | ✓ WT11 HEAD-01.06 cabeçalho textual omite ícone variável e caminhos internos

**C59** - Quando uma resposta contém Markdown o Mirai deve renderizar títulos, listas, tabelas, citações, ênfase, código inline e blocos de código com suas respectivas semânticas. (CHAT-01, AC 1, T15)
Proof: run ui | ✓ WT15 CHAT-01.01 Markdown renderiza a semântica dos sete formatos

**C60** - Quando a resposta contém uma frase entre marcas de destaque (`==frase==`) o Mirai deve exibir a frase com marca-texto. (CHAT-01, AC 2, T15)
Proof: run ui | ✓ WT15 CHAT-01.02 frase entre marcas ganha destaque

**C61** - Quando um bloco informa uma linguagem reconhecida o Mirai deve exibir o código com realce de sintaxe e ação de cópia do bloco. (CHAT-01, AC 3, T15)
Proof: run ui | ✓ WT15 CHAT-01.03 código reconhecido tem realce e cópia isolada

**C62** - Quando a pessoa aciona um link para arquivo da atividade ou worktree o Mirai deve resolver o destino no ambiente da conversa e abrir ou focar a aba do arquivo correspondente. (CHAT-01, AC 4, T16)
Proof: run ui | ✓ WT16 CHAT-01.04 link seleciona arquivo correto sem duplicar a aba

**C63** - Se o arquivo indicado estiver indisponível o Mirai deve identificar o destino indisponível mantendo a conversa acessível. (CHAT-01, AC 5, T16)
Proof: run ui | ✓ WT16 CHAT-01.05 arquivo indisponível mantém acesso à conversa

**C64** - O Mirai deve renderizar as mensagens sem executar instruções de shell ou scripts contidos nelas. (CHAT-01, AC 6, T15)
Proof: run ui | ✓ WT15 CHAT-01.06 mensagem renderizada não executa script nem comando

**C65** - Quando o chat exibe um bloco de comando compatível com o shell da sessão o Mirai deve apresentar três botões de ícone com descrições ao passar o mouse e nomes acessíveis: “Copiar”, “Revisar no terminal” e “Executar no terminal”. (TERM-01, AC 1, T17)
Proof: run ui | ✓ WT17 TERM-01.01 bloco shell compatível mostra três ícones acessíveis

**C66** - Quando a pessoa aciona “Copiar” o Mirai deve copiar o conteúdo do bloco de comando para a área de transferência. (TERM-01, AC 2, T17)
Proof: run ui | ✓ WT17 TERM-01.02 copiar transfere exatamente o conteúdo do bloco

**C67** - Quando a pessoa aciona “Revisar no terminal” o Mirai deve abrir a aba de um novo terminal na pasta da sessão de origem com o comando disponível para edição, aguardando Enter para executá-lo. (TERM-01, AC 3, T17)
Proof: run ui | ✓ WT17 TERM-01.03 revisar abre novo terminal na origem e espera Enter

**C68** - Quando a pessoa aciona “Executar no terminal” o Mirai deve executar o comando em um novo terminal na pasta da sessão de origem e exibir sua aba. (TERM-01, AC 4, T17)
Proof: run ui | ✓ WT17 TERM-01.04 executar abre novo terminal na origem a cada gesto

**C69** - Quando a pessoa abre o cadastro de projeto o Mirai deve oferecer um seletor de pasta para o caminho do clone no ambiente escolhido. (REPO-01, AC 1, T19)
Proof: run ui | ✓ WT19 REPO-01.01 picker navega no ambiente escolhido

**C70** - O Mirai deve usar o nome da pasta raiz do clone como nome do projeto no catálogo, inclusive para projetos cadastrados anteriormente. (REPO-01, AC 2, T18)
Proof: run core | ✓ WT18 REPO-01.02 catálogo deriva o nome da pasta inclusive no legado

**C71** - O Mirai deve apresentar o formulário de cadastro sem o campo “Nome do projeto”. (REPO-01, AC 3, T19)
Proof: run ui | ✓ WT19 REPO-01.03 formulário elimina o campo Nome do projeto

**C72** - Quando a pessoa seleciona um clone Git válido o Mirai deve listar no seletor de referência padrão as branches locais e remotas conhecidas por aquele clone. (REPO-01, AC 4, T19)
Proof: run ui | ✓ WT19 REPO-01.04 lista oferece branches locais e remotas do clone

**C73** - Quando a pessoa cadastra o projeto o Mirai deve aceitar como referência padrão apenas uma branch selecionada na lista, sem entrada manual de referências. (REPO-01, AC 5, T18)
Proof: run core | ✓ WT18 REPO-01.05 cadastro só aceita branch válida da lista

**C74** - Quando a pessoa escolhe “Nova atividade com estes repositórios…” no menu de contexto da origem o Mirai deve abrir o formulário “Nova atividade” com o ambiente, os projetos e suas referências preenchidos a partir da origem. (REUSE-01, AC 1, T20)
Proof: run ui | ✓ WT20 REUSE-01.01 menu de contexto preenche ambiente projetos e referências

**C75** - Quando o formulário é aberto pela atividade de origem o Mirai deve preencher os campos editáveis de provedor e modo de acesso com os valores da sessão principal de origem, inclusive YOLO quando configurado. (REUSE-01, AC 2, T20)
Proof: run ui | ✓ WT20 REUSE-01.02 nova principal herda provedor e YOLO editáveis

**C76** - Quando a pessoa altera título, seleção de projetos, referências, provedor ou modo de acesso nesse formulário o Mirai deve manter essas alterações no rascunho da nova atividade até a confirmação. (REUSE-01, AC 3, T20)
Proof: run ui | ✓ WT20 REUSE-01.03 edições ficam no rascunho até a confirmação

**C77** - Quando a pessoa confirma “Criar atividade” o Mirai deve criar uma atividade independente com os valores finais do formulário, uma conversa principal nova e worktrees próprias para os projetos selecionados. (REUSE-01, AC 4, T20)
Proof: run ui | ✓ WT20 REUSE-01.04 criação confirmada tem nova principal e worktrees próprias

**C78** - O Mirai deve manter as conversas, o contexto e os arquivos da atividade de origem fora da nova atividade. (REUSE-01, AC 5, T20)
Proof: run ui | ✓ WT20 REUSE-01.05 histórico contexto e arquivos locais permanecem na origem

**C79** - Quando a pessoa abre “Nova atividade” diretamente o Mirai deve apresentar o formulário sem o campo “Partir de atividade”. (REUSE-01, AC 6, T20)
Proof: run ui | ✓ WT20 REUSE-01.06 criação direta não oferece Partir de atividade

## Handoff

**Settled mid-build:** A resposta “1” à pergunta da revisão visual confirma a lateral recolhível em janelas estreitas (AD-004). Em 2026-12-10, o usuário delimitou a prova autenticada de T6: “eu nao tenho login para o claude, vamos seguir só com a validação do codex”. O suporte ao Claude permanece no produto. Lotes previstos por fases: T1–T6, T7–T11, T12–T20, T21–T27.
**Dispatched:** Lote agentes (T1–T6), base 59a1bbf, retornou. T1–T5 concluídas em e58b3a6, e5a2b10, c3ff5a2, 30043f5 e ebd14d4. Correção validada da instrução de escrita em 9c0fd4b. T6 concluída com o Codex autenticado. Lote de abas T7–T11 concluído em 163d301, 697fb2a, 5273cf6, 4bca3bd e 241219e. Lote de terminais, chat e catálogo T12–T20 concluído em e7fb5de. Lote de arquivamento e revisão integrada T21–T27 concluído em 31b4d8a. Em 31b4d8a retornaram as revisões independentes de código e telas. Os dez achados de código foram tratados. A comparação visual alcançou as cinco trilhas. A lateral responsiva e os limites dos recortes diferem das referências completas. A segunda revisão independente retornou em d521b79. As cinco telas atenderam aos critérios de cabeçalho e ações. O percurso verificou a lateral recolhível em 649 e 701 px.
**Walked:** T6 com o Codex real no WSL: criou numeros.csv com a coluna numero e o valor 1953, retomou o mesmo thread após reinício do serviço, leu um valor aleatório presente apenas em disco e acrescentou 2026. Conteúdo final conferido em disco. O Claude devolveu “Not logged in · Please run /login”. O ensaio foi repetido com Codex após a decisão de escopo e terminou com PASS WT6. As cinco capturas de referência anteriores à mudança foram reproduzidas no Electron no perfil de teste. Em 9dfe5d2, um percurso adicional no Electron com o Codex autenticado partiu de uma atividade sem repositórios, solicitou o CSV por chat, abriu o link Markdown enviado pelo próprio agente e verificou a aba numeros.csv, os bytes em disco e o retorno à conversa Principal. T27 usa duas conexões de serviço e o perfil descartável da fixture Playwright. Para retomar as cinco imagens a partir da raiz do repositório, execute `MIRAI_CAPTURE_DIR="$PWD/.specs/features/area-de-trabalho/captures" npm run test:ui -- --grep 'WT27 ' --reporter=list`. O primeiro ambiente da fixture tem o nome Windows. A fixture cria a atividade ativa Teste-2, uma atividade arquivada, a adicional Imprimir 1555 e cinco globais. O percurso abre Nova atividade, Projetos e grupos, Teste-2 / Principal, o link numeros.csv da resposta do agente de teste e Global 1. Mede cada viewport no tamanho do PNG de origem. As capturas mostram a área do aplicativo em Chromium no Linux. O ensaio também edita e salva o CSV, retorna ao chat, cria uma atividade pelo menu de contexto e a arquiva.
