# Desenvolvimento da interface do Mirai

O renderer React atende às janelas do Electron. Localize primeiro a
[responsabilidade do código](ui/architecture/code-organization.md) e um
uso real equivalente. Use o [Design System](design-system.md) como índice
para abrir os contratos envolvidos na tarefa.

## Escolha o caminho

| Mudança | Leitura e decisão |
|---|---|
| Controle ou composição | [Componentes](ui/architecture/components.md) e [família](design-system.md#contratos-e-exemplos). Reutilize o padrão antes de ampliar a API. |
| Layout, cor ou tamanho | [Estilos](ui/architecture/styles.md) e [fundamentos](design-system.md#fundamentos). Identifique quem determina a medida. |
| Estado ou integração | [Estado e hooks](ui/architecture/state-and-hooks.md) e [contrato da área](design-system.md#funcionalidades-e-cenários). Delimite a vida da operação. |
| Mensagem ou indicador | [Conteúdo](ui/foundations/content.md) e [padrões a evitar](ui/patterns/anti-patterns.md). Identifique o que a pessoa precisa decidir. |
| Preferência salva | [Formulários](ui/patterns/forms.md) e [migrações do perfil](database-migrations.md). Confira perfil novo, dados anteriores, valores inválidos, gravação e reabertura. |
| Exemplo executável | [Storybook](ui/architecture/storybook.md). Escolha a família ou a funcionalidade responsável. |

## Implemente

1. Compare a história com o consumidor. Confira os [padrões aplicáveis](design-system.md#padrões-de-composição)
   e preserve seleção, arraste, atalhos, nomes e retorno de foco.
2. Importe da [API pública](../../apps/ui/src/ui/index.ts) nas funcionalidades.
   Documente [exceções locais](ui/architecture/components.md#limites-dos-controles-locais)
   com motivo, escopo e condição de revisão.
3. Ao mudar comportamento, atualize o contrato, o exemplo e a verificação
   correspondentes. Siga o [guia de manutenção](ui/architecture/documentation.md).

## Verifique

Execute os [comandos aplicáveis](validation.md#na-máquina-de-desenvolvimento).
Confira tipos, lint e compilação. Se alterar o catálogo, compile o Storybook.
Conclua com a [revisão](ui-review.md#escolha-do-alcance) de menor alcance
que cubra o risco. Informe o que verificou e as lacunas.
