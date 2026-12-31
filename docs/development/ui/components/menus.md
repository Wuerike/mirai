# Menus e painéis ancorados

## Ação ou valor

[MenuButton](../../../../apps/ui/src/ui/Menu.tsx) e [ContextMenu](../../../../apps/ui/src/ui/ContextMenu.tsx) com [MenuItem](../../../../apps/ui/src/ui/Menu.tsx) · [Menus](../../../../apps/ui/src/ui/Menu.stories.tsx)

Escolha `role="menu"` para ações, `listbox` para valores e `dialog` para
conteúdo interativo. MenuButton ancora no [gatilho de nova aba](../../../../apps/ui/src/tabs/NewTabMenu.tsx).
ContextMenu abre em coordenadas, como
na [árvore de arquivos](../../../../apps/ui/src/explorer/FileTree.tsx). Teste nas
bordas, setas, Home, End, Escape, clique externo e itens bloqueados. Tab fecha
também um menu sem itens habilitados e o menu deve caber quando há restrições
simultâneas nos dois eixos. Um destino explicitamente focado pela ação tem
prioridade.

## Composição de menus

Use [MenuOption](../../../../apps/ui/src/ui/Menu.tsx) dentro de MenuButton com a
função padrão de lista. Passe selected para o valor atual. Use MenuItem para
executar uma ação em um menu. Em
[Menus](../../../../apps/ui/src/ui/Menu.stories.tsx), escolha o limite com as
setas e Enter, reabra e confira o foco no valor escolhido. Compare com o
[filtro de configurações](../../../../apps/ui/src/settings/Settings.tsx), a
origem de skills e o modo de acesso do chat. Uma lista com busca usa
SearchChoice. Para sugestões do compositor, o textarea mantém o foco e aponta
para a lista e a opção ativa por aria-controls e aria-activedescendant enquanto
a lista estiver aberta.

A [superfície](../../../../apps/ui/src/styles/base.css) usa `--raised`, `--line` e `--shadow-pop`. Reserve
8 px até a borda da janela. Os itens comuns têm altura mínima de 32 px.
Os grupos de contexto do explorador usam 28 px. Mantenha o ícone antes
do rótulo, a descrição em small dentro do mesmo span e o atalho em kbd
no fim. Use hr.menu-separator entre grupos de ações. Use o indicador
automático de seleção ou um ícone de confirmação após o span. Tab e
Escape fecham o menu de ações. Na história Menus, desabilite todas as
ações e confira que o menu de contexto recebe foco e fecha com Tab.
Reduza a janela com o menu aberto. Se nenhuma orientação couber junto
ao gatilho, o menu simples fica centralizado na área visível. As setas, Home e End pulam itens
desabilitados. Um painel com campos usa a função de diálogo e mantém
Tab disponível dentro do formulário.

## Painel não modal

[AnchoredPanel](../../../../apps/ui/src/ui/AnchoredPanel.tsx) · [Navegação e painel](../../../../apps/ui/src/ui/Button.stories.tsx)

Monte enquanto estiver aberto. Marque o foco inicial com data-panel-focus. O
painel é não modal. Em
[assinaturas](../../../../apps/ui/src/SubscriptionFooter.tsx) e
[atualizações](../../../../apps/ui/src/updates/UpdateNotice.tsx), passe trigger e
restaure o foco ao fechar por Escape ou botão. Clique externo preserva o destino.
Nos comandos dos agentes, o compositor gerencia o retorno e Escape vale no
documento. Teste pesquisa, troca de ações e menus sobrepostos.
