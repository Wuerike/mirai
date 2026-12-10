# Mirai workspace changes

## Feature Boundary

A pessoa quer trabalhar na mesma janela com a conversa, os arquivos e o terminal de uma atividade. O caso de aceitação que motivou o pedido é pedir à principal que crie um CSV, abrir o arquivo pela resposta e voltar à conversa pela aba que já estava aberta.

## Requested Behavior

| Área | Resultado pedido |
| --- | --- |
| Agentes | Garantir leitura e escrita na pasta da atividade. Permitir escolher o modo de criação do agente, inclusive YOLO. |
| Abas | Abrir sessões, arquivos e terminais em abas superiores fecháveis. O botão “+” após a última aba oferece a escolha do tipo de conteúdo. |
| Atividades | Remover as arquivadas da lista “Atividades”, oferecer acesso às arquivadas, restauração e exclusão com uma política de prazo. |
| Chat | Renderizar Markdown, destacar frases e código, abrir links de arquivos nas abas e permitir levar comandos ao terminal. |
| Cabeçalho | Usar um cabeçalho de navegação, com ambiente, seção, atividade e item. Mostrar nomes de uso cotidiano e retirar os caminhos internos. |
| Nova atividade | Remover “Partir de atividade” do formulário vazio. Disponibilizar na atividade de origem uma ação de contexto que abre o formulário com os repositórios pré-selecionados. A pessoa pode editar título e seleção e confirma em “Criar atividade”. Conversas, contexto, arquivos e worktrees pertencem à origem. |
| Projetos e grupos | Derivar o nome do repositório, oferecer seletor de pasta no ambiente escolhido e apresentar as branches disponíveis para a referência padrão. |

## Current Behavior

Inspeção do Mirai em `8733871`, incluindo as cinco capturas fornecidas pela pessoa.

- **Permissões.** O adaptador Codex envia `sandbox: 'read-only'` tanto em `thread/start` como em `thread/resume`. O Claude oferece `Read`, `Glob` e `Grep` como ferramentas nativas nas sessões comuns. As adicionais têm um caminho separado de escrita por `mirai_file`, condicionado à reserva da atribuição. A prova precisa executar a criação e a releitura do CSV pelo agente em uma atividade sem repositórios. Criar o arquivo pelo explorador não exercita esse caminho. [Codex](../../../apps/service/src/providers/codex.ts) · [Claude](../../../apps/service/src/providers/claude.ts) · [Atribuições](../../../apps/service/src/delegations/writeAccess.ts)
- **Navegação.** O aplicativo seleciona um único documento para a área central. A conversa renderiza o texto da mensagem em uma div. O terminal do serviço exige uma worktree pronta. Um comando vindo da principal precisa poder usar também a raiz da atividade, inclusive quando a atividade tem zero projetos. [Janela](../../../apps/ui/src/App.tsx) · [Conversa](../../../apps/ui/src/chat/Conversation.tsx) · [Terminal](../../../apps/service/src/environment/terminal.ts)
- **Ciclo de vida.** Arquivar registra o instante e desconecta as sessões. A política existente, opcional e por ambiente, recolhe worktrees elegíveis e preserva as que têm impedimentos. Não há hoje um prazo equivalente para apagar a atividade inteira. Restaurar uma atividade cuja worktree já foi recolhida exige tratar esse estado. [Arquivo](../../../apps/service/src/lifecycle/archive.ts) · [Prazo](../../../apps/service/src/lifecycle/scheduler.ts) · [Elegibilidade](../../../apps/service/src/lifecycle/eligibility.ts)
- **Reuso e catálogo.** A seleção já inclui ID do projeto e referência por repositório. O catálogo pede nome, raiz do clone e referência em campos de texto. A preparação já aceita referências que uma lista de branches pode omitir, como um commit informado diretamente. [Formulário](../../../apps/ui/src/workspaces/WorkspaceForm.tsx) · [Catálogo](../../../apps/ui/src/projects/Catalog.tsx) · [Resolução da referência](../../../apps/service/src/worktrees/resolveBase.ts)

## Visual Evidence

As capturas documentam o comportamento a corrigir. A área de trabalho serve à operação diária. A referência para o cabeçalho corrigido é o exemplo textual da pessoa.

