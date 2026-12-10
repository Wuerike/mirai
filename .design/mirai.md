# Mirai — workspaces locais para trabalho em vários repositórios

| | |
|---|---|
| **Status** | Construção e ordem dos marcos confirmadas pela pessoa responsável pelo produto em 10 de dezembro de 2026. |
| **Pronto para planejar?** | 3 fatias claras, 1 prova técnica pronta para especificar e 2 fatias de integração dependentes da prova. |
| **Revisão** | A pessoa responsável pelo produto acompanha a demonstração das duas conversas e valida o fluxo completo na primeira atividade real no WSL. |

## Resumo

O Mirai organiza o trabalho local por atividade. Uma investigação pode começar com uma nota, incorporar três repositórios e terminar em um CSV. Um hotfix pode usar um desses mesmos repositórios em paralelo.

1. Cada atividade ganha uma pasta própria para arquivos, worktrees e conversas. Reabrir o workspace devolve a pessoa ao lugar onde estava trabalhando.
2. A conversa principal pode distribuir tarefas entre sessões Codex. Cada conversa tem um chat próprio que a pessoa pode abrir, acompanhar e responder.
3. Conversas globais podem criar workspaces e entregar o contexto inicial à principal. A coordenação cotidiana acontece dentro do workspace.

**O erro mais caro** seria encaminhar uma instrução ao chat ou à worktree da atividade errada. A primeira prova exercita o destino das mensagens. A segunda exercita o isolamento entre duas atividades com um repo em comum.

## Contexto e problema

**Estágio.** O Mirai está em fase de desenho. A primeira evidência de valor virá de uma atividade real, depois da construção.

**Cenário de uso.** Uma pessoa trabalha em dez repos. Uma mudança envolve os repos 1 a 5, outra envolve os repos 3 a 7, e os repos 8 a 10 têm atividades individuais. No meio delas, pode abrir uma investigação sobre qualquer repo ou conjunto e produzir apenas notas Markdown, scripts, CSVs ou JSONs. Ela precisa poder voltar a cada atividade com seus arquivos, conversas e alterações locais, inclusive quando a investigação termina sem commit ou PR.

**Por que começar pelo chat.** Cadastrar um clone e abrir o VS Code resolve parte da navegação. A promessa de paralelizar trabalho depende de conseguir falar diretamente com uma sessão delegada e levar a resposta à principal. Descobrir uma limitação nesse ponto depois de construir toda a interface aumentaria o retrabalho.

## Como saberemos que funcionou

| Momento | Resultado esperado | Como verificar |
|---|---|---|
| Primeira prova técnica | Uma principal delega a uma segunda sessão. A pessoa responde no chat da segunda e vê o resultado na primeira. | Executar uma tarefa curta com uma pergunta intermediária. Conferir o destino da resposta e o vínculo entre pedido e resultado. |
| Primeiro workspace funcional | Duas atividades usam o mesmo repo com alterações locais independentes. | Abrir cada worktree pelo Mirai no VS Code, conferir caminhos e diffs e rodar a aplicação com a configuração copiada. Verificar a branch e os arquivos do clone original. |
| Primeira atividade real no WSL | Um pedido feito na global chega à principal com contexto suficiente para delegar trabalho em três apps. | A pessoa acompanha os três chats, responde diretamente a um deles e encontra os resultados na principal. Ao provocar sobreposição de escrita, verifica quem autorizou a segunda edição. |

## Escopo

**Primeiro marco de produto.** Interface no Windows com execução no WSL, cadastro de projetos, grupos reutilizáveis, pastas de atividade, preparação das worktrees, terminal, abertura no VS Code, chat Codex, criação pela global e delegação pela principal. A sidebar dá acesso aos workspaces, arquivos, worktrees, diffs e sessões. A conversa selecionada aparece em um chat próprio na área central. O terminal serve para comandos como executar a aplicação. O primeiro ensaio do chat usa uma tela mínima.

