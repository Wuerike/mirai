# Mirai workspace screens

**Verifier**: independent sub-agent (author != verifier)
**Round**: 1

| Screen | Compared with | Verdict | Finding |
| --- | --- | --- | --- |
| `captures/01-nova-atividade.running.png` | `captures/01-nova-atividade.png` | diverges | Moldura e limite inferior da navegação. |
| `captures/02-projetos-e-grupos.running.png` | `captures/02-projetos-e-grupos.png` | diverges | Moldura, enquadramento do catálogo e limite inferior da navegação. |
| `captures/03-conversa-atividade-teste-2.running.png` | `captures/03-conversa-atividade-teste-2.png` | diverges | Lateral recolhida, enquadramento do chat e mensagens da fixture. |
| `captures/04-arquivo-csv-atividade-teste-2.running.png` | `captures/04-arquivo-csv-atividade-teste-2.png` | diverges | Moldura e limite inferior do editor e da navegação. |
| `captures/05-sessão-global.running.png` | `captures/05-sessão-global.png` | diverges | Lateral recolhida e enquadramento do chat vazio. |

## Findings

**Cabeçalhos.** As cinco trilhas atendem a HEAD-01. Cada uma identifica o ambiente pelo nome e termina no destino correto. Nas duas telas de formulário, o nome da página aparece uma vez, na trilha. Na conversa principal e no editor, o lápis continua associado a Teste-2. O editor mantém Salvar arquivo e as ações do explorador.

**Diferenças alcançáveis no produto.** Com 649 e 701 px de largura, a pessoa abre a lateral pelo botão Navegação para consultar atividades e conversas. Nas referências 03 e 05 a lateral permanece aberta à esquerda. Abri a navegação nas duas larguras e confirmei a presença de Projetos e grupos e Imprimir 1555. Nas telas 01, 02 e 04, o rodapé fixo deixa parcialmente visível uma linha da lista em sua posição de rolagem inicial. Rolei a lista nas três larguras e confirmei que a entrada Global 5 fica visível e recebe interação acima do rodapé. O percurso confirmou o acesso aos cinco destinos e a edição e o salvamento do CSV.

**Limites da comparação.** As medidas abaixo são de viewport CSS, em escala 1. Os PNGs de origem incluem o título e os menus do Electron no Windows, e alguns cortam conteúdo nas bordas. Só a imagem 04 mostra os controles nativos à direita. A 02 termina antes da seta do seletor de ambiente e apresenta o bloco do catálogo 306 px à direita de onde ele aparece no viewport de 1948 px. A largura desse bloco e sua divisão em duas colunas coincidem. A dimensão da janela original inteira não pode ser inferida só pelo recorte. O Chromium Linux fotografa a área interna completa. Isso muda o conteúdo visível junto às bordas, inclusive a barra de status e o compositor. As mensagens, nomes de atividades e conexões pertencem ao perfil de teste. Nenhuma dessas diferenças estabelece falha do cabeçalho.

**Execução.** HEAD `31b4d8a`. Executei o percurso WT27 com o aplicativo e os serviços em perfil descartável, usando os tamanhos originais de cada PNG. As cinco imagens abaixo foram gravadas por essa execução. O teste passou. Um percurso instrumental separado confirmou a abertura da lateral nas larguras estreitas.

### `captures/01-nova-atividade.running.png`

Viewport 1093 × 671.

