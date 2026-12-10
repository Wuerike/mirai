# Mirai

## Decisions

### AD-001

- **Decision**: Electron abre a janela, React compõe a interface e um serviço Node.js separado controla agentes, terminais, Git e worktrees no ambiente da atividade.
- **Reason**: A pessoa escolheu a divisão de processos do T3 Code para dar às sessões um ciclo de vida próprio e permitir o reaproveitamento do serviço por outro cliente no futuro.
- **Trade-off**: Distribuição, inicialização e reconexão passam a envolver um processo adicional. O cliente Windows precisa localizar o serviço na distribuição WSL correta.
- **Scope**: Aplicativo desktop, interface, protocolo local e serviço por ambiente.
- **Date**: 2026-12-10
- **Status**: active

### AD-002 — Navegação e formulários da área de trabalho

- **Status**: active (AD-002)
- **Decision**: As cinco capturas de cabeçalhos registram as telas de origem. O pedido determina as diferenças para a nova área de trabalho: uma trilha textual por tela, abas por atividade, arquivadas em seção própria e formulários simplificados de criação e cadastro.
- **Reason**: A pessoa pediu “poderia ser sempre 1 header que vai adicionado `/` e criando os subniveis”, “eu evitaria listar ali os paths \"internos\" do mirai”, “Em Nova atividade remover \"Partir de atividade\"” e “Remover \"Nome do projeto\"”. Na discussão escolheu usar o nome da pasta do clone e selecionar a referência padrão em uma lista.
- **Scope**: Área de trabalho desktop. As decisões de interação e as diferenças de cada captura estão na especificação da área de trabalho.

### AD-003 — Persistência da área de trabalho

- **Status**: active (AD-003)
- **Decision**: Abas e rascunhos de atividade pertencem ao SQLite do serviço do ambiente. O perfil desktop guarda a faixa de Globais e as preferências globais.
- **Reason**: À pergunta “Qual comportamento você prefere?”, a pessoa respondeu “1”, escolhendo “Guardar junto da atividade”. O arquivamento e a exclusão consultam os mesmos registros que a interface restaura.
- **Trade-off**: A restauração da atividade aguarda a conexão com o ambiente de origem.

## Handoff

- **Feature**: .specs/features/area-de-trabalho
- **Phase / Task**: Phase 1, T6
- **Completed**: T1–T5
- **In-progress**: `tests/live/agent-files.ts`, ensaio real de escrita por ambos os provedores.
- **Next step**: Reexecutar `npm run test:live -- agent-files` após autenticação do Claude no ambiente Linux. Se o usuário aceitar antecipar as abas, registrar a decisão e iniciar T7–T11 preservando a prova pendente de T6.
- **Blockers**: O Claude do serviço devolveu “Not logged in · Please run /login”. Codex real passou. A sequência aprovada prevê concluir o lote antes de iniciar o próximo.
- **Uncommitted files**: `tests/live/agent-files.ts`, `tests/live/run.mjs`.
- **Branch**: master
