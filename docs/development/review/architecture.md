# Arquitetura e código

Parta da [organização do código](../architecture/code-organization.md).
Siga uma chamada real até o dono do estado e volte pela resposta.
Identifique novos acoplamentos, ciclos e duplicações. Compare módulos
equivalentes e procure quem ainda usa o caminho anterior. Uma exceção
precisa de motivo, escopo e condição para reavaliação.

No renderer, confira as [fronteiras](../ui/architecture/code-organization.md)
e os [contratos visuais](../ui/architecture/components.md#contratos-visuais).
Compare um consumidor comum e um especializado. Procure atalhos por CSS,
imports internos, wrappers e objetos repassados por spread.

## Código

- Compare o tipo com a entrada real. Exercite uma combinação válida e uma
  inválida. Confira se as restrições sobrevivem à serialização e ao repasse.
- Verifique a identidade do recurso, a ordem das respostas e o descarte de
  inscrições. Compare sucesso, erro e retomada. Observe o efeito na origem.
- Confira dados anteriores, compatibilidade dos consumidores e reversão
  quando aplicável. Para esquema ou conversão de dados do perfil, use
  [mirai-database-migrations](../../../.agents/skills/mirai-database-migrations/SKILL.md).
- Procure um teste que falharia antes da correção. Compare o que ele observa
  com o [risco da mudança](../validation.md).
