# Ícones e marca

Procure o desenho no [catálogo de ícones](../../../../apps/ui/src/Icon.tsx). Use
[IconButton](../components/actions.md) para uma ação sem texto. Confira os
[critérios para omitir decoração](../patterns/anti-patterns.md#ícones-e-indicadores).

## Marca do Mirai

[História da marca](../../../../apps/ui/src/ui/MiraiMark.stories.tsx) · [Revisão por plataforma](../../review/visual.md#marca-e-integração-com-o-sistema)

Na história **Ações → Marca**, confira a andorinha monocromática nos seis temas.
Corpo e pena usam `--accent` e, em cores forçadas, `CanvasText`. Preserve os tamanhos
de 22 px na barra, 30 px no guia, 40 px nas atualizações e 48 px na página inicial.

Nos [ícones do sistema](../../../../apps/desktop/packaging/icons/), a caixa da
andorinha ocupa 86% do lado de um quadrado com raio de 24%. O fundo usa a
cor de destaque original do tema. Os dois tons de Midori trocam de posição
entre os modos claro e escuro. A segunda linha de **Ações → Marca** mostra
o PNG do tema em 16, 24, 32 e 64 px. A janela e o Dock selecionam o arquivo
do tema ao abrir e a cada troca de tema. Personalizar a cor de destaque
afeta apenas a andorinha dentro do Mirai. No Windows, os atalhos padrão
do Iniciar e da barra de tarefas acompanham o tema do perfil padrão da
instalação, inclusive após uma atualização. Preserve os atalhos com
argumentos ou ícones personalizados. No cabeçalho das notificações do
Windows, use o nome **Mirai** e o PNG oficial do tema em uso. O
desenvolvimento e a instalação têm identificadores de aplicativo
distintos, cada um com seu próprio ícone. Para incluir um tema, siga o
[guia de empacotamento](../../../../apps/desktop/packaging/README.md).