| Element | Result | Picture draws |
| --- | --- | --- |
| Moldura superior com ícone e título Mirai | differs | Comparação de plataforma. O PNG novo começa na área web do aplicativo. |
| Menu nativo File | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Edit | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo View | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Window | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Lateral escura à esquerda, com divisor vertical | same | Mantém 234 px e a mesma posição. |
| Marca M verde e nome Mirai | same | Ícone e rótulo visíveis na lateral. |
| Nova atividade com ícone + | same | Selecionada em verde. |
| Projetos e grupos com ícone de camadas | same | Abaixo de Nova atividade. |
| Seção Atividades | same | Ícone e rótulo visíveis na lateral. |
| Pasta da atividade arquivada | same | A entrada Arquivadas agora agrupa as arquivadas, conforme AD-002. |
| Pasta da atividade ativa e ambiente | same | Teste-2 · Windows. O título da fixture segue o exemplo da spec. |
| Seção Conversas | same | Ícone e rótulo visíveis na lateral. |
| Primeira conversa Principal | same | Primeira Principal. |
| Segunda conversa Principal | same | Segunda Principal. |
| Conversa Imprimir 1555 | same | Ícone e rótulo visíveis na lateral. |
| Descrição “Imprima o número 1555 na sua resposta.” | same | Texto completo, com quebra de linha. |
| Escopo e tipo “Raiz da atividade · Revisão” | same | Abaixo da descrição. |
| Estado Concluída | same | Continuação do texto da revisão. |
| Ação + Abrir outra conversa | same | Ícone e rótulo visíveis na lateral. |
| Seção Globais | same | Ícone e rótulo visíveis na lateral. |
| Ação + Nova global | same | Ícone e rótulo visíveis na lateral. |
| Global 1 · Windows com globo | differs | A borda da área rolável corta a entrada antes do rodapé fixo. |
| Global 2 · Windows com globo | differs | A entrada fica abaixo da parte visível da lista. |
| Barra de rolagem visível à direita da lateral | differs | O Chromium não desenha o trilho persistente que aparece na referência. |
| Rodapé da lateral | differs | O limite inferior do viewport inclui Configurações, fora do campo da referência. |
| Limite inferior da janela | differs | A imagem nova inclui a faixa dos ambientes Windows e Segundo ambiente, ambos Conectado. A referência termina antes do rodapé; o segundo nome pertence à fixture. |
| Trilha no topo e ícone variável do ambiente | same | Uma trilha Windows / Nova atividade, sem o ícone do ambiente, conforme AD-002. |
| Separador horizontal sob o cabeçalho | same | Linha contínua sob a trilha. |
| Título de corpo Nova atividade | same | O título repetido aparece uma só vez, na trilha, conforme a proposta de cabeçalho único. |
| Formulário em uma coluna | same | Uma coluna no painel principal. A borda do primeiro campo começa em x=278, ante x=294. |
| Título da atividade | same | Rótulo sobre o campo longo e vazio. |
| Partir de atividade e seletor Escolher atividade | same | Removidos da criação direta conforme REUSE-01 e AD-002. |
| Provedor da principal | same | Seletor Codex com seta. |
| Modo de acesso da principal | same | O novo seletor exibe Editar na atividade, conforme AGENT-01. |
| Ambiente | same | Seletor Windows com seta. |
| Seleção de projetos | same | Moldura com legenda no topo. |
| Nenhum projeto disponível. | same | Texto dentro da moldura. |
| Criar atividade | same | Botão verde atenuado abaixo da seleção, alinhado à esquerda. |

### `captures/02-projetos-e-grupos.running.png`

Viewport 1948 × 772.

