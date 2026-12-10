# Mirai workspace screens

**Verifier**: independent sub-agent (author != verifier)
**Round**: 2

| Screen | Compared with | Verdict | Imagem integral | Finding |
| --- | --- | --- | --- | --- |
| `captures/01-nova-atividade.running.png` | `captures/01-nova-atividade.png` | matches | diverges | Formulário identificado na trilha. O recorte inferior muda as globais visíveis. |
| `captures/02-projetos-e-grupos.running.png` | `captures/02-projetos-e-grupos.png` | matches | diverges | Catálogo identificado na trilha. As duas colunas aparecem 306 px mais à esquerda no viewport completo. |
| `captures/03-conversa-atividade-teste-2.running.png` | `captures/03-conversa-atividade-teste-2.png` | matches | diverges | A trilha chega a Principal. O chat ocupa os 649 px com a lateral recolhida. |
| `captures/04-arquivo-csv-atividade-teste-2.running.png` | `captures/04-arquivo-csv-atividade-teste-2.png` | matches | diverges | A trilha chega a numeros.csv. O editor, Salvar arquivo e o explorador estão visíveis. |
| `captures/05-sessão-global.running.png` | `captures/05-sessão-global.png` | matches | diverges | A trilha chega a Global 1. O chat ocupa os 701 px com a lateral recolhida. |

## Findings

As cinco telas atendem a HEAD-01. Cada tela mostra uma trilha com o ambiente Windows e o destino correto. A conversa principal, o arquivo e a global mantêm visíveis as abas correspondentes. As imagens completas ainda diferem das referências de Windows. O veredito de cada tela cobre a trilha, as abas aplicáveis e o acesso às ações, conforme o escopo de comparação da especificação.

Na conversa Principal (649 × 544) e na Global 1 (701 × 748), o chat começa com a lateral fechada. Nas duas larguras, acionei Navegação, confirmei que Projetos e grupos aparecia na área visível, pressionei Escape e conferi o fechamento e o retorno do foco ao botão. Esse comportamento atende à escolha registrada em AD-004, “1. Manter a lateral recolhível, dando mais espaço ao chat”.

Executei WT27 em `d521b79` com dois serviços de teste e um perfil descartável. O teste passou e regravou os cinco PNGs no tamanho original, em escala 1. As imagens são idênticas às da primeira rodada. O percurso também abriu o link numeros.csv, preservou a edição ao alternar de aba e confirmou no disco o conteúdo salvo.

As referências incluem a moldura nativa e os menus do Electron no Windows. As novas imagens mostram a área interna do Chromium no Linux. Os limites inferior e direito das referências variam, e o histórico do perfil de teste traz outras mensagens. Nas telas largas, o fim da lista rolável pode cortar a última entrada antes do rodapé Configurações. A primeira rodada confirmou por rolagem o acesso a Global 5 nas três larguras. O inventário de cada tela mantém as observações visuais de plataforma, recorte e dados. A escolha expressa em AD-004 abrange a lateral recolhível nas duas conversas.

### `captures/01-nova-atividade.running.png`

Viewport 1093 × 671.

| Element | Result | Picture draws |
| --- | --- | --- |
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

**Observações sobre a imagem integral**

| Elemento | Comparação visual | O que aparece no PNG |
| --- | --- | --- |
| Moldura superior com ícone e título Mirai | differs | Comparação de plataforma. O PNG novo começa na área web do aplicativo. |
| Menu nativo File | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Edit | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo View | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Window | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Global 1 · Windows com globo | differs | A borda da área rolável corta a entrada antes do rodapé fixo. |
| Global 2 · Windows com globo | differs | A entrada fica abaixo da parte visível da lista. |
| Barra de rolagem visível à direita da lateral | differs | O Chromium não desenha o trilho persistente que aparece na referência. |
| Rodapé da lateral | differs | O limite inferior do viewport inclui Configurações, fora do campo da referência. |
| Limite inferior da janela | differs | A imagem nova inclui a faixa dos ambientes Windows e Segundo ambiente, ambos Conectado. A referência termina antes do rodapé. O segundo nome pertence à fixture. |

### `captures/02-projetos-e-grupos.running.png`

Viewport 1948 × 772.

