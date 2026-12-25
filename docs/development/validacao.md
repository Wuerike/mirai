# Validação do Mirai

## Na máquina de desenvolvimento

Use Git e Node.js 24.21.0, a versão usada no [build](../../.github/workflows/ci.yml).
Execute `npm ci` na raiz de um checkout novo. Use instalações separadas
no Windows e no WSL porque os módulos nativos dependem da plataforma.

Escolha o [comando](../../package.json) conforme a mudança.

| O que conferir | Comando |
| --- | --- |
| Tipos, lint e compilação do aplicativo | `npm run check` |
| Esquema do banco e histórico de [migrações](migracoes.md) | `npm run test:schema` |
| Atividades e sessões | `npm run test:activity-sessions` |
| Edição de arquivos | `npm run test:file-editor` |
| Arquivos e Git na barra lateral | `npm run test:right-sidebar` |
| Integração com agentes simulados | `npm run test:agents` |
| Todas as verificações acima e testes de atualização | `npm run release:validate` |

A validação local de release não empacota instaladores nem publica arquivos.

## Revisão manual da interface

1. Abra o catálogo com `npm run storybook` e compare as histórias afetadas
   com os [contratos da interface](design-system.md).
2. Execute `npm run build` se ainda não compilou a alteração. Em uma sessão
   gráfica, use `npm run review:ui` para abrir o Electron em português com
   perfil temporário e agentes simulados. Para inglês, use
   `npm run review:ui -- en-US`. Pressione Enter no terminal para encerrar
   e remover o perfil.
3. Siga o [roteiro de revisão](revisao-ui.md) no alcance
   da mudança. Antes da release, use o modo `full`. Registre na tarefa os
   fluxos exercitados, o ambiente e as lacunas.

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
