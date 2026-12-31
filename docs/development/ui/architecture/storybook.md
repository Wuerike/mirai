# Histórias do Storybook

A [configuração](../../../../.storybook/main.ts) descobre `*.stories.tsx`
em toda a árvore do renderer. O [preview](../../../../.storybook/preview.tsx)
aplica idioma, tema e a mesma [entrada de estilos](../../../../apps/ui/src/styles.ts)
do aplicativo. Use dados locais fictícios e restaure efeitos globais ao sair.

## Onde criar

| Escopo | Local e exemplo |
|---|---|
| Escala ou tema | [Foundations.stories.tsx](../../../../apps/ui/src/ui/Foundations.stories.tsx) demonstra os papéis de cor. |
| Família de controles | Junto da família. [Button](../../../../apps/ui/src/ui/Button.stories.tsx) mostra variantes e densidades. |
| Composição transversal | Junto do módulo compartilhado ou em `ui/` quando combina várias regiões, como [Recovery](../../../../apps/ui/src/ui/Recovery.stories.tsx). |
| Tarefa de uma área | Na pasta da funcionalidade, como [Changes](../../../../apps/ui/src/explorer/Changes.stories.tsx) e [Composer](../../../../apps/ui/src/chat/Composer.stories.tsx). |

O caminho físico agrupa o código por responsabilidade. O `title` agrupa
as histórias no catálogo. Preserve os grupos **Fundamentos**, **Ações**
e **Composições** e os subgrupos existentes quando aplicáveis.
Ao dividir arquivos, mantenha o título e os nomes exportados para
preservar os links. Dentro de um mesmo grupo, use exports distintos.

## O que demonstrar

- Renderize o controle real e permita executar a interação. Inclua o
  estado inicial, o limite que motivou a mudança e uma saída da tarefa.
- Varie o contêiner, textos e dados de acordo com o risco. Permita alternar
  PT e EN e os temas pela barra do Storybook. Isole os dados de cada história.
- Uma história de aviso isolado pode simular a resposta. Para testar
  preservação de foco, posição e agrupamento, monte a composição completa.
- Mantenha o vínculo entre [contrato](../../design-system.md), consumidor e
  [cenário](../review/environments.md). Descreva diferenças intencionais
  entre a demonstração e o Electron.

## Como verificar

Execute `npm run build:storybook` e abra as histórias afetadas conforme
a [validação manual](../../validation.md#revisão-manual-da-interface).
Ao reorganizar o catálogo, compare `id`, `title`, `name` e `exportName`
em `dist/storybook/index.json` antes e depois. Confira também o conteúdo
renderizado. O índice sozinho só comprova a descoberta das histórias.