| Element | Result | Picture draws |
| --- | --- | --- |
| Moldura superior com ícone e título Mirai | differs | Comparação de plataforma. O PNG novo começa na área web do aplicativo. |
| Menu nativo File | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Edit | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo View | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Window | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Lateral escura à esquerda, com divisor vertical | same | Mantém 234 px e a mesma posição. |
| Marca M verde e nome Mirai | same | Ícone e rótulo visíveis na lateral. |
| Nova atividade com ícone + | same | Botão no alto da lateral. |
| Projetos e grupos com ícone de camadas | same | Selecionado em verde. |
| Seção Atividades | same | Ícone e rótulo visíveis na lateral. |
| Pasta da atividade arquivada | same | A entrada Arquivadas agora agrupa as arquivadas, conforme AD-002. |
| Pasta da atividade ativa e ambiente | same | Teste-2 · Windows. O título da fixture segue o exemplo da spec. |
| Seção Conversas | same | Ícone e rótulo visíveis na lateral. |
| Primeira conversa Principal | same | Primeira Principal. |
| Segunda conversa Principal | same | Segunda Principal. |
| Conversa Imprimir 1555 | same | Ícone e rótulo visíveis na lateral. |
| Descrição “Imprima o número 1555 na sua resposta.” | same | Texto completo, com quebra de linha. |
| Escopo e tipo “Raiz da atividade · Revisão” | same | Abaixo da descrição. |
| Estado Concluída | same | Continuação do texto da revisão. |
| Ação + Abrir outra conversa | same | Ícone e rótulo visíveis na lateral. |
| Seção Globais | same | Ícone e rótulo visíveis na lateral. |
| Ação + Nova global | same | Ícone e rótulo visíveis na lateral. |
| Global 1 · Windows com globo | same | Ícone e rótulo visíveis na lateral. |
| Global 2 · Windows com globo | same | Ícone e rótulo visíveis na lateral. |
| Global 3 · Windows com globo | same | Ícone e rótulo visíveis na lateral. |
| Global 4 · Windows com globo | differs | A borda da área rolável corta a entrada antes do rodapé fixo. |
| Global 5 · Windows com globo | differs | A entrada fica abaixo da parte visível da lista. |
| Barra de rolagem visível à direita da lateral | differs | O Chromium não desenha o trilho persistente que aparece na referência. |
| Rodapé da lateral | differs | O limite inferior do viewport inclui Configurações, fora do campo da referência. |
| Limite inferior da janela | differs | A imagem nova inclui a faixa dos ambientes Windows e Segundo ambiente, ambos Conectado. A referência termina antes do rodapé; o segundo nome pertence à fixture. |
| Trilha no topo e ícone variável do ambiente | same | Uma trilha Windows / Projetos e grupos, sem o ícone do ambiente, conforme AD-002. |
| Separador horizontal sob o cabeçalho | same | Linha contínua sob a trilha. |
| Ambiente acima do catálogo | same | Rótulo no topo da área principal, sobre o seletor Windows. |
| Campo de ambiente atravessa a imagem | differs | A borda direita com a seta aparece na imagem nova. Na referência o seletor continua até o corte da imagem. |
| Título de corpo Projetos e grupos | same | O nome agora aparece uma só vez na trilha, conforme a proposta de cabeçalho único. |
| Posição do catálogo em relação à lateral | differs | O bloco de 960 px começa em x=611, ante x=917 na referência. A imagem original termina com margem direita de 71 px, a nova com 377 px. O padrão é compatível com a referência ser um recorte horizontal. |
| Dois formulários na mesma linha | same | Projeto à esquerda e grupo à direita. |
| Divisória vertical entre projeto e grupo | same | Linha ao longo dos dois formulários. |
| Título Cadastrar projeto | same | Sobre a coluna da esquerda. |
| Nome do projeto e respectivo campo | same | O nome passa a vir da pasta, conforme REPO-01 e AD-002. |
| Caminho do clone | same | Rótulo e campo vazio. |
| Escolher pasta | same | Novo botão de pasta associado ao clone, conforme REPO-01. |
| Referência padrão | same | O seletor desativado mostra Selecionar branch, substituição do texto origin/main aprovada em REPO-01. |
| Salvar projeto | same | Desativado durante a seleção obrigatória de clone e branch. |
| Título Grupos | same | Sobre a coluna da direita. |
| Nome do grupo | same | Rótulo e campo vazio. |
| Seleção de projetos | same | Moldura legendada no grupo. |
| Nenhum projeto disponível. | same | Dentro da seleção de projetos do grupo. |
| Salvar grupo | same | Botão verde abaixo da seleção. |
| Divisória horizontal antes da lista de clones | same | Cruza a largura das duas colunas. |
| Clones cadastrados | same | Título sob a divisória. |
| Os projetos cadastrados neste ambiente aparecem aqui. | same | Explicação abaixo do título. |

