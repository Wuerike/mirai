# Cores e temas

## Papéis de cor

[Tokens](../../../../apps/ui/src/styles/tokens.css) · [Fundamentos](../../../../apps/ui/src/ui/Foundations.stories.tsx)

Use `--canvas` para conteúdo, `--side` para navegação, `--raised` para
controles e `--selected` para seleção. Em controles pressionados, mantenha
o texto legível sobre `--selected`, com o estado indicado também pelo fundo
e pelo papel acessível. Combine avisos com texto. Compare as seis paletas
em Aparência.

## Superfícies e seleção

- Aplique paletas por [Aparência](../../../../apps/ui/src/settings/appearance.ts) e pelos papéis
  de cor compartilhados. Preserve cores individuais, seleção e persistência.
  Ao mudar opções salvas, confira perfil novo e anterior após reabrir.
- Em [Trabalho](../../../../apps/ui/src/tabs/WorkspaceTabs.stories.tsx), a faixa de abas, os
  cabeçalhos da navegação e do explorador e a barra da janela estreita
  compartilham `--panel-header`. A aba ativa acompanha `--canvas`. A lista
  de sessões usa `--side` e o explorador usa `--explorer-bg`, inclusive no
  cabeçalho fixo de cada repositório. O compositor usa `--composer-bg`.
- Use `--accent` em ações e foco, `--on-accent` sobre o botão preenchido e
  `--accent-ink` para texto em destaque, como menções. A mensagem enviada
  usa `--chat-user-bg`.
- Use `--navigation` para identificar a seção, a aba ou a opção atual.
  A cor escolhida em **Navegação e seleção** (`mirai.colors.navigation`)
  define também a borda suave (`--navigation-line`), o fundo do item
  selecionado (`--selected`) e a seleção de texto (`--selection`) na
  conversa, no editor e no terminal. Em uma lista, o foco pode estar em
  outra opção e continua usando **Ações e foco** (`mirai.colors.accent`).
- Em [Fundamentos](../../../../apps/ui/src/ui/Foundations.stories.tsx), compare as cores
  de Git, `--faint`, `--accent-ink` e `--navigation` sobre `--side`,
  `--explorer-bg`, `--hover` e `--selected`.
  Nas seis paletas de fábrica, mantenha contraste mínimo de 4,5:1 nessas
  combinações. Cada estado do Git tem sua cor e uma letra que o identifica.

Confira os
[estados da lista de atividades](../../../../apps/ui/src/workspaces/Activities.stories.tsx)
e a [revisão visual](../../review/visual.md).
