# Organização do código da interface

Parta do consumidor e siga o evento até quem altera o estado. Procure
um exemplo da mesma tarefa antes de criar pasta, componente ou serviço.

## Onde colocar cada mudança

Os caminhos do renderer partem de [apps/ui/src](../../../../apps/ui/src/).

| Responsabilidade | Destino e critério |
|---|---|
| Montagem, rotas internas e composição da janela | [main.tsx](../../../../apps/ui/src/main.tsx) inicializa. [App.tsx](../../../../apps/ui/src/App.tsx) reúne regiões. Mantenha o detalhe de cada fluxo na área. |
| Controle visual reutilizável | [ui/](../../../../apps/ui/src/ui/) e [entrada pública](../../../../apps/ui/src/ui/index.ts). A API expressa interação e apresentação. |
| Componente, validação ou operação específica | Junto da funcionalidade. Por exemplo, [Changes](../../../../apps/ui/src/explorer/Changes.tsx) e [ChangesIssue](../../../../apps/ui/src/explorer/ChangesIssue.tsx) pertencem ao explorador. |
| Hook, estado transitório ou transformação | [Estado e hooks](state-and-hooks.md). Comece no menor escopo que preserve a tarefa. |
| Estilo | [Mapa de CSS](styles.md). Separe o layout da região da caixa interna do controle. |
| Desenho e texto | [Icon.tsx](../../../../apps/ui/src/Icon.tsx) para símbolos. [Catálogos](../foundations/content.md) para mensagens. |
| Tipo ou constante | Perto do primeiro uso. Extraia para o módulo do domínio quando compartilhado. Reserve [contracts](../../../../packages/contracts/src/) para acordos entre camadas. |
| Preferência | [catalog.ts](../../../../packages/contracts/src/catalog.ts) para definição, [settings/](../../../../apps/ui/src/settings/) para edição. |
| Integração nativa | [desktop/src](../../../../apps/desktop/src/). Exponha só a operação necessária pela [ponte](../../../../apps/desktop/src/preload.ts). |
| Persistência e regras do serviço | [service/src](../../../../apps/service/src/). O renderer apresenta a resposta e preserva a tarefa. |
| História ou teste | [Exemplo perto do consumidor](storybook.md), [integração do Electron](../../../../apps/desktop/test/) ou [teste do serviço](../../../../apps/service/test/) conforme a fronteira exercitada. |

## Fronteiras entre módulos

- Use nomes de componentes em PascalCase, hooks com o prefixo `use` e
  módulos de lógica com nomes que identifiquem a tarefa. Extraia funções
  puras quando o cálculo puder ser verificado independentemente do React.
- Importe controles por `../ui` ou pelo caminho relativo equivalente.
  O [Biome](../../../../biome.json) restringe imports internos nas
  funcionalidades, com exceções para `format` e `useAction`. Dentro da
  biblioteca, importe o módulo diretamente. Histórias podem exercitar a
  entrada pública para demonstrar o uso pelos consumidores.
- Entre áreas, passe dados e ações ao componente compartilhado. Se a
  mesma regra atender dois fluxos, procure o domínio que a define.
  Evite criar ciclos ou promover uma dependência de negócio para `ui/`.
- Reserve a raiz para montagem e integrações transversais. Um componente
  visual usado em vários fluxos ainda pode pertencer a um domínio, como
  o [catálogo de modelos](../../../../apps/ui/src/chat/ModelCatalogPanel.tsx)
  usado também nas preferências.
- Crie uma subpasta quando um conjunto coeso puder ser localizado e
  mantido como unidade, como os [painéis do chat](../../../../apps/ui/src/chat/panels/).
  Confira o [mapa de funcionalidades](../../design-system.md#funcionalidades-e-cenários)
  para localizar as áreas que atravessam várias pastas.

Ao revisar, procure dependências novas, duplicação de estado e estilos
que atravessam essas fronteiras. Avalie [exceções](components.md) pela
interação que precisam preservar.