### `captures/03-conversa-atividade-teste-2.running.png`

Viewport 649 × 544.

| Element | Result | Picture draws |
| --- | --- | --- |
| Moldura superior com ícone e título Mirai | differs | Comparação de plataforma. O PNG novo começa na área web do aplicativo. |
| Menu nativo File | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Edit | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo View | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Window | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Lateral escura à esquerda, com divisor vertical | differs | Lateral recolhida no estado fotografado. |
| Marca M verde e nome Mirai | differs | Lateral recolhida no estado fotografado. |
| Nova atividade com ícone + | differs | Lateral recolhida no estado fotografado. |
| Projetos e grupos com ícone de camadas | differs | Lateral recolhida no estado fotografado. |
| Seção Atividades | differs | Lateral recolhida no estado fotografado. |
| Pasta da atividade arquivada | differs | A lateral está recolhida. A separação das arquivadas foi aprovada. |
| Pasta da atividade ativa e ambiente | differs | Lateral recolhida no estado fotografado. |
| Seção Conversas | differs | Lateral recolhida no estado fotografado. |
| Primeira conversa Principal | differs | Lateral recolhida no estado fotografado. |
| Conversa Imprimir 1555 | differs | Lateral recolhida no estado fotografado. |
| Descrição “Imprima o número 1555 na sua resposta.” | differs | Lateral recolhida no estado fotografado. |
| Escopo e tipo “Raiz da atividade · Revisão” | differs | Lateral recolhida no estado fotografado. |
| Estado Concluída | differs | Lateral recolhida no estado fotografado. |
| Ação + Abrir outra conversa | differs | Lateral recolhida no estado fotografado. |
| Limite inferior da janela | differs | A imagem nova inclui a faixa dos ambientes Windows e Segundo ambiente, ambos Conectado. A referência termina antes do rodapé; o segundo nome pertence à fixture. |
| Trilha no topo e ícone variável do ambiente | same | Uma trilha Windows / Atividades / Teste-2 / Principal, sem o ícone do ambiente, conforme AD-002. |
| Separador horizontal sob o cabeçalho | same | Linha contínua sob a trilha. |
| Arranjo em duas colunas simultâneas | differs | Conversa em toda a largura. O botão Navegação no topo abre a lateral sobre o conteúdo. A interação revelou Projetos e grupos e Imprimir 1555. |
| Título e caminho em segundo cabeçalho | same | O título compõe a trilha única. O caminho interno saiu do cabeçalho, conforme AD-002. |
| Faixa de abas | same | Aba ativa com sublinhado, botão × e +. Alteração aprovada em TABS-01 e AD-002. |
| Corpo da conversa | differs | O perfil de teste exibe Codex, “Recebi 1555”, Resultado da adicional e “1555”. A referência mostra o trecho superior vazio. |
| Parte inferior da conversa | differs | A captura nova inclui a caixa Mensagem, “Escreva uma mensagem…”, Enviar e o indicador do modo. A referência não abrange o compositor. |
| Local da sessão | differs | Detalhe recolhido no rodapé. O enquadramento antigo não mostra essa área. |
| Marcas de foco na atividade e na conversa Principal | differs | A aba Principal está ativa. A lateral recolhida não mostra as duas seleções da referência. |
| Ação de renomear a atividade, com lápis | same | Permanece junto ao título Teste-2 na trilha. |
| Botão Explorador na extremidade superior | differs | A nova largura inclui o botão depois da trilha. O limite direito da captura antiga corta o painel. |

### `captures/04-arquivo-csv-atividade-teste-2.running.png`

Viewport 2559 × 568.

