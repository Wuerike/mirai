# Contexto do Mirai

Use estes documentos como ponto de partida ao trabalhar com migrações do
perfil ou preparar uma release.

- [Migrações do banco de dados](docs/development/database-migrations.md) — versões suportadas,
  arquivos envolvidos, backups e como implementar e testar uma migração.
- [Notas de release](docs/releases/) — mudanças publicadas e instruções de
  atualização por versão.

## Interface

Antes de alterar o renderer ou uma interação do Electron, consulte o
[guia de desenvolvimento](docs/development/ui-development.md) e os
[contratos e exemplos](docs/development/design-system.md). Procure uma composição
existente e importe os controles pela [API pública](apps/ui/src/ui/index.ts).
Preserve densidade, tokens semânticos, teclado e foco.

Use a [skill mirai-ui-review](.agents/skills/mirai-ui-review/SKILL.md) no menor alcance
que cubra a mudança. Para um ajuste local, confira o estado renderizado e
uma interação vizinha. Para uma mudança compartilhada, compare consumidores
em regiões distintas e inclua alto contraste. Atualize contrato, história e
roteiro de revisão quando o comportamento mudar.
