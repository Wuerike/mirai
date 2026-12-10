# Mirai

## Decisions

### AD-001

- **Decision**: Electron abre a janela, React compõe a interface e um serviço Node.js separado controla agentes, terminais, Git e worktrees no ambiente da atividade.
- **Reason**: A pessoa escolheu a divisão de processos do T3 Code para dar às sessões um ciclo de vida próprio e permitir o reaproveitamento do serviço por outro cliente no futuro.
- **Trade-off**: Distribuição, inicialização e reconexão passam a envolver um processo adicional. O cliente Windows precisa localizar o serviço na distribuição WSL correta.
- **Scope**: Aplicativo desktop, interface, protocolo local e serviço por ambiente.
- **Date**: 2026-12-10
- **Status**: active

## Handoff