| Element | Result | Picture draws |
| --- | --- | --- |
| Moldura superior com ícone e título Mirai | differs | Comparação de plataforma. O PNG novo começa na área web do aplicativo. |
| Menu nativo File | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Edit | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo View | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Window | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Controle nativo Minimizar | differs | A captura nova se limita à área do aplicativo. |
| Controle nativo Restaurar | differs | A captura nova se limita à área do aplicativo. |
| Controle nativo Fechar | differs | A captura nova se limita à área do aplicativo. |
| Lateral escura à esquerda, com divisor vertical | same | Mantém 234 px e a mesma posição. |
| Marca M verde e nome Mirai | same | Ícone e rótulo visíveis na lateral. |
| Nova atividade com ícone + | same | Botão no alto da lateral. |
| Projetos e grupos com ícone de camadas | same | Abaixo de Nova atividade. |
| Seção Atividades | same | Ícone e rótulo visíveis na lateral. |
| Pasta da atividade arquivada | same | A entrada Arquivadas agora agrupa as arquivadas, conforme AD-002. |
| Pasta da atividade ativa e ambiente | same | Teste-2 · Windows, selecionada. A fixture usa o nome adotado na spec. |
| Seção Conversas | same | Ícone e rótulo visíveis na lateral. |
| Primeira conversa Principal | same | Uma Principal, fora de foco durante a edição. |
| Conversa Imprimir 1555 | same | Ícone e rótulo visíveis na lateral. |
| Descrição “Imprima o número 1555 na sua resposta.” | same | Texto completo, com quebra de linha. |
| Escopo e tipo “Raiz da atividade · Revisão” | same | Abaixo da descrição. |
| Estado Concluída | same | Continuação do texto da revisão. |
| Ação + Abrir outra conversa | same | Ícone e rótulo visíveis na lateral. |
| Título da seção Globais perto da borda inferior | differs | Somente a extremidade do texto aparece acima de Configurações na área rolável. |
| Rodapé da lateral | differs | O limite inferior do viewport inclui Configurações, fora do campo da referência. |
| Limite inferior da janela | differs | A imagem nova inclui a faixa dos ambientes Windows e Segundo ambiente, ambos Conectado. A referência termina antes do rodapé; o segundo nome pertence à fixture. |
| Trilha no topo e ícone variável do ambiente | same | Uma trilha Windows / Atividades / Teste-2 / numeros.csv, sem o ícone do ambiente, conforme AD-002. |
| Separador horizontal sob o cabeçalho | same | Linha contínua sob a trilha. |
| Arranjo em três colunas | same | Lateral, editor central e explorador aberto à direita. |
| Botão Explorador no topo direito | same | Mantém o ícone de painel e o rótulo. |
| Título numeros.csv e caminho no cabeçalho do editor | same | O nome está na trilha e na aba ativa. O caminho interno saiu do cabeçalho conforme AD-002. |
| Faixa de abas de sessão e arquivo | same | Aba Principal ao lado de numeros.csv, com × em cada aba e + após o arquivo, conforme TABS-01. |
| Salvar arquivo | same | Ação atenuada à direita, acima do editor do arquivo salvo. |
| Conteúdo do arquivo | same | Rótulo do editor, alinhado à esquerda. |
| Cabeçalho numero | same | Primeira linha em monoespaço. |
| Valor 1953 | same | Segunda linha sob numero. |
| Detalhe Local do arquivo | differs | O rodapé da área do editor inclui o detalhe recolhido. O corte inferior original não mostra esse rodapé. |
| Separação entre editor e explorador | same | Linha vertical ao longo do painel. |
| Título Explorador | same | Ícone e título em negrito no topo do painel. |
| Fechar explorador | same | × no canto superior direito do painel. |
| Linha sob título do explorador | same | Divisória horizontal. |
| Atividade | same | Título da primeira seção do painel. |
| Nova adicional · raiz | same | Ação logo abaixo de Atividade. |
| Arquivos da atividade | same | Árvore expandida, com seta para baixo. |
| Linha vertical da árvore | same | Conecta os itens à seção Arquivos da atividade. |
| numeros.csv na árvore | same | Arquivo filho dentro da árvore. |
| Novo arquivo | same | Ação indentada sob numeros.csv. |
| Projetos | same | Título da seção seguinte. |
| Acrescentar projeto | same | Ação sob Projetos. |
| Encerramento e limpeza | same | Botão de contorno na largura do explorador. |