| Element | Result | Picture draws |
| --- | --- | --- |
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
| Global 4 · Windows com globo | same | O rótulo Global 4 · Windows e o globo estão legíveis acima de Configurações. |
| Trilha no topo e ícone variável do ambiente | same | Uma trilha Windows / Projetos e grupos, sem o ícone do ambiente, conforme AD-002. |
| Separador horizontal sob o cabeçalho | same | Linha contínua sob a trilha. |
| Ambiente acima do catálogo | same | Rótulo no topo da área principal, sobre o seletor Windows. |
| Título de corpo Projetos e grupos | same | O nome agora aparece uma só vez na trilha, conforme a proposta de cabeçalho único. |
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

**Observações sobre a imagem integral**

| Elemento | Comparação visual | O que aparece no PNG |
| --- | --- | --- |
| Moldura superior com ícone e título Mirai | differs | Comparação de plataforma. O PNG novo começa na área web do aplicativo. |
| Menu nativo File | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Edit | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo View | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Window | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Global 5 · Windows com globo | differs | A entrada fica abaixo da parte visível da lista. |
| Barra de rolagem visível à direita da lateral | differs | O Chromium não desenha o trilho persistente que aparece na referência. |
| Rodapé da lateral | differs | O limite inferior do viewport inclui Configurações, fora do campo da referência. |
| Limite inferior da janela | differs | A imagem nova inclui a faixa dos ambientes Windows e Segundo ambiente, ambos Conectado. A referência termina antes do rodapé. O segundo nome pertence à fixture. |
| Campo de ambiente atravessa a imagem | differs | A borda direita com a seta aparece na imagem nova. Na referência o seletor continua até o corte da imagem. |
| Posição do catálogo em relação à lateral | differs | O bloco de 960 px começa em x=611, ante x=917 na referência. A imagem original termina com margem direita de 71 px, a nova com 377 px. O padrão é compatível com a referência ser um recorte horizontal. |

### `captures/03-conversa-atividade-teste-2.running.png`

Viewport 649 × 544.

| Element | Result | Picture draws |
| --- | --- | --- |
| Lateral escura à esquerda, com divisor vertical | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Marca M verde e nome Mirai | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Nova atividade com ícone + | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Projetos e grupos com ícone de camadas | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Seção Atividades | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Pasta da atividade arquivada | same | Entrada recolhida com a lateral conforme AD-004. AD-002 separa as arquivadas. |
| Pasta da atividade ativa e ambiente | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Seção Conversas | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Primeira conversa Principal | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Conversa Imprimir 1555 | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Descrição “Imprima o número 1555 na sua resposta.” | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Escopo e tipo “Raiz da atividade · Revisão” | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Estado Concluída | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Ação + Abrir outra conversa | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Trilha no topo e ícone variável do ambiente | same | Uma trilha Windows / Atividades / Teste-2 / Principal, sem o ícone do ambiente, conforme AD-002. |
| Separador horizontal sob o cabeçalho | same | Linha contínua sob a trilha. |
| Arranjo em duas colunas simultâneas | same | Chat em toda a largura conforme AD-004. Navegação abriu a lateral sobre a conversa e Escape a fechou. |
| Título e caminho em segundo cabeçalho | same | O título compõe a trilha única. O caminho interno saiu do cabeçalho, conforme AD-002. |
| Faixa de abas | same | Aba ativa com sublinhado, botão × e +. Alteração aprovada em TABS-01 e AD-002. |
| Marcas de foco na atividade e na conversa Principal | same | Principal aparece na aba ativa e Teste-2 na trilha. As marcas da lateral ficam recolhidas conforme AD-004. |
| Ação de renomear a atividade, com lápis | same | Permanece junto ao título Teste-2 na trilha. |

**Observações sobre a imagem integral**

| Elemento | Comparação visual | O que aparece no PNG |
| --- | --- | --- |
| Moldura superior com ícone e título Mirai | differs | Comparação de plataforma. O PNG novo começa na área web do aplicativo. |
| Menu nativo File | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Edit | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo View | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Window | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Limite inferior da janela | differs | A imagem nova inclui a faixa dos ambientes Windows e Segundo ambiente, ambos Conectado. A referência termina antes do rodapé. O segundo nome pertence à fixture. |
| Corpo da conversa | differs | O perfil de teste exibe Codex, “Recebi 1555”, Resultado da adicional e “1555”. A referência mostra o trecho superior vazio. |
| Parte inferior da conversa | differs | A captura nova inclui a caixa Mensagem, “Escreva uma mensagem…”, Enviar e o indicador do modo. A referência não abrange o compositor. |
| Local da sessão | differs | Detalhe recolhido no rodapé. O enquadramento antigo não mostra essa área. |
| Botão Explorador na extremidade superior | differs | A nova largura inclui o botão depois da trilha. O limite direito da captura antiga corta o painel. |

