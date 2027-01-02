# Componentes e limites da biblioteca

## Como escolher

1. Procure a intenção no [índice de contratos](../design-system.md#contratos-e-exemplos)
   e confira uma história e um uso real. Para uma exclusão simples, procure
   ConfirmDialog. Para uma preferência persistida, procure PreferenceRow.
2. Use o padrão da família. Quando o papel mudar, procure uma variante.
   Combine componentes existentes se apenas a distribuição mudar.
3. Se faltar um comportamento da família, estenda a API de forma compatível.
   Impeça combinações inválidas no tipo. Evite criar propriedades com o
   nome de uma tela ou que apenas exponham seletores internos.
4. Mantenha um controle junto da funcionalidade quando ele depender de uma
   operação, estrutura ou semântica específica. Promova a parte estável
   quando surgir uma responsabilidade compartilhada bem definida.

Por exemplo, a [barra do explorador](../../../../apps/ui/src/explorer/ExplorerSearch.tsx)
escolhe quando mostrar a busca. Toolbar define o grupo e a densidade.
O explorador controla a consulta e o destino do foco ao fechar.

## Limites dos controles locais

Use a API pública para ações independentes. Mantenha um controle local quando
a semântica ou os eventos da tarefa exigirem algo que a biblioteca não oferece.
Por exemplo, o [compositor](../../../../apps/ui/src/chat/Composer.tsx) combina
menções, colagem de anexos, composição por IME e histórico no mesmo `textarea`.
Abas arrastáveis e árvores precisam preservar sua navegação por teclado.

Limite a exceção ao controle especializado. Ações ao redor de editores e
grades virtuais seguem a escala compartilhada. Se o motivo não for evidente,
comente junto ao uso. Reavalie quando a interação ou a API mudar.

## Evolução da API

Ao alterar a [API pública](../../../../apps/ui/src/ui/index.ts), proteja as
combinações válidas no tipo e teste o repasse de atributos. Demonstre as
variantes nas [histórias](storybook.md) com pouco espaço e textos longos.
Antes de remover uma API, migre consumidores e histórias. Retire os estilos
e exports substituídos. Revise em modo [component](../../review.md#escolha-do-alcance).

## Contratos visuais

| Proibido nos controles da biblioteca | Caminho válido |
|---|---|
| Expor classe, estilo ou seletor interno para personalizar uma ação ou campo por tela | Use uma variante semântica ou a densidade do contêiner. [ControlAttributes](../../../../apps/ui/src/ui/controlAttributes.ts) protege ações, campos e itens de menu que repassam atributos nativos, inclusive por spread. |
| Acrescentar uma propriedade como `isSettingsButton` | Nomeie o papel compartilhado. Se só o domínio conhece o significado, componha o controle na funcionalidade. |
| Copiar um controle para mudar a aparência | Procure uma variante ou composição. [Controles locais](#limites-dos-controles-locais) exigem uma interação própria. |
| Combinar modificadores incompatíveis | Modele uma união, como os modos de [Disclosure](../../../../apps/ui/src/ui/Button.tsx). |
| Redefinir a caixa, o ícone ou o hover de um controle em uma folha de tela | Ajuste a distribuição no contêiner. Centralize o estado visual da família na [base](../../../../apps/ui/src/styles/base.css). |

Preserve marcadores de tarefa usados para foco, navegação e testes. A tela
pode posicionar a ação com esses marcadores. A aparência pertence à
[biblioteca](../../../../apps/ui/src/styles/base.css). O [teste de estilos](../../../../scripts/control-styles.test.mjs)
cruza atributos explícitos do JSX com seletores das folhas de tela. Na revisão,
confira também seletores genéricos, wrappers e atributos passados por spread.

As classes aceitas por superfícies de composição como Page e Dialog permitem
organizar a região. MenuButton ainda aceita classes para gatilhos e painéis
especializados. Ao mudar esses usos, reavalie se uma variante compartilhada
atende à composição. Preserve os controles internos. Para espaçamento, prefira
[um papel semântico](styles.md#tokens-e-layout) ao nome da tela. Confira o
[teste dos controles](../../../../apps/ui/test/controls.tsx) e um uso real.
