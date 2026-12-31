# Componentes e limites da biblioteca

## Como escolher

1. Procure a intenção no [índice de contratos](../../design-system.md#contratos-e-exemplos)
   e confira uma história e um uso real. Para uma exclusão simples, procure
   ConfirmDialog. Para uma preferência persistida, procure PreferenceRow.
2. Use o padrão da família. Quando o papel mudar, procure uma variante.
   Combine componentes existentes se apenas a distribuição mudar.
3. Se faltar um comportamento da família, estenda a API de forma compatível.
   Modele combinações inválidas no tipo. Evite criar propriedades com o
   nome de uma tela ou que apenas exponham seletores internos.
4. Mantenha um controle junto da funcionalidade quando ele depender de uma
   operação, estrutura ou semântica específica. Promova a parte estável
   quando surgir uma responsabilidade compartilhada bem definida.

Por exemplo, a [barra do explorador](../../../../apps/ui/src/explorer/ExplorerSearch.tsx)
escolhe quando mostrar a busca. Toolbar define o grupo e a densidade.
O explorador controla a consulta e o destino do foco ao fechar.

## Limites dos controles locais

Aplique o componente público a ações independentes. Reavalie as exceções
ao alterar o comportamento que as justifica.

| Região | Motivo do controle local |
|---|---|
| Navegação e projetos | Fundo clicável da gaveta, linhas reordenáveis, contadores, seleção de página e árvore de sessões |
| Chat | Envio, interrupção, medidor de contexto, menções, fila editável, navegação de subagentes e caminhos de ferramentas com ação independente |
| Modelos e Codex | Linha de modelo com favorito separado e listas com navegação e detalhe sincronizado |
| Explorador e Git | Abas com foco móvel, expansão de grupos, resultados com caminhos e linhas de arquivo com estado Git |
| Arquivos e atalhos | Ampliação da imagem, símbolos de formatação, opções de comandos no editor, teclas compostas, remoção de filtros e reordenação |
| Atualizações | Aviso com conteúdo de estado e destino diferente na página e no rodapé |

As abas arrastáveis, o fechamento com marca de edição, os itens de árvore
e de seleção, o envio e a interrupção do compositor mantêm controles próprios
por causa da semântica, eventos ou conteúdo interno. Reavalie ao mudar
essas interações. Preserve os eventos da janela e os atalhos dos editores.

O [compositor](../../../../apps/ui/src/chat/Composer.tsx) mantém um
`textarea` próprio para menções, colagem de anexos, composição de texto
por IME e histórico. Reavalie a exceção ao mudar essas interações.

Use controles nativos diretamente para cor, arquivo e a caixa de combinação
ancorada de [projetos](../../../../apps/ui/src/projects/Catalog.tsx). O seletor
de formato de Markdown mantém botões próprios para mostrar negrito, itálico e
outros estilos. Os editores e a grade virtual de dados têm métricas de linha
próprias. As ações ao redor deles seguem a escala compartilhada.

Ao abrir uma exceção, registre a região, o comportamento que a exige e o
evento que permite reavaliá-la. Se o componente público passar a cobrir
o caso, migre o uso e retire a exceção.

## Evolução da API

Ao alterar a [API](../../../../apps/ui/src/ui/index.ts), mantenha o vínculo entre exportação, contrato,
história e consumidor. Registre finalidade, alternativas, limites, combinações
válidas, propriedades, eventos, teclado, nome, foco e estados. Demonstre os
casos relevantes em pouco espaço, com textos extremos e nas densidades e
paletas afetadas. Confirme que o tipo protege combinações inválidas e que
os atributos repassados preservam a interação e o encapsulamento.

Antes de remover uma API, migre os consumidores e as [histórias](storybook.md).
Remova estilos, exports e regras substituídas. Revise em modo
[component](../../ui-review.md#escolha-do-alcance).
