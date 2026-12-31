# Espaçamento e densidade

## Tamanho e composição

| Região | `data-density` | Altura mínima | Desenho | Intervalo |
|---|---|---:|---:|---:|
| Ferramentas e árvore | `compact` | 24 | 14 | 4 |
| Ações de cabeçalho | `header` | 28 | 16 | conforme o grupo |
| Formulário comum | `standard` | 32 | 16 | 8 |
| Rodapé de diálogo | `comfortable` | 36 | 18 | 12 |

A unidade é px. Use size xs, sm, md ou lg somente para demonstrar a escala
ou quando o papel da ação difere do grupo. Um texto longo pode aumentar a
altura. Ações de ícone são quadradas.

## Medidas do grupo

Declare a densidade no grupo que reúne os controles. A biblioteca aplica
as medidas de cada densidade sem depender das classes das telas. No cabeçalho
de abas, o menu usa 28 px e a ação de fechar usa 24 px com a marca de edição.
O intervalo entre ações vem de `--control-gap`. Para o espaço interno entre
ícone e texto use `--button-content-gap`. Nos menus, `--menu-inset` define o
recuo do painel, `--menu-item-padding` o preenchimento de cada opção e
`--menu-item-gap` a separação entre seus elementos. Esses papéis são iguais
nas seis paletas.

Ao editar a fila, Cancelar e Salvar herdam os 28 px do grupo. As ações de código
e diagramas usam a escala compacta. Veja
[como aplicar os tokens](../architecture/styles.md#tokens-e-layout).
