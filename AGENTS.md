# Contexto do Mirai

## Migrações do perfil

Use a [skill mirai-database-migrations](.agents/skills/mirai-database-migrations/SKILL.md)
ao alterar o esquema SQLite do perfil ou implementar, revisar ou diagnosticar
uma migração de dados.

## Releases

Ao preparar uma release, consulte as [notas de release](docs/releases/)
e os [caminhos de atualização](docs/development/database-migrations.md#caminhos-de-atualização).

## Interface

Para alterar o renderer ou uma interação do Electron, use a
[skill mirai-ui-development](.agents/skills/mirai-ui-development/SKILL.md)
desde o início e conclua com a
[skill mirai-ui-review](.agents/skills/mirai-ui-review/SKILL.md).
Para pedidos apenas de revisão ou auditoria, use diretamente `mirai-ui-review`.

O [Design System](docs/development/design-system.md) define os contratos
e exemplos para o desenvolvimento e a revisão.
