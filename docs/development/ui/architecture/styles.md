# Organização dos estilos

## Onde editar

O [renderer](../../../../apps/ui/src/main.tsx) e o [Storybook](../../../../.storybook/preview.tsx)
carregam a mesma [entrada de estilos](../../../../apps/ui/src/styles.ts).
Respeite a ordem de aplicação. Procure o seletor da região antes de criar outro.

| Responsabilidade | Arquivo |
|---|---|
| Escalas, cores e papéis semânticos | [tokens.css](../../../../apps/ui/src/styles/tokens.css) |
| Base global, densidade e geometria dos controles públicos | [base.css](../../../../apps/ui/src/styles/base.css) |
| Janela, navegação, abas e painéis | [shell.css](../../../../apps/ui/src/styles/shell.css) |
| Páginas, formulários e preferências | [pages.css](../../../../apps/ui/src/styles/pages.css) |
| Conversas, mensagens, catálogo e compositor | [chat.css](../../../../apps/ui/src/styles/chat.css) |
| Árvore e alterações da lateral | [explorer.css](../../../../apps/ui/src/styles/explorer.css) |
| Superfícies de edição e prévias | [editor.css](../../../../apps/ui/src/styles/editor.css) |

Use classes em minúsculas separadas por hífen e nomeie a região ou
responsabilidade. Para um conjunto isolado que acompanha um único módulo,
importe uma folha junto dele, como [updates.css](../../../../apps/ui/src/updates/updates.css)
em [UpdateDetails](../../../../apps/ui/src/updates/UpdateDetails.tsx).
O CSS continua global. Delimite os seletores pelo componente. Se a folha
servir a várias telas, registre a importação compartilhada em styles.ts.

## Tokens e layout

A escala em [tokens.css](../../../../apps/ui/src/styles/tokens.css) dá as medidas. Os papéis
semânticos dão a finalidade. As regras de [base.css](../../../../apps/ui/src/styles/base.css)
aplicam a densidade e controlam a geometria interna dos componentes.

- Para novos estilos de tela, use papéis públicos adequados à região. Os
  usos diretos existentes de `--space-*` exigem revisão antes de servir
  como exemplo. Se faltar um papel, identifique a finalidade, quem a define,
  os consumidores e o valor em cada tema aplicável.
- Selecione `data-density` no grupo conforme a [tabela de tamanhos](../foundations/spacing-and-density.md#tamanho-e-composição).
  Não redefina `--control-height`, `--control-icon` ou estilos internos
  por classe da tela. Preserve a caixa do controle e ajuste o contêiner.
  Verifique a caixa e o peso óptico do desenho antes de deslocar um ícone.
- Compare a distância entre ações, o espaço interno de cada botão e o recuo
  do menu. Se precisarem variar separadamente, dê a cada finalidade seu
  próprio papel mesmo quando a medida inicial coincidir. Altere um valor
  temporariamente e confirme quais caixas realmente mudam.
- Para alinhamentos recorrentes, procure Toolbar, DialogFooter ou SettingsRow.
  Extraia uma nova composição quando consumidores reais compartilharem
  as mesmas regras de distribuição, quebra e foco. Trate as diferenças
  exclusivas da funcionalidade junto dela.

## Medidas e variações

Uma medida fixa faz sentido quando existe um limite concreto, como o
desenho da marca ou o espaço reservado a um controle nativo. Documente a
razão junto do contrato da região. Para dimensões dinâmicas, passe a
medida calculada por propriedade CSS e deixe o estilo interpretar o valor.

Ajuste o contêiner conforme os [contratos visuais](components.md#contratos-visuais).
Confira [layout responsivo](../patterns/responsive-layout.md) e faça a
[comparação visual](../../review/visual.md) nos consumidores afetados.
