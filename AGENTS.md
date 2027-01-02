# Desenvolvimento do Mirai

Ao implementar, corrigir ou refatorar código em qualquer camada, use
[mirai-development](.agents/skills/mirai-development/SKILL.md) desde o
início e conclua com [mirai-review](.agents/skills/mirai-review/SKILL.md).
Em pedidos somente de revisão ou auditoria, use diretamente mirai-review.

Ao editar os guias, siga o [critério de documentação](docs/development/architecture/documentation.md)
e execute `npm run check:docs`.

## Migrações do perfil

Use também [mirai-database-migrations](.agents/skills/mirai-database-migrations/SKILL.md)
ao alterar ou revisar o esquema SQLite do perfil ou ao implementar, revisar
ou diagnosticar uma migração de dados.

## Releases

Ao preparar uma release, consulte as [notas de release](docs/releases/)
e os [caminhos de atualização](docs/development/database-migrations.md#caminhos-de-atualização).
