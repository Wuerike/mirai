# Seleção de valores

## Escolha simples

[Check e Select](../../../../apps/ui/src/ui/Input.tsx) · [Escolhas](../../../../apps/ui/src/ui/Input.stories.tsx)

Para uma decisão independente use Check, como na [limpeza
automática](../../../../apps/ui/src/lifecycle/ArchivePanel.tsx). Para um único
valor entre opções visíveis use type radio, mesmo name e labels diferentes. Use
Select para listas curtas, como idioma e tema em
[Aparência](../../../../apps/ui/src/settings/AppearanceSettings.tsx). O seletor de
tema mostra três famílias sem campo de busca. Em cada par, exiba o nome da família
seguido da variante clara ou escura, nessa ordem. Confira Tab, setas, Espaço e o
estado desabilitado. Em preferências e no guia inicial, preserve a caixa de 16 ×
16 px à esquerda do texto, inclusive quando o texto quebra.

## Modos de visualização

[SegmentedControl](../../../../apps/ui/src/ui/Button.tsx) · [Segmentos](../../../../apps/ui/src/ui/Button.stories.tsx)

Para alternar a visualização de
[consultas](../../../../apps/ui/src/files/QueryView.tsx) ou filtrar
[comentários](../../../../apps/ui/src/explorer/Checks.tsx), passe um nome de
grupo e opções de valor único. Indique o botão ativo com `aria-pressed`. Tab
pula opções desabilitadas. Enter e Espaço ativam a opção em foco. Veja também
[Comentários](../../../../apps/ui/src/explorer/GitActions.stories.tsx).

Use `SegmentedControl` para escolher um valor entre opções visíveis, como no uso
da assinatura e no painel MCP. Ofereça um nome visível por opção. Use `wrap`
para permitir mais de uma linha e `fit` nas barras de arquivos e diff. No
contêiner `diff` de até 440 px, a opção com ícone mantém o nome acessível e a
dica ao ocultar o texto. Confira a história **Segmentos** nas duas larguras.

## Lista com busca

[SearchChoice](../../../../apps/ui/src/ui/SearchChoice.tsx) · [Preferências](../../../../apps/ui/src/settings/Settings.stories.tsx)

O botão mostra o valor selecionado. O painel abre com foco na busca, seguida
pela lista, sem repetir o valor, contar opções ou exibir prévia. Se o filtro não
encontrar opções, uma mensagem substitui a lista. Use um `value` único em cada
[Choice](../../../../apps/ui/src/ui/SearchChoice.tsx). Compare opção ativa,
seleção e confirmação ao filtrar ou intercalar grupos. Use a busca para listas
de tamanho variável, como as
[branches de um projeto](../../../../apps/ui/src/projects/BranchPicker.tsx).
Filtre até zerar opções, navegue com setas, confirme com Enter e cancele com
Escape. Verifique a volta ao gatilho. A ordem da navegação e de
aria-activedescendant segue a ordem dos grupos exibidos. A rolagem por teclado
mantém a opção ativa com o ponteiro parado.

Para opções sem busca em um painel, veja [MenuOption](menus.md#composição-de-menus).
