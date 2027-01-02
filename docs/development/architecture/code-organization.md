# Organização do código

Siga uma tarefa do consumidor ao dono do estado. Procure a implementação
equivalente e seu teste antes de criar um módulo. Mantenha juntas as partes
que mudam pelo mesmo motivo. Extraia uma função pura quando a decisão puder
ser testada separadamente do ambiente.

| Responsabilidade | Entrada e exemplos |
|---|---|
| Composição, edição e interação | [Renderer](../../../apps/ui/src/) e [mapa da interface](../ui/architecture/code-organization.md) |
| Janela, sistema operacional e perfil do desktop | [Processo principal](../../../apps/desktop/src/main.ts), [ponte](../../../apps/desktop/src/preload.ts) e [preferências](../../../apps/desktop/src/preferences.ts) |
| Operações no ambiente, sessões, Git e dados do serviço | [Servidor](../../../apps/service/src/server.ts), [sessões](../../../apps/service/src/sessions/), [comandos de agentes](../agent-commands.md), [Git](../../../apps/service/src/git/) e [armazenamento](../../../apps/service/src/storage/) |
| Mensagens e acordos entre camadas | [Protocolo](../../../packages/contracts/src/protocol.ts), [catálogo](../../../packages/contracts/src/catalog.ts) e [mensagens](../../../packages/contracts/src/i18n/) |
| Ferramentas e validação | [Scripts](../../../scripts/), [comandos](../../../package.json) e [validação](../validation.md) |

## Dependências e contratos

- Mantenha tipos e auxiliares locais até identificar consumidores com a mesma
  responsabilidade. Compartilhe uma regra no domínio que a define. A biblioteca
  visual recebe estado e ações, sem conhecer operações do serviço.
- Exponha na ponte somente a operação necessária. Ao mudar uma mensagem, siga
  produtores, validação na entrada, consumidores, simulações e possíveis dados
  já gravados. Um tipo estático sozinho não valida uma resposta externa.
- Separe a decisão de executar da apresentação do resultado. Em Git, o
  [serviço](../../../apps/service/src/git/actions.ts) verifica o efeito, o
  [controlador](../../../apps/ui/src/explorer/changesRecovery.ts) preserva a
  edição e a [lateral](../../../apps/ui/src/explorer/Changes.tsx) mantém o foco.

Para operações assíncronas, confira a [confirmação de efeitos](behavior.md).
