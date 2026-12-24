# Executar QA localmente

Use Node 24.21.0 e Git. Execute `npm ci` na raiz. Mantenha instalações
separadas para Windows e WSL por causa dos módulos nativos.

| Objetivo | Comando |
| --- | --- |
| Tipos, lint e build | `npm run check` |
| Regras de edição | `npm run test:file-editor` |
| Arquivos e Git | `npm run test:right-sidebar` |
| Serviço, migrações e agentes simulados | `npm run test:activity-sessions`, `npm run test:schema`, `npm run test:agents` |
| Pré-release local sem empacotar nem publicar | `npm run release:validate` |
| Explorar o catálogo | `npm run storybook` |
| Abrir o Electron isolado em sessão gráfica | `npm run build && npm run review:ui` |

Siga a [skill ui-review](../../.agents/skills/ui-review/SKILL.md) para
avaliar a interface. Pressione Enter no terminal para encerrar a sessão
e remover o perfil temporário.
