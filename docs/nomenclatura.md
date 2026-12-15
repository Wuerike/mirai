# Nomenclatura do Mirai

Este documento reúne os nomes que o Mirai usa para cada conceito e analisa
onde eles conflitam. Ele é a fase 1 da revisão de nomes: o levantamento
completo e a análise. As decisões e as renomeações ficam para a fase 2.

O levantamento está dividido em três grupos:

- **Nomes no software**: o que a pessoa lê na interface.
- **Nomes físicos**: pastas, arquivos, branches e variáveis de ambiente no disco.
- **Nomes no código**: tabelas, comandos, eventos, tipos, funções e pastas.

Os caminhos citados são relativos à raiz do repositório.

## Sumário

1. [Modelo do Mirai em prosa](#1-modelo-do-mirai-em-prosa)
2. [Mapa rápido: um conceito, três nomes](#2-mapa-rápido-um-conceito-três-nomes)
3. [Grupo 1: nomes no software](#3-grupo-1-nomes-no-software)
4. [Grupo 2: nomes físicos](#4-grupo-2-nomes-físicos)
5. [Grupo 3: nomes no código](#5-grupo-3-nomes-no-código)
6. [Análise](#6-análise)
7. [Proposta de vocabulário](#7-proposta-de-vocabulário)
8. [Decisões em aberto para a fase 2](#8-decisões-em-aberto-para-a-fase-2)
9. [Achados colaterais](#9-achados-colaterais)

---

## 1. Modelo do Mirai em prosa

O **ambiente** é o serviço local que guarda os dados e executa os comandos.
Hoje existe um só, com id `local`. A janela do app conversa com ele por um
socket.

**Projetos** são clones Git que já existem na máquina e que a pessoa
cadastra em **Projetos**, na barra lateral. O Mirai não cria nem move o
clone. Ele só guarda o caminho e a branch padrão, que o código chama de
`reference`.

A **raiz das atividades** é uma pasta física, por padrão
`~/mirai/workspaces`. Ela muda com a variável `MIRAI_WORKSPACE_ROOT`. Dentro
dela, cada **atividade** ganha uma pasta com o título convertido em slug,
como `corrigir-login-com-sso`. A interface não dá nome a essa raiz; ela só
aparece como caminho no formulário de nova atividade.

Uma **atividade** reúne o trabalho de uma tarefa: sessões, terminais,
arquivos e os projetos escolhidos. Na interface ela se chama sempre
"atividade". No banco, no protocolo e nas pastas do código ela se chama
`workspace`.

Dentro da pasta da atividade fica a pasta reservada **`worktrees`**. Ela
guarda uma **worktree** Git de cada projeto escolhido, com o nome
`<projeto>-<uuid>`, na branch `mirai/<uuid>`. A preparação de cada worktree
passa pelos estados Preparando, Pronta, Aguarda escolha e Falhou. Na
interface, cada worktree pronta aparece como uma raiz do explorador com o
nome do projeto. Os textos chamam essa mesma coisa de "projeto",
"checkout" ou "worktree", conforme a tela.

Tudo o que fica na pasta da atividade, fora de `worktrees`, aparece no
explorador sob a raiz **Rascunhos**: é o espaço que não pertence a nenhum
repositório Git. No código essa raiz se chama `draftsKey` e tem a chave
vazia `''`. Os textos também a chamam de "pasta da atividade", "Raiz da
atividade" e, nas specs, "playground".

Uma **sessão** é um chat com o agente (Claude Code) dentro da atividade.
Cada sessão roda na pasta da atividade e começa como "Sessão 1", "Sessão 2"
e assim por diante. Uma sessão contém uma ou mais **conversas**: `/clear` e
`/new` começam uma conversa nova, e as anteriores ficam em "Conversas
anteriores". Cada conversa é feita de **turnos**. O código tem três papéis
de sessão:

- `independent`: a sessão comum, que a pessoa cria.
- `additional`: a sessão que recebe uma **delegação** de outra. A interface
  chama a relação de "Atribuição" e a sessão de "sessão adicional".
- `branch`: a sessão criada por **Ramificar daqui** ou por **Continuar no
  chat**. Na interface, "ramificação".

**Subagentes** são os agentes que o próprio Claude cria com a ferramenta
Task/Agent. Eles aparecem sob a sessão que os iniciou e na linha
"Delegando…" do chat. Não têm relação com a delegação do Mirai.

**Terminais** são processos de shell (PTY) da atividade. Um terminal roda
na pasta da atividade ou na worktree de um projeto ("Abrir terminal aqui").
Fechar a aba mantém o processo em execução; **Encerrar terminal** termina o
processo.

**Abas** são a faixa no topo da área principal. Uma aba mostra uma sessão,
um arquivo, um terminal, um diff ou um subagente. Cada atividade guarda as
próprias abas.

O **Explorador** é o painel da direita, com as abas **Arquivos**,
**Alterações** e **Verificações**. Arquivos é uma única árvore cujas raízes
são Rascunhos e cada projeto.

Uma atividade pode ser **arquivada**. Ela vai para a seção **Arquivo**, com
um prazo de exclusão (15 dias por padrão). Ao arquivar, o Mirai pode gerar
uma **memória** da atividade. Uma **limpeza** separada remove as worktrees
de atividades arquivadas depois de N dias.

---

## 2. Mapa rápido: um conceito, três nomes

| Conceito | Software (UI) | Físico (disco) | Código |
|---|---|---|---|
| Serviço local | "Serviço", "ambiente" (raro) | `~/.config/Mirai/service/` | `environment`, `environmentId`, `Environment`, `Store` |
| Raiz das atividades | sem nome; só "Pasta: …" no formulário | `~/mirai/workspaces` | `workspaceRoot()`, `workspaces.root`, `MIRAI_WORKSPACE_ROOT` |
| Atividade | Atividade (às vezes "tarefa") | `<raiz>/<slug>` | `workspace`, `workspaceId`, `workspace.*`, tabela `workspaces`; `Activity`, `activityFolder` |
| Área fora do Git | **Rascunhos**, "pasta da atividade", "Raiz da atividade" | `<atividade>/*` exceto `worktrees/` | `draftsKey = ''`, `workspaces.path`, `area.base`, `activityRoot`, `'root-'+id` |
| Projeto cadastrado | Projeto; "clone Git"; "repositório" | caminho do clone | `project`, tabela `projects`, `catalog.*`, `clone`, `cloneBranches` |
| Projeto na atividade | nome do projeto; "projeto da atividade" | — | `inclusion`, tabela `inclusions`, `WorkspaceProject`, `Selection` |
| Cópia Git do projeto | "checkout", "worktree" | `<atividade>/worktrees/<slug>-<uuid>` | `worktree`, `checkout`, `tree`, `Candidate` |
| Branch da worktree | branch (nome `mirai/<uuid>`) | `refs/heads/mirai/<uuid>` no clone | `worktrees.branch`, `branch` |
| Sessão | Sessão | transcript em `~/.claude/projects/…` | `session`, `chat_sessions`, `Chats`, `ChatSession`, `Session` |
| Conversa | Conversa, "Conversas anteriores" | — | `conversation`, `conversationId`, `previous_conversations` |
| Id da sessão no Claude | — | `<threadId>.jsonl` | `thread_id`, `thread` |
| Sessão delegada | "sessão adicional", "sessão delegada" (README) | — | role `additional` |
| Ramificação | "Ramificar daqui", "· ramificação" | — | role `branch`, `createBranch`, `fork` |
| Delegação | "Atribuição", "tarefa delegada", "Delegar" | — | `assignment`, `delegation`, `delegationId`, `job` |
| Entrega do resultado | "Entrega", "Conferir entrega" | — | `delivery`, `chat_deliveries` |
| Subagente do Claude | "Subagente", "Delegando … tarefa" | — | `task`, `chat.task`, `SubagentTask`, `ChatTask` |
| Terminal | Terminal | — | `terminal`, `interface Session` (PTY) |
| Aba | Aba, "barra de abas" | — | `WorkspaceTab`, `TabStrip`, `workspace_tabs` |
| Painel direito | "Explorador", "Painel da atividade" | — | `RightSidebar`, `explorer`, `ExplorerTab` |
| Edição não salva | "Não salvo", "Rascunho" (arquivamento) | — | `draft`, `file_drafts`, `draft.*` |
| Arquivamento | Seção "Arquivo"; "Arquivadas" (README); "Arquivamento" (Configurações) | — | `archive`, `archived_workspaces` |
| Memória | "Memória da atividade", "Rascunho da memória" | — | `activity_memory`, `memory.*`, `draft` |
| Limpeza de worktrees | "Limpeza de worktrees", "recolher" | — | `cleanup`, `cleanup_jobs`, estado `Recolhida` |
| Modo de acesso | Somente leitura / Editar na atividade / Acesso total | — | `read-only` / `workspace-write` / `full-access` |

---

## 3. Grupo 1: nomes no software

Esta seção lista os nomes que a pessoa lê na interface, por região da tela e
por conceito. Frases completas ficam de fora; entram os substantivos e
rótulos que nomeiam coisas.

### 3.1 Regiões da tela

| Região | Nome na interface | Nome no código |
|---|---|---|
| Coluna esquerda inteira | "Navegação" (aria), "barra lateral" (textos) | `aside.sidebar#workspace-navigation` |
| Trilho de ícones à esquerda | "Seções" (aria). Botões: "Mirai: início", "Atividades", "Projetos", "Arquivo", "Configurações" | `.activity-rail`, `rail` |
| Lista ao lado do trilho | Título conforme a seção: "Atividades", "Projetos", "Arquivo", "Configurações" | `.sidebar-panel`, `.nav-group` |
| Item de atividade na lista | Título da atividade; ao abrir, mostra sessões, subagentes, terminais e "Conferir entrega" | `.nav-activity`, `entry()` |
| Barra superior (janela estreita) | "Caminho de navegação" (breadcrumbs) | `.workspace-bar` |
| Faixa de abas | "Abas da atividade" (aria), "barra de abas" (Configurações), botão "Nova aba" | `WorkspaceTabs`, `NewTabMenu` |
| Área principal | sem nome | `#workspace-main` |
| Início | "Mirai", "Começar uma atividade", "Cadastrar projetos" | `Home` |
| Painel direito | "Explorador da atividade" (aria), "Painel da atividade" (abas), "Mostrar/Recolher explorador" | `RightSidebar`, `#workspace-explorer`, `.explorer` |
| Abas do painel direito | "Arquivos", "Alterações", "Verificações" | `ExplorerTab`: `files`, `changes`, `checks` |
| Raízes da árvore de Arquivos | "Rascunhos" e uma raiz por projeto | `draftsKey`, `projectId` |
| Coluna do chat | "Conversa", "Mensagens", "Fila", "Pedido pendente", "Local da sessão" | `Conversation`, `Timeline`, `QueueCards`, `PendingDock` |
| Páginas de gestão | "Nova atividade", "Gerenciar atividade", "Atividade arquivada", "Adicionar projetos", "Configurações" | `WorkspaceForm`, `ActivityManagement`, `ProjectAdd`, `SettingsDetail` |

### 3.2 Conceitos

**Atividade.** É o nome principal: "Atividades", "Nova atividade", "Título
da atividade", "Renomear atividade", "Gerenciar atividade", "Arquivar
atividade", "Excluir atividade". Outros nomes para a mesma coisa:

- "tarefa", em "os terminais de uma tarefa" (`apps/ui/src/Home.tsx:7`) e "Dê um
  nome à tarefa" (`apps/ui/src/workspaces/WorkspaceForm.tsx:61`).
- "pasta da atividade", quando o texto fala da pasta.

A palavra "atividade" também aparece no sentido genérico: "O subagente ainda
não registrou atividade" (`apps/ui/src/chat/SubagentView.tsx:40`).

**Rascunhos.** É a raiz da árvore de Arquivos que mostra a pasta da
atividade, fora de `worktrees` (`apps/ui/src/explorer/RightSidebar.tsx:158`).
Outros nomes para o mesmo lugar: "Rascunhos da atividade" (aria), "Raiz da
atividade" (`apps/ui/src/delegations/AssignmentPanel.tsx:27`), "pasta da
atividade" e "Local da sessão", que é o cwd da sessão e coincide com essa
pasta.

**Projeto.** Há dois usos:

- **No catálogo**: "Projetos", "Adicionar projetos", "Cadastrar projetos",
  "Remover projeto" (tira o projeto do Mirai). O seletor de pastas se chama
  "Selecionar clones Git".
- **Na atividade**: "Projetos da atividade", "Acrescentar projeto",
  "Acrescentar ou remover projetos", "Confirmar inclusão", "Remover" (aria
  "Remover projeto X", que remove a worktree da atividade).

O mesmo rótulo "Remover projeto" faz duas ações diferentes, e há três verbos
para adicionar: "Adicionar", "Cadastrar" e "Acrescentar".

**Worktree e checkout.** A cópia Git do projeto dentro da atividade não tem
um nome fixo. Exemplos:

- "checkout": "Preparando o checkout deste projeto…", "Sem checkout em
  disco", "Checkout sem alterações".
- "worktree": "Limpeza de worktrees", "Worktrees removidas: N", "Nenhuma
  worktree para recolher".
- "repositórios": Home.
- Na árvore, o nome do projeto.

Estados da preparação, com o rótulo exibido:

| Valor salvo | Rótulo |
|---|---|
| `pending` | Preparando |
| `Preparando` | Preparando (sai como valor cru; falta no mapa) |
| `Pronta` | Pronta |
| `AguardaEscolha` | Aguarda escolha |
| `Falhou` | Falhou |
| `Recolhida` | (não aparece; a worktree foi limpa) |

**Branch, Referência e Ramificação.** A interface usa "Branch" nas telas
("Branch padrão", "Branch atual", "Sem branch remota") e "Referência" só em
aria-labels e erros ("Referência de X", "Referência indisponível…").
"Ramificar daqui" e "· ramificação" se referem à cópia de uma sessão, sem
relação com branch Git.

**Sessão, conversa e chat.**

- **Sessão**: "Nova sessão", "Sessão N", "Renomear/Encerrar/Retomar
  sessão", "· encerrada", "Local da sessão", Configurações > "Sessões".
- **Conversa**: "Conversa", "Conversas anteriores", "Comece a conversa",
  "Conversa do terminal" (título padrão da sessão criada por Continuar no
  chat).
- **chat**: "Mencionar no chat", "Continuar no chat".
- **Papéis**: "sessão adicional" e "sessão de origem" na interface; o README
  diz "sessão independente" e "sessão delegada".
- **Turno**: "turno", "Falha no turno", "Trabalhou por …".

**Modo de acesso.** "Modo de acesso", "Modo de acesso padrão". Valores:
"Somente leitura", "Editar na atividade" e "Acesso total". Termos ligados:
"modo de plano" e "edição mediada".

**Delegação.** Não há um nome único:

- "Atribuição": painel e botão "Encerrar atribuição".
- "tarefa delegada": Configurações e Entrega.
- "Delegar": README.
- "Delegação": só em erros do serviço.

Intenções: "Revisão" e "Edição". Estados: "Em andamento", "Aguarda decisão
de edição", "Concluída", "Encerrada", "Edição recusada". A **Entrega** devolve
o resultado: "Entrega incerta", "Conferir entrega", "Autorizar reenvio".

**Subagente.** "Subagente", "Subagentes de X", "N subagentes rodando".
Estados: Rodando, Concluído, Falhou, Sem conclusão, Interrompido. Na linha
do chat aparece como "Delegando/Delegou N tarefa(s)"
(`apps/ui/src/chat/labels.ts:16`), o que se confunde com a delegação do
Mirai.

**Agente.** "agente", "Claude" e "Claude Code" aparecem como sinônimos.
Também aparecem "Modelo" e "Uso de contexto".

**Composer, fila e cards.** "Mensagem", "Enviar", "Parar", "Fila", "N na
fila", "Fila pausada", "Enviar agora". Os cards são "Aprovação", "Plano" e
"Pergunta", com as ações "Permitir", "Permitir nesta sessão" e "Negar".
Configurações chama esses elementos de "cards".

**Terminal.** "Terminal · nome", "Novo terminal", "Abrir terminal aqui",
"Renomear/Encerrar terminal", "Terminais abertos". O nome padrão é um número
("1", "2").

**Arquivos e explorador.**

- **Aba e raízes**: aba "Arquivos"; "raiz/raízes" nomeia as raízes da árvore.
- **Menu de contexto**: Novo arquivo, Nova pasta, Recortar, Copiar, Colar,
  Renomear, Duplicar, Copiar caminho, Mencionar no chat, Revelar no
  gerenciador de arquivos, Abrir no VS Code, Excluir. O diálogo de Excluir
  diz "Mover para a lixeira".
- **Arquivo novo**: "Sem título-N".
- **Modos de exibição**: Visualizar (Markdown e HTML), Código, Imagem,
  Consulta. Consulta tem as visões "Resultado" e "Esquema" e lê a tabela
  `data`.
- **Edições não salvas**: "Não salvo", "Salvar X?", "Não salvar".

**Alterações.** O nome é usado em três escopos:

- a aba do painel;
- o grupo de arquivos fora do stage, ao lado de "Staged" e "Conflitos";
- "Alterações locais", nos dados do projeto e no diff.

Ações: Pull, Push, Commit, Stage, Unstage, Descartar. A aba de diff se chama
"Diff · arquivo".

**Verificações.** A aba se chama "Verificações", mas o conteúdo diz
"checks". Ali também aparecem os PRs, com os estados Aberto, Rascunho,
Mergeado e Fechado, e os "Comentários".

**Arquivamento.** O mesmo conceito tem quatro nomes:

- "Arquivo": trilho e seção.
- "Arquivadas": README.
- "Arquivamento": página de Configurações.
- "Arquivar" e "Desarquivar": ações.

Rótulos do prazo: "Excluir em <data>" e "Excluir após (dias)". Ao arquivar,
o painel lista as pendências: Arquivo fora da verificação do Git, Arquivo
aberto, **Rascunho**, Alteração local, Branch com commits não integrados,
Será encerrado.

**Memória.** "Memória da atividade", "Autorizar e gerar memória", "Rascunho
da memória", "Aprovar memória", "Descartar rascunho".

**Limpeza.** "Limpeza automática neste ambiente", "Ativar limpeza por
prazo", "Ver prévia da limpeza", "Preservada", "Será removida".

**Serviço e ambiente.** "Serviço desconectado", "Conectando…", "Reiniciar
serviço". "Ambiente" aparece pouco ("neste ambiente").

**Configurações.** Três páginas: Sessões, Ferramentas e Arquivamento.

### 3.3 Palavras em inglês na interface

- **Git e GitHub**: branch, checkout, worktree, diff, stage/unstage/staged,
  commit/commitar, push, pull, fetch, HEAD, merge/mergeado, PR/pull request,
  check(s), review, tag.
- **Outras**: cards, tokens, front matter, link.
- **Menu do Electron**: o submenu "Window" está em inglês
  (`apps/desktop/src/main.ts:64`).

---

## 4. Grupo 2: nomes físicos

### 4.1 Raiz das atividades e uma atividade

```
$MIRAI_WORKSPACE_ROOT            (padrão ~/mirai/workspaces, 0700)
├── <slug>/                      pasta da atividade = "Rascunhos" na interface
│   ├── .mirai-reserva           só durante a criação; contém o id da atividade
│   ├── <arquivos e pastas da pessoa>
│   ├── <qualquer>/.mirai-write-<uuid>   temporário de escrita atômica
│   └── worktrees/               nome reservado; oculto no explorador
│       └── <slug-projeto|repo>-<uuid-worktree>/   worktree Git, branch mirai/<uuid>
│           ├── .git             arquivo que aponta para o clone
│           ├── mirai.json       opcional, vem do repositório
│           └── <dir>/.mirai-copy-<uuid>   temporário da cópia do mirai.json
├── <slug>-2/                    sufixo quando o slug já existe
├── workspace/                   slug quando o título não tem letras ou números
└── .mirai-excluir-<uuid>/       só durante a exclusão de uma atividade
```

Regras dos nomes:

- **Slug da atividade** (`apps/service/src/workspaces/folder.ts:9`): remove
  acentos, passa para minúsculas e troca cada sequência fora de `a-z0-9` por
  `-`. Usa no máximo 64 caracteres e, se sobrar vazio, vira `workspace`.
- **Renomear a atividade** não muda a pasta: o título muda, o slug fica.
- **Slug da worktree** (`apps/service/src/worktrees/checkout.ts:6`): aplica a
  mesma normalização ao nome do projeto, corta em 48 caracteres sem limpar
  hífens finais, usa `repo` se ficar vazio e acrescenta `-<uuid>`.
- **Nome reservado**: criar `worktrees` na raiz da atividade falha com "Nome
  reservado para os projetos da atividade"
  (`packages/contracts/src/files.ts:6`).

### 4.2 Dados do serviço

```
<userData>/service/              0700
├── registry.sqlite              só trava entre processos (vazio)
├── mirai.sqlite (+ -wal, -shm)  log de eventos e todas as tabelas
├── endpoint.json                {path, token, version} do socket
├── endpoint.<token>.json        temporário
└── attachments/<uuid>           imagens anexadas no chat (sem extensão)

$TMPDIR
├── mirai-<uuid>.sock            socket do serviço; um novo a cada início
└── mirai-memory-XXXXXX/         pasta de trabalho da geração de memória
```

`<userData>` depende de como o app roda:

| Execução | userData |
|---|---|
| Instalado (.deb) | `~/.config/Mirai` (com M maiúsculo, de `productName`) |
| Desenvolvimento (`npm start`) | `~/.config/mirai` (do `name` do `package.json`) |
| Serviço iniciado à mão, sem diretório | `~/.mirai/<sha256(ambiente)[:24]>` (o app não usa) |

As duas primeiras usam bancos diferentes, mas a mesma raiz
`~/mirai/workspaces`.

Chaves no localStorage da janela:

| Chave | Conteúdo |
|---|---|
| `mirai.draft.<escopo da conversa>` | texto do composer |
| `mirai.explorer.<activityId>` | estado do explorador |
| `mirai.explorer.width` | largura do explorador |
| `mirai.sidebar.width` | largura da barra lateral |
| `mirai.sessionDefaults.v1` | padrões de novas sessões |

### 4.3 Git nos clones da pessoa

| Nome | O que é |
|---|---|
| `refs/heads/mirai/<uuid-worktree>` | branch de cada projeto em cada atividade, criada no clone. Não é apagada depois. |
| `origin/mirai/<uuid-worktree>` | a mesma branch, quando a pessoa faz Push |
| `refs/mirai/preparation/<uuid-worktree>` | ref temporária do commit base durante a preparação |
| `<clone>/.git/worktrees/<slug>-<uuid>/` | pasta de controle da worktree, criada pelo Git |

### 4.4 Manifesto `mirai.json`

O arquivo fica na raiz do repositório e o Mirai o lê na worktree nova. A
única chave lida é esta:

```json
{ "worktree": { "copyFromLocalClone": [".env", "config/local.json"] } }
```

Cada caminho é copiado do clone local para a worktree. Os registros ficam na
tabela `worktree_copies`. O README ainda não documenta o arquivo.

### 4.5 Claude Code

| Caminho | O que é |
|---|---|
| `~/.claude/projects/<cwd com não alfanuméricos trocados por ->/<threadId>.jsonl` | transcript de cada sessão. Exemplo: `-home-…-mirai-workspaces-teste` |
| `~/.claude/file-history/<threadId>/` | cópias de arquivos para Voltar até aqui |
| `~/.claude/settings.json`, `<cwd>/.claude/…`, `CLAUDE.md` | configuração lida em toda sessão |
| `mcp__mirai__mirai_*` | ferramentas do servidor MCP `mirai`: `mirai_file`, `mirai_delegate`, `mirai_worktrees`, `mirai_ask`, `mirai_forward`, `mirai_questions`, `mirai_history`, `mirai_result` |

### 4.6 Aplicativo instalado

| Caminho | O que é |
|---|---|
| `/opt/mirai/Mirai` | executável Electron |
| `/opt/mirai/resources/app/` | janela (`desktop/`, `ui/`) |
| `/opt/mirai/resources/service/main.cjs` | serviço; imprime `mirai-service <versão>` |
| `/opt/mirai/resources/runtimes/linux-x64/bin/node` | Node embutido |
| `/usr/bin/mirai` | link para `/opt/mirai/Mirai` |
| `/usr/share/applications/dev.mirai.desktop` | atalho do menu (sem ícone) |
| `dist/installers/Mirai-<versão>-linux-x64.deb` | instalador gerado |

### 4.7 Variáveis de ambiente

| Variável | Efeito |
|---|---|
| `MIRAI_WORKSPACE_ROOT` | raiz das atividades |
| `MIRAI_CLAUDE_PATH` | executável do Claude |
| `MIRAI_VSCODE_PATH` | executável do VS Code |
| `CLAUDE_CONFIG_DIR` | pasta do Claude Code (transcripts, settings) |

---

## 5. Grupo 3: nomes no código

### 5.1 Banco (`mirai.sqlite`)

| Tabela | Conceito | Observação |
|---|---|---|
| `environment` | ambiente | uma linha |
| `operations` | resultado de cada comando (idempotência) | |
| `events` | log único de eventos | |
| `projects` | projeto cadastrado | `reference` = branch padrão |
| `workspaces` | **atividade** | `root` = raiz das atividades; `path` = pasta da atividade |
| `inclusions` | projeto escolhido na atividade | guarda o estado da preparação |
| `worktrees` | worktree | `branch`, `path`, `commit_id`, `local_commit`, `error` |
| `worktree_copies` | cópias do `mirai.json` | |
| `workspace_tabs` | abas da atividade | |
| `navigation` | última atividade aberta | |
| `file_drafts` | edição não salva de arquivo | "rascunho" |
| `chat_sessions` | sessão | `workspace`, `role`, `delegation`, `thread_id`, `accessMode` (camelCase) |
| `chat_outputs`, `chat_attachments`, `chat_queue` | saídas, imagens, fila | |
| `chat_deliveries` | entrega | id = id da delegação |
| `previous_conversations`, `history_consent` | conversas anteriores | |
| `pending_questions` | perguntas de delegação | |
| `assignments` | **delegação** | id = `delegationId` |
| `write_reservations`, `edit_conflicts`, `edit_authorizations` | escrita das delegações | a coluna `job` é a delegação; `tree` é a worktree |
| `tool_policy` | ferramentas liberadas por modo | |
| `archived_workspaces`, `deleted_workspaces`, `retired_operations` | arquivamento e exclusão | |
| `workspace_ownership`, `workspace_deletions`, `deleted_checkouts` | exclusão do disco | sem sufixo `_id`; `tree` = worktree |
| `activity_memory` | memória | única tabela com prefixo `activity_`; coluna `draft` |
| `cleanup_jobs`, `cleanup_policy` | limpeza de worktrees | |

A coluna que aponta para a atividade aparece com três nomes: `workspace_id`,
`workspace` e, em `cleanup_jobs`, também `workspace`. As outras colunas de
referência também variam: `session` e `session_id`, `project` e
`project_id`, `tree` e `worktree_id`.

Valores guardados, que misturam idiomas e grafias:

| Campo | Valores |
|---|---|
| `inclusions.state` | `pending` / `Preparando` / `Pronta` / `AguardaEscolha` / `Falhou` / `Recolhida` |
| `chat_sessions.role` | `independent` / `additional` / `branch` (antes `principal`) |
| modo de acesso | `read-only` / `workspace-write` / `full-access` |
| `assignments.intent` / `.state` | `read`, `edit` / `active`, `blocked`, `completed`, `cancelled`, `declined` |
| `chat_deliveries.state` | `queued`, `sending`, `delivered`, `uncertain` |
| `cleanup_jobs.state` | `queued`, `removing`, `preserved`, `done` |
| `activity_memory.state` | `none`, `generating`, `review`, `failed`, `approved`, `dismissed` |

### 5.2 Protocolo

**Chaves do `Target`** (`packages/contracts/src/protocol.ts:14`):
`environmentId`, `workspaceId` (atividade), `sessionId`, `conversationId`,
`turnId`, `delegationId`, `projectId`, `worktreeId`.

**Comandos por namespace** (`apps/service/src/commands.ts`):

| Namespace | Ações |
|---|---|
| `workspace.*` | create, rename, list, preview, projects, addProjects, archive, restore, delete |
| `worktree.*` | diff, retry, useLocal, remove |
| `cleanup.*` | policy, setPolicy, preview, confirm |
| `archive.*` | state, preview |
| `memory.*` | read, generate, approve, dismiss |
| `session.*` | create, rename, end, resume, setAccessMode |
| `chat.*` | send, answer, stop, respond, rewind, fork, adopt, allowHistory, reconnect, output, attachment, models, commands, setModel, queue.remove/edit/resume/sendNow |
| `assignment.*` | start, end, promote, decide, forward |
| `delivery.*` | decide |
| `draft.*` | read, list, put, save |
| `files.*` | list, read, readBinary, create, save, mkdir, rename, move, duplicate, copy, trash, reveal, watch, hold, release, resolveLink |
| `terminal.*` | create, rename, list, open, write, resize, read, close, languages, submitReview |
| `git.*` / `github.*` | status, stage, unstage, discard, commit, pull, push / pr |
| `tabs.*`, `navigation.*` | read, save / select, read |
| `catalog.*`, `project.*` | list / branches, details, pulls, fetch, pull, editor, save, remove |
| `tools.*` | policy, setPolicy |
| `data.*`, `editor.*` | query / open (VS Code) |
| `system.*`, `events.*`, `desktop.*` | info / read / environments |

**Eventos por namespace:**

| Namespace | Eventos |
|---|---|
| `workspace.*` | created, renamed, archived, restored, deleted |
| `worktree.*` | started, updated, checkout, removed, preserved |
| `session.*` | opened, renamed, ended, resumed, reset, scope, accessMode |
| `chat.*` | item, task, message, failed, model, request, question, answered, rewound |
| `turn.*`, `thread.*`, `queue.*` | started, completed / compacted / updated |
| `provider.*` | disconnected, reconnecting, reconnected, intervention |
| `assignment.*` | updated, failed, conflict, authorized |
| `delivery.*` | queued, sending, delivered, uncertain, blocked |
| outros | `history.allowed`, `navigation.selected`, `memory.updated`, `cleanup.policy`, `tools.policy`, `terminal.created`, `terminal.renamed`, `service.started` |

### 5.3 Tipos e funções principais por conceito

| Conceito | Serviço | Contratos e UI |
|---|---|---|
| Atividade | `createWorkspace`, `renameWorkspace`, `listWorkspaces`, `workspaceRoot`, `activityFolder`, `activityFiles`, `selectActivity`, `deleteWorkspace`, `archiveWorkspace`, `restoreWorkspace`, `removeActivityDisk`, `disconnectWorkspace` | `Activity`, `projectActivities`, `WorkspaceForm`, `RenameActivity`, `ActivityManagement`, `ActivityArchive`, `WorkspaceTabs`, `WorkspaceTab`, prop `activity` (às vezes `Target`, às vezes `Activity`), `scope` |
| Rascunhos | `areaOf` com `project:false`, `resolveInside` | `draftsKey`, `activityRoot` |
| Projeto | `initCatalog`, `catalog`, `cloneBranches`, `projectDetails`, `saveProject`, `removeProject` | `Project`, `useCatalog`, `ProjectPicker`, `ProjectList`, `ProjectDetail`, `ProjectAdd`, `CloneForm` |
| Projeto na atividade | `insertSelection`, `listWorkspaceProjects`, `addProjects` | `WorkspaceProject`, `useWorkspaceProjects`, `Selection` |
| Worktree | `prepare`, `startPending`, `retryPreparation`, `checkoutLocation`, `createCheckout`, `readyCheckout`, `checkoutDiff`, `checkoutGit`, `readyTrees`, `removeTrees`, `Candidate` | `checkoutTarget`, `PendingRoot`, `projectState`, `CheckoutTool`, `Tools` |
| Sessão | classe `Chats` (em `sessions/delegate.ts`), `ChatSession`, `createIndependent`, `createAdditional`, `createBranch`, `changeSession`, `fork`, `rewind`, `adopt` | `Session`, `sessionKey`, `projectSessions` (em `navigation.ts`), `SessionRow`, `SessionLink` (em `delegations/AssignmentPanel.tsx`) |
| Delegação | `startAssignment`, `completeAssignment`, `scopedAssignment`, `Deliveries` | `AssignmentPanel`, `AssignmentSummary`, `DeliveryReview` |
| Subagente | `ChatTask` | `SubagentTask`, `latestTasks`, `SubagentView`, `SessionSubagents`, `SubagentStrip` |
| Terminal | `terminal`, `interface Session` (o PTY) | `Terminals`, `TerminalView`, `ContinueInChat` |
| Edição não salva | `fileDraft`, `listDrafts` | `editorDrafts.ts`: `writeDraft`, `saveDraft`, `useUnsaved`, `draftKey` |
| Ambiente | `Store.environmentId`; pasta `environment/` com ferramentas do sistema | `Environment`, `ServiceEnvironment`, `useEnvironments` |

### 5.4 Pastas do código e o que elas guardam

| Pasta | Nome sugere | Guarda de fato |
|---|---|---|
| `apps/service/src/workspaces/` | workspaces | criação de atividade, nome da pasta e abas |
| `apps/service/src/worktrees/` | worktrees | preparação, checkout, diff e `mirai.json` |
| `apps/service/src/sessions/delegate.ts` | delegação | a classe `Chats`, todo o motor de sessões |
| `apps/service/src/sessions/lifecycle.ts` | ciclo de vida | renomear, encerrar e retomar sessão (outro `lifecycle/` existe ao lado) |
| `apps/service/src/sessions/restore.ts` | restauração | navegação, conversas anteriores, `/clear` |
| `apps/service/src/lifecycle/` | ciclo de vida | arquivamento, memória, exclusão, limpeza de worktrees |
| `apps/service/src/environment/` | ambiente | programas do sistema (git, gh, gio, VS Code), PTYs |
| `apps/service/src/delegations/` | delegações | `assignments`, perguntas, reserva de escrita |
| `apps/ui/src/workspaces/` | workspaces | formulário de atividade e gestão da atividade |
| `apps/ui/src/worktrees/` | worktrees | terminais, aba de diff/terminal e o hook de projetos |
| `apps/ui/src/worktrees/ProjectRow.tsx` | linha de projeto | só o hook `useWorkspaceProjects` |
| `apps/ui/src/navigation.ts` | navegação | projeção de eventos em `Session` |
| `apps/ui/src/explorer/RightSidebar.tsx` | barra direita | o Explorador |
| `apps/ui/src/chat/rows/Activity.tsx` | atividade | linhas "Pensando" e "Trabalhando" |
| `apps/ui/src/ActivityItemRow.tsx` | item de atividade | linha de sessão ou terminal na lista |
| `apps/ui/src/delegations/AssignmentPanel.tsx` | delegação | painel de delegação e `SessionLink` de toda sessão |

### 5.5 Classes CSS e ids com conceito

- `workspace` significa atividade: `.workspace-bar`, `.workspace-tabs`,
  `.active-workspace`, `#workspace-navigation`, `#workspace-explorer`,
  `#workspace-main`.
- `activity` significa atividade (`.nav-activity`, `.activity-management`),
  mas `.activity-rail` é o trilho de seções.
- `.draft` só aparece para PR em rascunho.
- `.tree-*` é a árvore de arquivos, não a worktree.

### 5.6 Vocabulário em `.specs/`

As specs acrescentam sinônimos que o código não usa:

- "sessão principal" para `independent`;
- "playground" para Rascunhos;
- "Sidebar direita" para o Explorador;
- "escopo" para a atividade ou um projeto;
- "Limitado pelo modo da principal", texto que hoje diz "sessão de origem".

---

## 6. Análise

Os problemas aparecem em ordem de impacto. Cada um traz exemplos dos três
grupos.

### 6.1 Uma palavra para vários conceitos (colisões)

Estas colisões mais confundem quem usa e quem mantém o código.

| Palavra | Significados | Impacto |
|---|---|---|
| **Rascunho / draft** | 1) raiz Rascunhos (área fora do Git); 2) edição não salva de arquivo (`file_drafts`, pendência "Rascunho" no arquivamento); 3) rascunho da memória; 4) PR em rascunho; 5) texto do composer (`mirai.draft.*`); 6) texto do campo de renomear | Alto. A pendência "Rascunho" ao arquivar parece falar de um arquivo em Rascunhos. No código, `draftsKey` (a raiz) e `file_drafts` (não salvo) estão no mesmo explorador. Há duas funções `draftKey` com sentidos diferentes. |
| **Arquivo** | seção de atividades arquivadas e arquivo (file) | Alto. O trilho tem "Arquivo" e o painel tem "Arquivos", lado a lado. |
| **Tarefa / task** | atividade (Home, formulário), delegação ("tarefa delegada"), subagente ("Delegou 1 tarefa", `chat.task`), "Tarefa em uso" e lista de tarefas do Markdown | Alto. Um termo que parece central não tem dono. |
| **branch** | branch Git e papel de sessão `branch` (ramificação) | Médio. `ArchiveIssue 'branch'` e role `'branch'` convivem no mesmo serviço. |
| **Delegar** | delegação do Mirai (`mirai_delegate`) e subagente do Claude ("Delegando…") | Médio. A linha do chat sugere a função errada. |
| **Session** | sessão do Mirai, PTY do terminal (`interface Session`), sessão do Claude SDK (`sessionId` = nosso `thread_id`) e `session` do Electron | Médio, só no código. |
| **environment** | o serviço/host (`environmentId`) e a pasta `environment/` com ferramentas do sistema | Médio, só no código. |
| **root** | `workspaces.root` (pai de todas as atividades), `Candidate.root` (a própria atividade), raízes do explorador e `'root-'+id` | Médio. |
| **tree** | worktree (`tree`, `trees`, `removeTrees`) e árvore de arquivos (`FileTree`, `.tree-root`) | Médio. |
| **Alterações** | a aba, o grupo fora do stage e "alterações locais" | Baixo. |
| **Verificação** | aba de checks, inspeção do arquivamento ("Verificação indisponível") e Git assume-unchanged | Baixo. |
| **Revisão** | intenção de delegação, "Revisar no terminal", memória em revisão e número de revisão | Baixo. |
| **restore** | desarquivar (`workspace.restore`), arquivo `sessions/restore.ts` (navegação) e `restoreFiles` (voltar) | Baixo, só no código. |
| **tools** | ferramentas do Claude (`tools.*`), `worktrees/Tools.tsx` (diff e terminal), `nativeTools` e `projectTools` | Baixo, só no código. |
| **editor** | VS Code (`editor.open`) e Monaco interno (`editorId`, `editorDrafts`) | Baixo, só no código. |
| **Activity** | atividade e `chat/rows/Activity.tsx` (pensando/trabalhando) | Baixo, só no código. |

### 6.2 Um conceito com vários nomes (sinônimos)

| Conceito | Nomes em uso |
|---|---|
| Atividade | atividade, tarefa, workspace, activity, playground (specs) |
| Raiz das atividades | workspace (fala da pessoa), `workspaceRoot`, `workspaces.root`, `MIRAI_WORKSPACE_ROOT`, sem nome na interface |
| Área fora do Git | Rascunhos, pasta da atividade, Raiz da atividade, Local da sessão, playground, `draftsKey`, `activityRoot`, `area.base` |
| Cópia Git do projeto | projeto, checkout, worktree, repositório, tree, inclusion (parcial), Candidate |
| Projeto | projeto, clone, repositório, catálogo |
| Delegação | atribuição, tarefa delegada, delegação, assignment, delegation, job, additional |
| Sessão delegada | sessão adicional, sessão delegada, `additional` |
| Sessão comum | sessão, sessão independente, sessão principal, `independent`, `principal` (legado) |
| Agente | agente, Claude, Claude Code |
| Painel direito | Explorador, Painel da atividade, Sidebar direita, `RightSidebar`, `explorer` |
| Arquivamento | Arquivo, Arquivadas, Arquivamento |
| Adicionar projeto | Adicionar, Cadastrar, Acrescentar |
| Apagar | Excluir, Remover, Mover para a lixeira, Descartar, Recolher, Limpar, Encerrar |
| Tentar de novo | "Tentar novamente", "Tentar de novo" |

### 6.3 O mesmo conceito, nomeado diferente por camada

O caso principal é a **atividade**: a interface diz "atividade" e o código
diz `workspace` em quase toda a pilha:

- tabela `workspaces`;
- `workspaceId`;
- comandos e eventos `workspace.*`;
- pastas `workspaces/`;
- `WorkspaceForm`, `WorkspaceTabs`;
- CSS `.workspace-*`;
- modo `workspace-write`;
- pasta física `~/mirai/workspaces`.

O código também usa `activity`, mas sem regra (`activityFolder`,
`activity_memory`, `Activity`, `ActivityManagement`). Quem lê precisa saber
de antemão que as duas palavras são a mesma coisa.

Para piorar, quando a pessoa diz "workspace" ela pensa na **raiz física**
que contém as atividades, e não na atividade. Hoje "workspace" tem três
leituras: a raiz física (pessoa), a atividade (código) e o espaço de trabalho
genérico (texto para o agente: "Mirai workspace API").

### 6.4 Mistura de idiomas

- **Valores guardados**: `pending` convive com `Preparando`, `Pronta`,
  `AguardaEscolha`, `Falhou` e `Recolhida`. Os outros estados do sistema
  estão em inglês minúsculo.
- **Arquivos temporários**: `.mirai-reserva` e `.mirai-excluir-*` estão em
  português; `.mirai-write-*` e `.mirai-copy-*`, em inglês.
- **Interface**: termos de Git em inglês ("Staged", "Stage de tudo"),
  "checks" dentro de "Verificações" e o menu "Window".
- **Texto para o agente**: ferramentas e instruções MCP estão em inglês. Está
  certo, mas usa "workspace" para atividade, e o agente pode repetir a
  palavra para a pessoa.

### 6.5 Inconsistência de forma

- **Colunas de referência**: `workspace_id` e `workspace`, `session_id` e
  `session`, `project_id` e `project`, `worktree_id` e `tree`; a coluna
  `accessMode` está em camelCase.
- **Comandos e eventos**:
  - `workspace.archive` vira `workspace.archived`, mas
    `tools.setPolicy` vira `tools.policy`.
  - `session.setAccessMode` emite `session.accessMode`, enquanto
    `chat.setModel` emite `chat.model`.
  - `chat.allowHistory`, `chat.reconnect` e `chat.adopt` mudam a sessão,
    não a conversa.
- **Catálogo**: `catalog.list` devolve `projects`, e `workspace.projects`
  devolve outra estrutura.
- **Pastas que não descrevem o conteúdo**: `sessions/delegate.ts` guarda
  `Chats`; `ui/worktrees/` guarda terminais; `navigation.ts` faz projeção de
  sessões. Ver 5.4.
- **Maiúsculas no nome do app**: `Mirai` e `mirai` em userData, binário,
  pacote e `dev.mirai.desktop`.

### 6.6 Nomes que a pessoa não vê, mas encontra

- **Branches**: o nome `mirai/<uuid>` aparece no explorador, nos PRs e no
  remoto. Ele não diz a que atividade a branch pertence.
- **Pastas de worktree**: `<projeto>-<uuid>` aparece em transcripts, no
  terminal e no `@` do chat.
- **Pasta da atividade**: o slug é congelado na criação, então uma atividade
  renomeada mantém a pasta e o transcript com o nome antigo.

---

## 7. Proposta de vocabulário

Esta é a proposta para a fase 2. Ela parte de três regras:

1. **Um conceito, um nome por camada**, com tradução fixa entre camadas:
   português na interface e inglês no código e no disco.
2. **Nenhuma palavra com dois donos**, dentro de uma camada ou entre camadas.
3. **O código usa a tradução direta do nome da interface**, para que
   "atividade" seja `activity` em todo lugar.

A decisão AD-003 (sem compatibilidade com dados antigos) deixa as
renomeações baratas: banco, eventos e pastas podem mudar sem migração.

### 7.1 Glossário proposto

| Conceito | Interface | Código | Físico |
|---|---|---|---|
| Raiz das atividades | "Pasta das atividades" (Configurações, quando existir) | `activitiesRoot` | `~/mirai/activities`, `MIRAI_ACTIVITIES_ROOT` (ver decisão D1) |
| Atividade | Atividade | `activity`, `activityId`, `activity.*`, tabela `activities` | `<raiz>/<slug>` |
| Área fora do Git | Rascunhos | `scratch` (`scratchKey`, `scratchRoot`) | a própria pasta da atividade |
| Projeto cadastrado | Projeto | `project`, `project.list` (no lugar de `catalog.list`) | caminho do clone |
| Projeto na atividade | nome do projeto; "projetos da atividade" | `activityProject` (une `inclusions` e `worktrees`) | — |
| Cópia Git do projeto | Worktree (ver D3) | `worktree`, `worktreeId`; nada de `checkout`, `tree` ou `Candidate` | `<atividade>/worktrees/<slug>-<id>` |
| Sessão | Sessão | `session` | — |
| Conversa | Conversa | `conversation` | — |
| Id da sessão no Claude | — | `claudeSessionId` (no lugar de `thread_id`) | — |
| Sessão comum | Sessão | role `independent` | — |
| Sessão delegada | Sessão delegada | role `delegated` (no lugar de `additional`) | — |
| Ramificação | Ramificação | role `fork` (no lugar de `branch`) | — |
| Delegação | Delegação (verbo Delegar) | `delegation`, `delegationId`, `delegation.*`, tabela `delegations` | — |
| Entrega | Entrega do resultado | `delivery` | — |
| Subagente do Claude | Subagente | `subagent` (no lugar de `task`, `chat.task`, `ChatTask`) | — |
| Terminal | Terminal | `terminal`; o PTY vira `TerminalProcess` | — |
| Edição não salva | "Não salvo", "alterações não salvas" | `unsaved` (`unsaved_files`, `unsaved.*`) | — |
| Texto do composer | — | `composerDraft` | `mirai.composer.<conversationId>` |
| Memória | Memória; "proposta de memória" antes de aprovar | `memory`, coluna `proposal` | — |
| PR em rascunho | "Rascunho" (termo do GitHub) | `draft` só aqui | — |
| Painel direito | Explorador | `Explorer` (no lugar de `RightSidebar`) | — |
| Arquivamento | Arquivadas (seção), Arquivar, Desarquivar | `archive`, `activity.unarchive` (no lugar de `workspace.restore`) | — |
| Limpeza de worktrees | Limpeza de worktrees | `cleanup`; estado `cleaned` (no lugar de `Recolhida`) | — |
| Serviço | Serviço | `service`, `serviceId` (ver D6) | `<userData>/service` |
| Programas do sistema | — | pasta `native/` (no lugar de `environment/`) | — |
| Agente | "o agente" na interface; "Claude Code" só quando importa o produto | `agent`, `provider` | — |

### 7.2 Verbos de remoção

Cada verbo fica com um significado só:

| Verbo | Significado | Exemplos |
|---|---|---|
| Excluir | apaga para sempre | atividade |
| Mover para a lixeira | apaga com volta pelo sistema | arquivos do explorador; o menu também passa a dizer isso |
| Remover | tira de uma lista sem apagar dados da pessoa | projeto do Mirai, projeto da atividade |
| Arquivar / Desarquivar | guarda e devolve | atividade |
| Encerrar | para um processo ou fluxo | sessão, terminal, delegação |
| Descartar | joga fora alterações | Git, edição não salva, proposta de memória |
| Limpar | apaga o que o Mirai criou | worktrees de atividades arquivadas |

Os verbos para adicionar projeto também se unificam: **Adicionar** no
catálogo e na atividade. "Cadastrar" e "Acrescentar" saem.

### 7.3 Valores e nomes físicos

- **Estados em inglês minúsculo**, com rótulo na interface:
  `pending`, `preparing`, `ready`, `awaiting-choice`, `failed`, `cleaned`.
- **Arquivos temporários em inglês**: `.mirai-creating`, `.mirai-deleting-<id>`,
  `.mirai-write-*`, `.mirai-copy-*`.
- **Colunas de referência com sufixo `_id`**: `activity_id`, `session_id`,
  `project_id`, `worktree_id`.
- **Branch legível** (D5): `mirai/<slug-da-atividade>-<id-curto>`, em vez de
  `mirai/<uuid>`.

### 7.4 Pastas do código

| Hoje | Proposta |
|---|---|
| `apps/service/src/workspaces/` | `apps/service/src/activities/` |
| `apps/service/src/sessions/delegate.ts` | `apps/service/src/sessions/chats.ts` (ou `sessions.ts`) |
| `apps/service/src/sessions/lifecycle.ts` | `apps/service/src/sessions/end.ts` |
| `apps/service/src/sessions/restore.ts` | `apps/service/src/sessions/history.ts` e `navigation.ts` |
| `apps/service/src/environment/` | `apps/service/src/native/` |
| `apps/service/src/delegations/` | mantém; renomeia `assign.ts` e o vocabulário interno para `delegation` |
| `apps/ui/src/workspaces/` | `apps/ui/src/activities/` |
| `apps/ui/src/worktrees/` | `apps/ui/src/terminals/` (terminais) e `apps/ui/src/diff/` (aba de diff) |
| `apps/ui/src/worktrees/ProjectRow.tsx` | `apps/ui/src/activities/useActivityProjects.ts` |
| `apps/ui/src/navigation.ts` | `apps/ui/src/sessions/projection.ts` |
| `apps/ui/src/explorer/RightSidebar.tsx` | `apps/ui/src/explorer/Explorer.tsx` |
| `apps/ui/src/chat/rows/Activity.tsx` | `apps/ui/src/chat/rows/Progress.tsx` |
| `apps/ui/src/ActivityItemRow.tsx` | `apps/ui/src/sessions/ItemRow.tsx` |
| `apps/ui/src/delegations/AssignmentPanel.tsx` | `DelegationPanel.tsx`; `SessionLink` vai para `sessions/` |

### 7.5 Ordem sugerida

1. **Colisões visíveis na interface**, que só mexem em texto: Rascunho,
   Arquivo/Arquivadas, tarefa, "Delegando" do subagente, verbos de remoção e
   "Remover projeto".
2. **Atividade de ponta a ponta**: `workspace` → `activity` no banco,
   protocolo, eventos, pastas, CSS e modo de acesso. É a mudança maior e
   destrava o resto.
3. **Worktree, delegação e papéis de sessão** no código.
4. **Valores guardados e nomes físicos**: estados, temporários, colunas,
   branch e raiz.
5. **Atualizar README e specs** com o glossário final.

---

## 8. Decisões em aberto para a fase 2

| # | Pergunta | Opções |
|---|---|---|
| D1 | Como se chama a raiz física das atividades? | a) `~/mirai/activities` e `MIRAI_ACTIVITIES_ROOT` (recomendado: segue a regra 3); b) manter "workspace" como nome **só da raiz** (`~/mirai/workspace`), e tirar a palavra de todo o resto |
| D2 | Qual nome fica para a área fora do Git? | a) Rascunhos na interface e `scratch` no código, tirando "rascunho" dos outros usos (recomendado); b) "Pasta da atividade"; c) outro nome, como "Área livre" |
| D3 | A interface mostra a palavra "worktree"? | a) sim, "worktree" em todo texto técnico, sem "checkout" (recomendado: o público usa Git); b) "cópia do projeto" na interface e `worktree` no código |
| D4 | Delegação ou Atribuição? | a) Delegação, que já é o nome do código (`delegationId`), do README e da ferramenta (recomendado); b) Atribuição |
| D5 | O nome da branch criada pelo Mirai | a) `mirai/<slug-da-atividade>-<id-curto>` (recomendado); b) manter `mirai/<uuid>` |
| D6 | "Ambiente" continua como conceito? | a) chamar de **serviço**, porque só existe um (recomendado agora); b) manter "ambiente" pensando em vários hosts no futuro (remoto, contêiner) |
| D7 | Verificações ou Checks? | a) "Verificações" na aba e no conteúdo (recomendado); b) "Checks" nos dois |
| D8 | Termos Git na interface em inglês ou português? | a) manter os termos do Git (stage, commit, push), como o VS Code em português (recomendado); b) traduzir |
| D9 | O slug da pasta acompanha a renomeação da atividade? | a) não, e a pasta continua com o nome de criação (hoje); b) renomear a pasta, o que invalida transcripts e caminhos já citados |