| Captura | Observação |
| --- | --- |
| [Nova atividade](../../../.human/headers/01-nova-atividade.png) | O cabeçalho inicia com um ícone de terminal antes de “Windows”. “Partir de atividade” ocupa uma linha no formulário vazio. |
| [Projetos e grupos](../../../.human/headers/02-projetos-e-grupos.png) | O mesmo ambiente ganha um ícone de camadas. Nome, caminho e referência exigem digitação. |
| [Conversa da atividade](../../../.human/headers/03-conversa-atividade-teste-2.png) | “Windows / Atividades” ocupa uma faixa. Atividade, sessão e caminho absoluto aparecem na faixa seguinte. Nesta captura o título visível é “teste” e a pasta termina em “teste-2”. O breadcrumb deve acompanhar o título exibido. |
| [Arquivo CSV](../../../.human/headers/04-arquivo-csv-atividade-teste-2.png) | Nome e caminho absoluto do arquivo ocupam outro cabeçalho. A ação “Salvar arquivo” pertence ao editor e precisa continuar acessível. |
| [Conversa global](../../../.human/headers/05-sessão-global.png) | “Global 1” aparece nas duas faixas. A segunda também exibe a pasta interna. |

## Reference Implementations

| Recurso | Orca em `3b824fd9ec2` | T3 Code em `e3798e71f5` | Aplicação proposta ao Mirai |
| --- | --- | --- | --- |
| Markdown e código | O pipeline sanitiza HTML. O bloco mostra a linguagem e tem cópia própria e realce de sintaxe. | O bloco tem realce, cópia e quebra de linhas. | Aceitar títulos, listas, citações, tabelas, ênfase, código inline, blocos rotulados e marca-texto de frase. O botão de copiar atua apenas no bloco. |
| Links locais | Resolve o destino no contexto da sessão e encaminha arquivo, linha e coluna ao editor. | Há componentes distintos para links de arquivo e links externos, com ações de abertura e prévia. | Resolver o destino no ambiente da sessão de origem. Reaproveitar uma aba já aberta para o mesmo arquivo, mesmo que o clique tenha vindo de outra conversa. |
| Terminal | O bloco de código inspecionado expõe cópia e, para HTML, prévia. | O controle de execução depende do tipo de shell e de o bloco estar completo. O compositor também representa trechos selecionados do terminal com origem e intervalo de linhas. | Oferecer uma ação explícita para shell compatível com o ambiente da conversa. Não executar conteúdo ao renderizar mensagens ou restaurar abas. |

Fontes locais, a partir da pasta de trabalho que contém os três clones:

- Orca, `src/shared/markdown/chat-markdown-pipeline.ts`, `src/renderer/src/components/native-chat/markdown/code/NativeChatCodeBlock.tsx` e `src/renderer/src/components/native-chat/links/actions/use-native-chat-file-link-click.ts`.
- T3 Code, `apps/web/src/components/chat/MarkdownCodeBlock.tsx`, `apps/web/src/components/chat/MarkdownFileLink.tsx` e `apps/web/src/lib/terminalContext.ts`.

## User Decisions

- Modo de criação disponível também para sessões delegadas. A pessoa escolheu “Quero permitir YOLO também nas delegadas”.
- Se duas delegadas em YOLO tentarem editar a mesma worktree, o Mirai avisa e mantém a segunda edição bloqueada até a pessoa autorizá-la. A resposta foi “1” para a opção “Avisar e aguardar sua confirmação”.
- O prazo para exclusão começa a cada arquivamento. Desarquivar cancela o vencimento, e uma atividade já arquivada oferece “Excluir agora”. Nas palavras da pessoa, “arquivar começa o prazo pra excluir, desarquivar remove o prazo, agora, quando ja arquivada, posso poder clicar e excluir na hora”.

- A pessoa definiu “15 dias default, mas deve ser configuravel globalmente e também configuravel ao arquivar cada atividade”. O formulário de arquivamento apresenta o prazo global vigente e permite substituí-lo naquele arquivamento.
- Cada arquivamento conserva o vencimento calculado na confirmação, inclusive quando a pessoa aceitou o prazo sugerido. Segundo a pessoa, “a configuração global é o default que vai abrir ao iniciar um novo arquivamento”.