### `captures/05-sessão-global.running.png`

Viewport 701 × 748.

| Element | Result | Picture draws |
| --- | --- | --- |
| Moldura superior com ícone e título Mirai | differs | Comparação de plataforma. O PNG novo começa na área web do aplicativo. |
| Menu nativo File | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Edit | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo View | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Window | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Lateral escura à esquerda, com divisor vertical | differs | Lateral recolhida no estado fotografado. |
| Marca M verde e nome Mirai | differs | Lateral recolhida no estado fotografado. |
| Nova atividade com ícone + | differs | Lateral recolhida no estado fotografado. |
| Projetos e grupos com ícone de camadas | differs | Lateral recolhida no estado fotografado. |
| Seção Atividades | differs | Lateral recolhida no estado fotografado. |
| Pasta da atividade arquivada | differs | A lateral está recolhida. A separação das arquivadas foi aprovada. |
| Pasta da atividade ativa e ambiente | differs | Lateral recolhida no estado fotografado. |
| Seção Conversas | differs | Lateral recolhida no estado fotografado. |
| Primeira conversa Principal | differs | Lateral recolhida no estado fotografado. |
| Segunda conversa Principal | differs | Lateral recolhida no estado fotografado. |
| Conversa Imprimir 1555 | differs | Lateral recolhida no estado fotografado. |
| Descrição “Imprima o número 1555 na sua resposta.” | differs | Lateral recolhida no estado fotografado. |
| Escopo e tipo “Raiz da atividade · Revisão” | differs | Lateral recolhida no estado fotografado. |
| Estado Concluída | differs | Lateral recolhida no estado fotografado. |
| Ação + Abrir outra conversa | differs | Lateral recolhida no estado fotografado. |
| Seção Globais | differs | Lateral recolhida no estado fotografado. |
| Ação + Nova global | differs | Lateral recolhida no estado fotografado. |
| Global 1 · Windows com globo | differs | Lateral recolhida no estado fotografado. |
| Global 2 · Windows com globo | differs | Lateral recolhida no estado fotografado. |
| Global 3 · Windows com globo | differs | Lateral recolhida no estado fotografado. |
| Global 4 · Windows com globo | differs | Lateral recolhida no estado fotografado. |
| Barra de rolagem visível à direita da lateral | differs | Lateral inteira recolhida. |
| Limite inferior da janela | differs | A imagem nova inclui a faixa dos ambientes Windows e Segundo ambiente, ambos Conectado. A referência termina antes do rodapé; o segundo nome pertence à fixture. |
| Trilha no topo e ícone variável do ambiente | same | Uma trilha Windows / Globais / Global 1, sem o ícone do ambiente, conforme AD-002. |
| Separador horizontal sob o cabeçalho | same | Linha contínua sob a trilha. |
| Arranjo em duas colunas simultâneas | differs | Conversa em toda a largura. O botão Navegação no topo abre a lateral sobre o conteúdo. A interação revelou Projetos e grupos e Imprimir 1555. |
| Título e caminho em segundo cabeçalho | same | O título compõe a trilha única. O caminho interno saiu do cabeçalho, conforme AD-002. |
| Faixa de abas | same | Aba ativa com sublinhado, botão × e +. Alteração aprovada em TABS-01 e AD-002. |
| Corpo da conversa | differs | O centro do viewport inclui ícone de conversa e “Nenhuma mensagem nesta conversa.” A área visível da referência está vazia. |
| Parte inferior da conversa | differs | A captura nova inclui a caixa Mensagem, “Escreva uma mensagem…”, Enviar e o indicador do modo. A referência não abrange o compositor. |
| Local da sessão | differs | Detalhe recolhido no rodapé. O enquadramento antigo não mostra essa área. |
| Seleção lateral de Global 1 | differs | O nome aparece na aba ativa e na trilha. A seleção verde da lateral não aparece em repouso. |