---

## 9. Achados colaterais

O levantamento encontrou problemas fora do escopo de nomes. Eles ficam
registrados aqui para triagem. Os marcados com "a confirmar" foram
deduzidos da leitura do código, sem teste.

- **`textField`** monta "<rótulo> inválido" também para substantivos
  femininos: "Referência inválido", "Atividade inválido"
  (`apps/service/src/sessions/delegate.ts:27`).
- **O mapa de estados da interface** não tem `Preparando` nem `Recolhida`;
  `Preparando` só aparece certo por acaso
  (`apps/ui/src/explorer/RightSidebar.tsx:267`).
- **`provider.restored`** é lido pela interface, mas o serviço nunca o emite
  (`apps/ui/src/navigation.ts:64`).
- **O README** diz "escolha o ambiente" em Nova atividade, mas o formulário
  não tem esse campo. O README também chama a seção de "Arquivadas", e a
  interface diz "Arquivo".
- **Um texto do serviço** cita "formulário de criação da sessão", que não
  existe.
- **As branches `mirai/<uuid>`** nunca são apagadas dos clones.
- **Os sockets `/tmp/mirai-<uuid>.sock`** ficam para trás quando o serviço
  morre.
- **Excluir uma atividade** pode não apagar anexos, saídas e fila
  (`attachments/`, `chat_attachments`, `chat_outputs`, `chat_queue`), e as
  chaves de foreign key podem impedir a exclusão das sessões. A confirmar.
- **As chaves de localStorage** por atividade e por conversa não são
  removidas quando a atividade é excluída.
- **A prévia do caminho** (`workspace.preview`) pode divergir da pasta final,
  porque não consulta o banco.
- **O slug da worktree** pode terminar em `--<uuid>`, porque o corte em 48
  caracteres não remove o hífen final.
- **O `.desktop`** não tem ícone nem `StartupWMClass`.
