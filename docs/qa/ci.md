# Validação da release

A [distribuição](../../.github/workflows/release.yml) inicia com uma tag
`v*` ou execução manual. Selecione `verify_only` para validar sem publicar.

O [build](../../.github/workflows/ci.yml) verifica tipos, lint, compilação,
schema, sessões, arquivos e agentes. Antes de publicar, a distribuição
exige o build, os instaladores e as verificações de atualização.

A [revisão de interface](../../.agents/skills/ui-review/SKILL.md) ocorre
manualmente antes da release. Registre a cobertura e as lacunas na tarefa.
A aprovação do workflow não atesta a interface.