### `captures/04-arquivo-csv-atividade-teste-2.running.png`

Viewport 2559 × 568.

| Element | Result | Picture draws |
| --- | --- | --- |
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

**Observações sobre a imagem integral**

| Elemento | Comparação visual | O que aparece no PNG |
| --- | --- | --- |
| Moldura superior com ícone e título Mirai | differs | Comparação de plataforma. O PNG novo começa na área web do aplicativo. |
| Menu nativo File | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Edit | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo View | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Window | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Controle nativo Minimizar | differs | A captura nova se limita à área do aplicativo. |
| Controle nativo Restaurar | differs | A captura nova se limita à área do aplicativo. |
| Controle nativo Fechar | differs | A captura nova se limita à área do aplicativo. |
| Título da seção Globais perto da borda inferior | differs | Somente a extremidade do texto aparece acima de Configurações na área rolável. |
| Rodapé da lateral | differs | O limite inferior do viewport inclui Configurações, fora do campo da referência. |
| Limite inferior da janela | differs | A imagem nova inclui a faixa dos ambientes Windows e Segundo ambiente, ambos Conectado. A referência termina antes do rodapé. O segundo nome pertence à fixture. |
| Detalhe Local do arquivo | differs | O rodapé da área do editor inclui o detalhe recolhido. O corte inferior original não mostra esse rodapé. |

### `captures/05-sessão-global.running.png`

Viewport 701 × 748.

| Element | Result | Picture draws |
| --- | --- | --- |
| Lateral escura à esquerda, com divisor vertical | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Marca M verde e nome Mirai | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Nova atividade com ícone + | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Projetos e grupos com ícone de camadas | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Seção Atividades | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Pasta da atividade arquivada | same | Entrada recolhida com a lateral conforme AD-004. AD-002 separa as arquivadas. |
| Pasta da atividade ativa e ambiente | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Seção Conversas | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Primeira conversa Principal | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Segunda conversa Principal | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Conversa Imprimir 1555 | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Descrição “Imprima o número 1555 na sua resposta.” | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Escopo e tipo “Raiz da atividade · Revisão” | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Estado Concluída | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Ação + Abrir outra conversa | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Seção Globais | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Ação + Nova global | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Global 1 · Windows com globo | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Global 2 · Windows com globo | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Global 3 · Windows com globo | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Global 4 · Windows com globo | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Barra de rolagem visível à direita da lateral | same | Recolhida com o painel de navegação no estado inicial de AD-004. |
| Trilha no topo e ícone variável do ambiente | same | Uma trilha Windows / Globais / Global 1, sem o ícone do ambiente, conforme AD-002. |
| Separador horizontal sob o cabeçalho | same | Linha contínua sob a trilha. |
| Arranjo em duas colunas simultâneas | same | Chat em toda a largura conforme AD-004. Navegação abriu a lateral sobre a conversa e Escape a fechou. |
| Título e caminho em segundo cabeçalho | same | O título compõe a trilha única. O caminho interno saiu do cabeçalho, conforme AD-002. |
| Faixa de abas | same | Aba ativa com sublinhado, botão × e +. Alteração aprovada em TABS-01 e AD-002. |
| Seleção lateral de Global 1 | same | Global 1 aparece na aba ativa e na trilha. A seleção lateral fica recolhida conforme AD-004. |

**Observações sobre a imagem integral**

| Elemento | Comparação visual | O que aparece no PNG |
| --- | --- | --- |
| Moldura superior com ícone e título Mirai | differs | Comparação de plataforma. O PNG novo começa na área web do aplicativo. |
| Menu nativo File | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Edit | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo View | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Menu nativo Window | differs | A captura de Chromium não inclui a barra de menu do Electron. |
| Limite inferior da janela | differs | A imagem nova inclui a faixa dos ambientes Windows e Segundo ambiente, ambos Conectado. A referência termina antes do rodapé. O segundo nome pertence à fixture. |
| Corpo da conversa | differs | O centro do viewport inclui ícone de conversa e “Nenhuma mensagem nesta conversa.” A área visível da referência está vazia. |
| Parte inferior da conversa | differs | A captura nova inclui a caixa Mensagem, “Escreva uma mensagem…”, Enviar e o indicador do modo. A referência não abrange o compositor. |
| Local da sessão | differs | Detalhe recolhido no rodapé. O enquadramento antigo não mostra essa área. |
