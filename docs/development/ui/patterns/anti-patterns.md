# Padrões a evitar na interface do Mirai

Antes de acrescentar um texto ou elemento visual, pergunte o que a pessoa
perderia sem ele. Se a resposta mudar com a largura da tela, o uso do
teclado ou o alto contraste, confira esses estados antes de remover o elemento.

## Textos e ações

| Evite | Prefira |
|---|---|
| Repetir um título ou descrever o que já está visível | Explique a consequência que a pessoa precisa conhecer antes de agir. |
| Enumerar na mensagem de erro os botões logo abaixo | Diga o que falhou e o que continua disponível. |
| Sugerir nova tentativa quando a ação pode ocorrer duas vezes | Explique o que falta confirmar e ofereça [verificação](recovery.md). |
| Repetir o rótulo dentro do campo | Vincule o rótulo visível ao campo. Use um exemplo para esclarecer o formato. |
| Depender da posição de outro elemento | Nomeie o conteúdo ou o controle. |

## Ícones e indicadores

| Evite | Prefira |
|---|---|
| Acrescentar faixas laterais a erros e avisos | Preserve texto e ícone, inclusive em largura estreita e alto contraste. |
| Decorar títulos ou botões com ícones redundantes | Mantenha o ícone quando for o controle, indicar destino externo ou comunicar um resultado. |
| Sugerir atividade sem dados que a confirmem | Vincule indicadores ao estado real. Inclua a contagem no nome acessível. |
| Numerar itens por decoração | Reserve números para sequências e atalhos. |
