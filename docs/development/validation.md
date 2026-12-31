# Validação do Mirai

## Na máquina de desenvolvimento

Use Git e Node.js 24.21.0, a versão usada no [build](../../.github/workflows/ci.yml).
Execute `npm ci` na raiz de um checkout novo. Use instalações separadas
no Windows e no WSL porque os módulos nativos dependem da plataforma.

Escolha o [comando](../../package.json) conforme a mudança.

| O que conferir | Comando |
| --- | --- |
| Documentação, tipos, lint e compilação do aplicativo | `npm run check` |
| Links, âncoras e arquivos de teste dos guias | `npm run check:docs` |
| Compilação e descoberta das histórias | `npm run build:storybook` |
| Esquema do banco e histórico de [migrações](database-migrations.md) | `npm run test:schema` |
| Atividades e sessões | `npm run test:activity-sessions` |
| Edição de arquivos | `npm run test:file-editor` |
| Arquivos e Git na barra lateral | `npm run test:right-sidebar` |
| Integração com agentes simulados | `npm run test:agents` |
| Verificações do aplicativo e testes de atualização, sem compilar o Storybook | `npm run release:validate` |

A validação local de release não empacota instaladores nem publica arquivos.

## Custo das regras de lint

Antes de incluir uma regra de lint, confira usos válidos, inválidos e
especializados. Compare a primeira execução e as repetições com e sem
a regra na mesma máquina. A meta local é até cinco segundos adicionais
no conjunto das verificações rápidas.

## Revisão manual da interface

Escolha os ambientes conforme o [roteiro de revisão](ui/review/environments.md).
Antes da release, siga o [modo `full`](ui-review.md#escolha-do-alcance).

1. Para abrir o catálogo na porta 6006, execute `npm run storybook`.
   Escolha a paleta e o idioma na barra superior.
2. Execute `npm run build` se ainda não compilou a alteração.
   Em uma sessão gráfica, use `npm run review:ui` para abrir o Electron
   em português com
   perfil temporário e agentes simulados. Para inglês, use
   `npm run review:ui -- en-US`. Pressione Enter no terminal para encerrar
   e remover o perfil.

## Distribuição pelo GitHub Actions

O envio de uma tag `v*` inicia a [distribuição](../../.github/workflows/release.yml).
Também é possível iniciá-la manualmente. Marque `verify_only` para gerar
e verificar os instaladores sem publicar. Pushes comuns em branches e
pull requests não iniciam essas verificações.

A distribuição chama o build e os testes do serviço, gera os instaladores
para Linux x64, Windows x64 e macOS Intel e ARM, e verifica a atualização.
Consulte o [guia de empacotamento](../../apps/desktop/packaging/README.md)
para reproduzir os ensaios. A revisão manual da interface fica fora do
workflow.

Para publicar, confira a versão em [package.json](../../package.json) e
prepare as [notas da versão](../releases/) em `docs/releases/vX.Y.Z.md`.
Depois das verificações, o workflow assina a distribuição e publica
os instaladores, scripts de instalação, manifesto, assinatura e somas
SHA-256 no GitHub Releases.
