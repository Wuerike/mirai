# Navegação

## Trilho e painel

[RailAction](../../../../apps/ui/src/ui/Button.tsx) · [Navegação e painel](../../../../apps/ui/src/ui/Button.stories.tsx)

Na [barra principal](../../../../apps/ui/src/App.tsx), informe label, icon,
current e panel. Clicar no ícone ativo, pressionar Enter ou Espaço recolhe ou
reabre o painel sem trocar de página. Em janelas largas, escolher outra seção
reabre o painel. Em janelas estreitas, o trilho de 48 px permanece visível. Cada
ícone abre a seção em um painel flutuante sobre o conteúdo, sem deslocar as abas.
Escape fecha o painel e devolve o foco ao acionador. A ação ativa compartilha o
estado de expansão com a barra de título. Confira o indicador de atenção e os
destinos desabilitados. A barra reserva 44 px por destino e 22 px por ícone, com
Atividades no início e a marca na barra de título.

Para o comportamento da janela, veja [painéis e abas](../features/workspace.md).
A [lateral do explorador](../features/explorer.md) tem um conjunto fixo de abas.
