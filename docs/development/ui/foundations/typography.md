# Tipografia e leitura

Use a [escala tipográfica](../../../../apps/ui/src/styles/tokens.css) e confira
a aplicação em [base.css](../../../../apps/ui/src/styles/base.css). A entrada
[styles.ts](../../../../apps/ui/src/styles.ts) carrega as fontes variáveis.

| Finalidade | Escolha |
|---|---|
| Interface e leitura contínua | `--sans`, Instrument Sans. O documento usa `--fs-md` e altura de linha de 1,5. |
| Código, teclas e conteúdo técnico | `--mono`, JetBrains Mono. Confira o alinhamento de símbolos e caminhos. |
| Títulos e níveis auxiliares | Compare com o mesmo nível na região equivalente. Use a escala de `--fs-2xs` a `--fs-3xl`. |

Preserve as métricas próprias do editor, do terminal e das grades
virtualizadas. Os controles ao redor seguem a [densidade](spacing-and-density.md)
da região. Respeite a [preferência de fonte](../features/settings.md#recuperação-da-fonte).

## Texto sob restrição de largura

Prefira quebra quando o texto orientar uma decisão. Reserve reticências
para linhas que precisam manter altura, como a descrição do
[catálogo](../features/agents.md#catálogo-de-modelos). Preserve o nome
completo por meio acessível. Teste palavras longas, caminhos sem espaços
e os dois idiomas. Confira rolagem local para código e tabelas largas.
