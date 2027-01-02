# Desenvolvimento do Mirai

Antes de editar, localize [quem decide o resultado](architecture/code-organization.md),
um uso equivalente e o teste mais próximo. Siga os consumidores até a última
camada afetada. Consulte só as diretrizes pertinentes.

| Decisão | Referência |
|---|---|
| Onde implementar ou compartilhar | [Dependências e contratos](architecture/code-organization.md#dependências-e-contratos) e [padrões a evitar](architecture/anti-patterns.md) |
| Como preservar estado, autorização e efeitos | [Comportamento](architecture/behavior.md) |
| Como alterar o esquema SQLite ou converter dados do perfil entre versões | [mirai-database-migrations](../../.agents/skills/mirai-database-migrations/SKILL.md) |
| Como compor uma interface | [Design System](ui/design-system.md) e [organização do renderer](ui/architecture/code-organization.md) |
| Como criar ou alterar um controle | [Contratos visuais](ui/architecture/components.md#contratos-visuais) e [Storybook](ui/architecture/storybook.md) |

Reutilize a implementação responsável pela decisão. Corrija divergências
no escopo da tarefa e sinalize as demais sem exigir uma migração geral.
Proteja restrições objetivas na API e cubra o risco com testes. Aplique o
[critério de documentação](architecture/documentation.md) antes de editar guias.

Execute as [verificações aplicáveis](validation.md#na-máquina-de-desenvolvimento).
Para código, confira tipos, lint e build. Ao mudar o catálogo, compile o Storybook.