- Tanto “Excluir agora” quanto a exclusão por prazo removem a pasta da atividade, seus arquivos, conversas e worktrees gerenciadas pelo Mirai. Preservam os clones originais e as branches Git. A pessoa confirmou “isso, não deve tocar no clone original, a exclusão é só dentro do mirai”.

- A confirmação das pendências acontece ao arquivar. A pessoa pediu “se houver arquivo em aberto,sem commit, branch sem merge, etc, pedir uma confirmação ao arquivar, e depois disso podemos deletar sem preocupação”. Arquivos abertos no Mirai, alterações sem commit e branches com commits ainda não integrados entram no aviso. A confirmação cobre a exclusão posterior, manual ou automática.

- As abas são persistentes por atividade. A pessoa definiu “as abas são por atividade, trocar de atividade troca para o conjunto de abas previamente abertas daquela ativididade em questão”. Ao reabrir o Mirai, cada atividade recupera as abas que continuavam abertas quando a janela foi fechada.

- A pessoa respondeu “sim” à recomendação de manter o processo em segundo plano ao fechar a aba pelo × e oferecer “Encerrar terminal” como ação separada. Enquanto o terminal estiver em execução, reabri-lo reconecta ao mesmo processo.

- O explorador da direita lista os terminais abertos da atividade, inclusive os que estão em segundo plano. Segundo a pessoa, “clicar neles coloca eles em evidencia nas tabs”. Selecionar um item foca a aba existente ou a reabre. “Encerrar terminal” fica disponível na própria lista.
- Para os comandos do chat, a pessoa escolheu as duas ações de terminal e acrescentou “também ofrecer copiar, então são 3 possiveis ações, devem ser icones”. Os três controles são Copiar, Revisar no terminal e Executar no terminal.

- A pessoa escolheu “2”, correspondente a “Abrir sempre um terminal novo na pasta da sessão”. Cada acionamento de Revisar ou Executar cria um terminal próprio, mesmo que já exista outro livre naquela pasta.

- Para as conversas globais, a pessoa escolheu “1”, correspondente a “Uma faixa de abas para ‘Globais’”. Global 1 e Global 2 podem ficar abertas lado a lado, e cada atividade conserva sua própria faixa.

- Para o nome dos projetos, a pessoa escolheu “2”, correspondente a “usar sempre o nome da pasta escolhida”. O clone de um repositório chamado `api` na pasta `api-teste` aparece como `api-teste`.

- Para a referência padrão no cadastro de projetos, a pessoa escolheu “2”, correspondente a “Somente lista”. O seletor aceita apenas branches locais ou remotas conhecidas pelo clone. O nome da branch pode conter barras, como em `origin/release/1.x`.

- Para o provedor e o modo de acesso da nova principal, a pessoa escolheu “2”, correspondente a “Da atividade de origem”. O formulário traz as duas escolhas da principal de origem, inclusive YOLO quando selecionado, e permite alterá-las antes da criação.

- Para sair completamente do Mirai, a pessoa escolheu “1”, correspondente a “Manter o processo em segundo plano”. Ao reabrir o aplicativo, um terminal ainda em execução volta a usar o mesmo processo. O comando original é iniciado uma única vez.

- Para arquivar uma atividade com terminais em execução, a pessoa escolheu “1”, correspondente a “Listar os terminais no aviso de arquivamento e encerrá-los ao confirmar”. O aviso inclui os que estão em segundo plano. Cancelar mantém os processos em execução.

- Para edições pendentes ao sair, a pessoa escolheu “1”, correspondente a “Restaurar o rascunho ao reabrir”. O editor recupera o texto com a indicação “Não salvo”. O arquivo em disco só recebe essas edições quando a pessoa aciona “Salvar”.

O rótulo proposto é “Nova atividade com estes repositórios…”. O formulário herda ambiente, projetos e referências e permite editar o título.

A pessoa escolheu “1” para a arquitetura “Guardar junto da atividade”. Cada serviço de ambiente guarda no SQLite as abas e rascunhos das suas atividades. A faixa de Globais permanece no perfil desktop. A recuperação de uma atividade depende da reconexão com seu ambiente.