**Referências de interface.** Orca e T3 (referências para o desenho e os fluxos de operação) orientam a relação entre sidebar, arquivos e chat na área central. O VS Code inspira a organização visual. O Maestri inspira a persistência dos workspaces. O canvas fica fora do desenho escolhido.

Na revisão de cada tela, use três verificações concretas. A pessoa consegue identificar a atividade, o projeto e a worktree antes de executar uma ação, como no [Orca](https://orca.dev/docs/first-session)? Consegue alternar de conversa, ler o histórico e escrever sem perder o contexto, como no [T3 Code](https://t3.codes/docs/thread-sidebar)? Consegue recolher o explorador e recuperar o espaço para o chat ou arquivo, como no [VS Code](https://code.visualstudio.com/docs/editing/getting-started/userinterface)? Compare esses percursos em uma atividade com dados e na largura mínima da janela.

| Depois do primeiro marco | Motivo ou condição de retomada |
|---|---|
| Claude Code como segunda integração. Windows, Linux e macOS nativos. | São requisitos do produto. Cada combinação suportada precisa passar pelo fluxo real de chat, Git, terminal e editor. |
| Remoção de repo após inclusão, encerramento e limpeza manual ou automática. | Precisam definir juntos o destino de arquivos, branches e worktrees com trabalho pendente. |
| Consulta de status das sessões pela global, envio de comandos após a criação, filas entre níveis, delegação em cascata e catálogo de perfis especializados. | A primeira entrega reúne a coordenação na principal. |
| Memória ao encerrar, automática ou supervisionada. | Ao concluir um workspace, considerar todos os seus chats para consolidar aprendizados antes de excluir os arquivos de trabalho. A decisão pertence ao desenho de encerramento. |
| Mapa dos repositórios. | Um arquivo persistente fora dos repos poderia descrever o papel de cada projeto e de quais outros depende. Fica em aberto se o Mirai deve manter esse arquivo ou se a pessoa prefere administrá-lo com outra ferramenta. |
| IDE completa e recursos avançados do editor. | Avaliar lint, realce de sintaxe e edição e pré-visualização de Markdown um recurso por vez, considerando o custo de implementação e como Orca e T3 tratam cada interação. |
| Navegador e cliente HTTP integrados. | São duas opções de conteúdo para a área central, ao lado de arquivos e chats, caso o trabalho peça investigar uma página ou testar uma requisição dentro do workspace. |
| Outros provedores de agentes. | OpenCode é uma possibilidade sem prazo. A ordem aprovada cobre Codex e Claude Code. |

## Como funciona

### Visão geral

```mermaid
flowchart TD
    UI[Novo workspace pela interface] --> W[Pasta do workspace]
    G[Conversa global] -->|criação e contexto inicial| W
    W --> P[Chat principal]
    W --> A[Notas, scripts e resultados]
    W --> T[Worktrees dos projetos selecionados]
    P -->|tarefa na API| S1[Chat da API]
    P -->|tarefa no app| S2[Chat do app]
    S1 -->|resultado| P
    S2 -->|resultado| P
    U[Pessoa] -->|acompanha e responde| S1
    U -->|acompanha e responde| S2
```

A interface e as conversas globais usam o mesmo cadastro de projetos e a mesma operação de criação. O executor do ambiente resolve caminhos, prepara o Git e abre agentes e terminais. A UI mantém o destino de cada ação ao alternar de workspace ou chat.

### Ciclo de vida da preparação

```mermaid
stateDiagram-v2
    [*] --> Preparando: projeto incluído
    Preparando --> Pronta: checkout e arquivos locais disponíveis
    Preparando --> AguardaEscolha: remoto indisponível com referência local
    Preparando --> Falhou: erro local ou remoto sem referência utilizável
    AguardaEscolha --> Preparando: usar commit exibido ou tentar novamente
    Falhou --> Preparando: tentar novamente neste projeto
```

Confirmar a seleção inicia a preparação de todos os repos incluídos, mesmo que a pessoa nunca abra a pasta. Cada projeto avança de forma independente. Uma falha de conexão sem referência local utilizável segue para **Falhou**.

### Modelo de dados

```mermaid
erDiagram
    Ambiente ||--o{ Projeto : registra
    Ambiente ||--o{ Workspace : executa
    Grupo }o--o{ Projeto : seleciona
    Workspace ||--o{ Inclusao : contem
    Projeto ||--o{ Inclusao : participa
    Inclusao ||--o| Worktree : prepara
    Workspace o|--o{ Sessao : abriga
    Sessao ||--o{ ConversaDoProvedor : utiliza
    Sessao ||--o{ Delegacao : solicita
    Sessao ||--o{ Delegacao : recebe
```

Uma inclusão existe antes de a pasta Git ficar pronta. Uma sessão global começa em `~/mirai/` no ambiente inicial. Uma sessão de workspace ocupa o papel de principal ou de adicional. Cada delegação tem uma principal de origem e uma sessão adicional de destino. Há uma única inclusão por par workspace–projeto. Entre as sessões do workspace ativo, exatamente uma ocupa o papel de principal. As duas pontas de uma delegação pertencem ao mesmo workspace. A sessão de destino pode começar na raiz ou em uma das worktrees.

**Alternativa considerada.** Um coordenador global permanente com comandos, filas e respostas atravessando workspaces compensaria se dirigir várias atividades de fora delas se tornasse indispensável. Isso exigiria definir entrega, retomada e concorrência entre várias globais. Hoje a passagem na criação atende ao caso escolhido. Para uma futura retomada do controle pela global, ficou registrada a preferência de avisar quando a sessão estiver ocupada e sugerir enfileirar ou abrir outra sessão. Enfileirar exige aceite explícito. O pedido nesse fluxo futuro ficaria vinculado ao workspace para sobreviver à troca da conversa principal. Um perfil especializado, como “Revisor”, também pode ser retomado depois e usado em sessões distintas.

## Decisões-chave

| | Decisão | Fatias |
|---|---|---|
| D1 | Um ambiente por workspace | Projetos, Workspace, Worktrees |
| D2 | Pasta estável por atividade | Workspace, Worktrees |
| D3 | Uma worktree por projeto e atividade | Worktrees, Delegações |
| D4 | Principal estável entre conversas | Chat Codex, Workspace, Conversas globais, Delegações |
| D5 | Coordenação dentro da atividade | Conversas globais, Delegações |
| D6 | Autorização humana para edição concorrente | Delegações |

### D1 — Um ambiente por workspace

**Regra.** A raiz, o Git, os agentes e os terminais de um workspace usam o mesmo ambiente. No primeiro marco, a distribuição WSL resolve tanto caminhos Linux quanto clones acessíveis em `/mnt/c/`. Com o suporte nativo, um workspace Windows e outro WSL poderão coexistir no mesmo computador. Cada um abrirá suas ferramentas no ambiente correspondente.

### D2 — Pasta estável por atividade

**Regra.** Renomear o título preserva o caminho. Notas, scripts, CSVs e JSONs salvos na raiz da atividade ou em subpastas fora de `worktrees/` ficam fora dos commits dos repos. A pasta `worktrees/` reúne os checkouts ligados aos repos.

### D3 — Uma worktree por projeto e atividade

**Regra.** Todas as sessões de um workspace veem as alterações locais da mesma worktree de um projeto. Outro workspace recebe seu próprio checkout e sua própria branch de trabalho.

### D4 — Principal estável entre conversas

**Regra.** Cada workspace ativo tem exatamente uma principal aberta enquanto o Mirai roda. Ações como `/clear` e `/new` preservam esse papel, mesmo quando o provedor troca o identificador da conversa. O Mirai mantém as conversas anteriores associadas ao workspace. A retomada independe de salvar um resumo ao fechar. Depois do reset, a principal pode examinar os arquivos atuais para responder sobre o andamento. Se ainda precisar do histórico, pode sugerir a consulta. A leitura só acontece mediante pedido ou aceite explícito.

### D5 — Coordenação dentro da atividade

**Regra.** Qualquer conversa global pode criar um workspace e entregar uma mensagem inicial. Dentro dele, tanto a pessoa quanto a principal podem iniciar sessões adicionais. Um workspace pode ter somente a principal ou quantas adicionais a atividade pedir. Cada sessão tem visão dos arquivos do workspace e de suas worktrees. Seu diretório inicial indica onde o trabalho começa.

### D6 — Autorização humana para edição concorrente

**Regra.** Uma segunda tarefa de edição declarada para a mesma worktree exige confirmação da pessoa. A regra também vale quando a principal distribui tarefas ou uma revisão passa de leitura para edição. A principal também recebe o aviso e leva a decisão à pessoa na conversa em uso. O aviso descreve as tarefas conhecidas pelo Mirai. Edições externas em terminais e editores ficam fora dessa observação.

## Em aberto

| Questão | Responsável e encaminhamento | Bloqueia | Detalhe |
|---|---|---|---|
| A integração permite delegar, responder diretamente e reunir o resultado uma única vez, inclusive após reconexão? | Engenharia executa a prova Codex. Se o resultado ficar incerto, produto avalia se uma recuperação assistida atende ao uso real. | Especificação de Delegações e da entrega inicial em Conversas globais. | [Chat Codex](#chat-codex) |
| Como o chat próprio distingue reset e retomada da principal? Como reencontrar conversas globais e perguntas pendentes nas adicionais após reiniciar o aplicativo? | Engenharia testa as operações no cliente escolhido e documenta o comportamento observado. | Lançamento de Workspace, Conversas globais e Delegações. | [Chat Codex](#chat-codex) |
| Como reconhecer que uma instrução livre no chat mudou uma tarefa de leitura para edição antes de ela começar a escrever? | Engenharia testa a transição no chat Codex. Se a intenção não puder ser interceptada, produto decide como explicitá-la na interface. | Especificação de Delegações. | [Delegações](#delegações) |

## Fatias

| Fatia | O que passa a existir | Status |
|---|---|---|
| [Chat Codex](#chat-codex) | Prova com duas conversas visíveis e entrega de resultado. | spike |
| [Projetos](#projetos) | Clones e seleções recorrentes disponíveis na interface. | clara |
| [Workspace](#workspace) | Pasta persistente de atividade e ponto de entrada da principal. | clara — lançamento aguarda a prova de retomada |
| [Worktrees](#worktrees) | Checkouts isolados e preparados para execução no ambiente. | clara |
| [Conversas globais](#conversas-globais) | Criação com entrega do objetivo à principal. | bloqueada por Chat Codex |
| [Delegações](#delegações) | Execução paralela com interação direta e confirmação de sobreposição. | bloqueada por Chat Codex |

**Ordem** Chat Codex → Projetos → Workspace → Worktrees → Conversas globais → Delegações.

A primeira fatia usa uma pasta de teste. As três seguintes validam a experiência pela UI no WSL. As duas últimas completam o percurso de uso real.

### Chat Codex

> **Entrega** Duas conversas em um chat desenhado pelo Mirai.
> **Status** spike · **Aplica** D4 (Principal estável entre conversas) · **Depende de** nada · **Telas** Chat principal e chat adicional de teste.

**Comportamento**

| Situação de teste | Observação esperada |
|---|---|
| A principal recebe uma tarefa curta que precisa de ajuda. | Uma segunda conversa recebe a instrução. Ambas aparecem na UI com identidades distintas. |
| A sessão adicional faz uma pergunta. | A pessoa responde ali com um dado que só a adicional recebeu. A principal usa esse dado para responder, em um novo turno vinculado ao pedido original. A pessoa não precisa retransmitir a resposta. |
| A conexão cai durante a entrega. | Simular perda da confirmação após o envio. Na retomada, verificar se o Mirai consegue reconciliar o pedido com a conversa correta. Se a entrega continuar incerta, sinalizar o estado e suspender o reenvio automático. |
| A pessoa reinicia ou compacta o contexto. | O ensaio registra quais operações preservam a conversa, quais a substituem e como continuar na principal sem reinjetar histórico descartado. |

**Contrato.** O Codex App Server documenta criação e retomada de threads e eventos de execução identificáveis por conversa e turno. É o primeiro candidato para o cliente gráfico. O Mirai precisa demonstrar a correlação das delegações e a entrega de resultados. A chave da conversa no Codex é o identificador da thread. O Mirai mantém separadamente a identidade da sessão que ocupa a função de principal. [Documentação do Codex App Server](https://learn.chatgpt.com/docs/app-server)

**Spike.** Aprovar quando a principal conseguir iniciar a delegação e usar o resultado uma única vez, inclusive após a queda simulada. Registrar separadamente o comportamento de reset e retomada. Entrega incerta encerra o ensaio como inconclusivo. Destino incorreto, duplicação ou dependência de retransmissão manual exigem revisão da integração. O teste não exige escolher o framework definitivo de desktop.

### Projetos

> **Entrega** Cadastro persistente de clones locais e grupos reutilizáveis.
> **Status** clara · **Aplica** D1 (Um ambiente por workspace) · **Depende de** nada · **Telas** Projetos e grupos.

**Comportamento**

| Ação | Resultado |
|---|---|
| Cadastrar o clone da API com referência padrão `origin/develop`. | O clone reaparece na próxima abertura e a referência vem preenchida ao escolher a API. |
| Montar o grupo “Fluxo de escrita” com app1, app3 e app5. | As seleções futuras podem partir dessa lista. O workspace recebe uma cópia da seleção. Alterar o grupo depois afeta somente novos usos do modelo. |

**Dados.** Projeto identifica o clone cadastrado no ambiente e sua referência padrão. Grupo é uma seleção nomeada de projetos.

### Workspace

> **Entrega** Atividade persistente com pasta, arquivos livres e principal na raiz.
> **Status** clara — lançamento aguarda a prova de retomada · **Aplica** D1 (Um ambiente por workspace), D2 (Pasta estável por atividade), D4 (Principal estável entre conversas) · **Depende de** Projetos · **Telas** Novo workspace e sidebar.

**Comportamento**

| Situação | O que a pessoa encontra |
|---|---|
| Começa uma investigação com zero repos. | Uma pasta como `~/mirai/workspaces/investigar-checkout/`, disponível para notas, CSVs, scripts e a conversa principal. |
| Seleciona um ou vários repos, diretamente ou por grupo. | Pode retirar projetos e trocar a referência na linha de cada repo antes de confirmar. A escolha vale só para aquela inclusão. O padrão do cadastro continua disponível para a próxima atividade. |
| Parte de outro workspace. | O Mirai usa a lista atual de repos como ponto de partida. Cria worktrees novas a partir das referências confirmadas. Alterações em andamento, notas e conversas ficam no workspace de origem. |
| Cria ou abre arquivos pela área de arquivos. | Um Markdown pode começar na raiz do workspace vazio. Selecionar uma worktree permite criar ou abrir o arquivo no repo correspondente. O caminho fica visível na área central. |
| Digita um título ou renomeia a atividade. | A UI preserva espaços, acentos e maiúsculas no título. Na criação, mostra o caminho gerado antes da confirmação. Depois, renomear muda apenas o título. |
| Acrescenta um repo à investigação. | Escolhe a referência antes de confirmar a inclusão. A preparação começa imediatamente, como na seleção inicial, e a investigação continua com suas notas e conversas. |
| Reabre o Mirai. | As principais dos workspaces ativos são restabelecidas. Se o agente cair durante o uso, o Mirai tenta reconectá-lo e mostra a falha quando precisar de intervenção. |

**Dados.** O workspace guarda ambiente, título e caminho. O nome da pasta usa minúsculas sem acentos e palavras separadas por hífen. Se o caminho já estiver ocupado, o Mirai tenta `-2`, `-3` e assim por diante. O nome final da pasta tem até 64 caracteres, incluindo o sufixo. Se a conversão produzir um nome vazio, usa `workspace`. A geração é determinística e também funciona ao criar pela UI sem agente global. Uma inclusão liga a atividade ao projeto e registra a referência escolhida. Depois da criação da worktree, essa base fica fixada. Uma atividade que precisa de outra base pode partir da seleção do workspace atual.

### Worktrees

> **Entrega** Cada checkout pronto pode ser aberto no terminal ou no VS Code.
> **Status** clara · **Aplica** D1 (Um ambiente por workspace), D2 (Pasta estável por atividade), D3 (Uma worktree por projeto e atividade) · **Depende de** Projetos, Workspace · **Telas** Seleção de referências e sidebar de projetos.

**Comportamento**

| Situação | Resposta do Mirai |
|---|---|
| Um hotfix parte de `origin/main` com o clone em outra branch. | Consulta o remoto e prepara uma branch de trabalho nova a partir do commit escolhido. Preserva a branch e os arquivos em uso no clone. |
| O remoto está indisponível. | Oferece tentar de novo. Havendo referência local, exibe o commit e oferece usá-lo mediante escolha explícita. |
| A worktree contém `mirai.json`. | Lê o manifesto dessa worktree e copia os caminhos indicados do clone cadastrado para os mesmos caminhos no checkout. Só marca **Pronto** depois de copiar todos os arquivos listados. Sem manifesto, o checkout basta. |
| Um dos cinco repos falha, inclusive por falta de arquivo local. | Exibe o estado de cada projeto na sidebar e identifica o arquivo ausente quando a cópia falha. Os repos prontos já podem ser usados. Tentar de novo reaproveita a worktree já criada e preserva o trabalho local. |
| A pessoa escolhe um repo pronto. | O diff, o terminal e **Abrir no VS Code** apontam para a worktree daquela atividade no ambiente correspondente. |

**Contrato.** O manifesto é opcional, versionado na raiz do repo e contém caminhos relativos exatos. Origem e destino devem permanecer dentro das respectivas raízes, inclusive ao resolver links. Valores de configuração permanecem nos arquivos locais.

```json
{"worktree":{"copyFromLocalClone":[".env.local","config/dev.properties"]}}
```

**Dados.** A worktree materializa uma única inclusão. Guarda caminho, referência de origem e commit usado. A referência escolhida fica visível no workspace para distinguir, por exemplo, uma investigação em `origin/develop` de um hotfix em `origin/main`. O modelo permite distinguir dois hotfixes que partem da mesma referência em workspaces diferentes. O Git oferece criação de branch a partir de um commit e protege branches já ocupadas por outra worktree. [Documentação de git-worktree](https://git-scm.com/docs/git-worktree)

### Conversas globais

> **Entrega** Criação de atividades pela conversa, com contexto inicial.
> **Status** bloqueada por Chat Codex · **Aplica** D4 (Principal estável entre conversas), D5 (Coordenação dentro da atividade) · **Depende de** Chat Codex, Workspace, Worktrees · **Telas** Chats globais e abertura do workspace.

**Comportamento**

| Pedido | Resultado |
|---|---|
| Selecionar **Nova global** na sidebar. | Um único diálogo abre com ambiente e provedor definidos em **Configurações**. A pessoa pode trocá-los para esta conversa. **Abrir conversa** cria a sessão, e **Cancelar** preserva os padrões e o histórico. |
| Abrir outra global enquanto uma conversa está em andamento. | A nova conversa tem histórico próprio e visão de todos os workspaces. |
| “Investigue a falha no checkout com API e app em main.” | O novo workspace abre na principal. Ela recebe a tarefa, o contexto relevante da discussão e os repos e referências escolhidos. |
| “Crie um workspace com API e app.” | A principal abre na raiz, disponível para a primeira instrução. |
| A pessoa volta à atividade durante a investigação. | Encontra a principal e as sessões na sidebar do workspace. O acompanhamento acontece ali. |

**Contrato.** A global pode sugerir o título a partir do pedido. A criação usa a mesma regra de pasta da UI e pode acrescentar uma mensagem inicial. A conversa global continua disponível para criar outras atividades. Uma retomada da mesma criação precisa reencontrar o workspace e a mensagem já entregues.

### Delegações

> **Entrega** Trabalho paralelo em sessões acessíveis e resultados ligados à tarefa de origem.
> **Status** bloqueada por Chat Codex · **Aplica** D3 (Uma worktree por projeto e atividade), D4 (Principal estável entre conversas), D5 (Coordenação dentro da atividade), D6 (Autorização humana para edição concorrente) · **Depende de** Chat Codex, Workspace, Worktrees · **Telas** Chat principal, chats adicionais e sidebar.

**Comportamento**

| Situação | Resultado |
|---|---|
| A pessoa inicia uma sessão adicional pela sidebar. | A ação no workspace começa na raiz. A ação na linha de um projeto pronto começa na worktree correspondente. A sidebar identifica a sessão e seu diretório inicial. |
| A principal distribui a correção entre três apps. | Cada sessão recebe objetivo e diretório inicial. A pessoa acompanha a tarefa, a worktree e o estado pelo chat principal e pode abrir cada conversa. |
| Uma sessão precisa de uma decisão. | A solicitação aparece na sidebar e na delegação. A pessoa pode abrir o chat adicional e responder diretamente ou pedir à principal que encaminhe uma orientação àquela sessão. É a mesma conversa de destino. |
| A revisão de um diff ocorre enquanto outra sessão edita. | A leitura pode prosseguir. Pedir à revisora para aplicar uma correção inicia a verificação de sobreposição. |
| Duas atribuições de escrita disputam a mesma worktree. | Uma pode começar. O Mirai mostra a worktree e as duas tarefas. A pessoa pode abrir a sessão em andamento ou confirmar a segunda edição. Ao recusar, a tarefa original continua. |
| A tarefa termina depois de uma troca de conversa da principal. | Seu resultado fica vinculado à delegação e disponível no workspace. A principal atual pode oferecê-lo à pessoa sem reler mensagens antigas por conta própria. |

**Contrato.** Cada atribuição descreve a intenção de leitura ou edição e as worktrees envolvidas. A sidebar indica a sessão, a tarefa, a worktree e a intenção enquanto o trabalho estiver em andamento. O vínculo entre pedido, sessão de destino e resultado é estável quando a pessoa navega ou a conexão é refeita. Se a pessoa pedir uma edição no chat de uma revisora, a decisão sobre concorrência precisa ocorrer antes de liberar essa edição. A forma de reconhecer essa mudança está em aberto.

**Fluxo**

```mermaid
sequenceDiagram
    participant P as Principal
    participant M as Mirai
    participant U as Pessoa
    participant S as Sessão adicional
    P->>M: Delegar edição em uma worktree
    alt Outra tarefa de edição já ocupa o destino
        M-->>P: Identificar a sobreposição e a sessão em andamento
        M->>U: Mostrar as duas tarefas e pedir decisão na conversa em uso
        alt Autoriza
            U->>M: Confirmar
            M->>S: Entregar tarefa
        else Recusa
            U->>M: Recusar
            M-->>P: Segunda edição não iniciada
        end
    else Destino livre
        M->>S: Entregar tarefa
    end
    opt Tarefa iniciada e concluída
        S-->>M: Resultado da delegação
        M-->>P: Resultado no pedido correspondente
    end
```

## Referências

- Threads, turnos e eventos disponíveis para o primeiro teste, consultados em 10 de dezembro de 2026. [Codex App Server](https://learn.chatgpt.com/docs/app-server)
- Relação entre checkout, referência e branch de trabalho, consultada em 10 de dezembro de 2026. [git-worktree](https://git-scm.com/docs/git-worktree)
