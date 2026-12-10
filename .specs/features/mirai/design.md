# Mirai Design

## Architecture Overview

O Electron abre a janela. O React apresenta o workspace e seus chats. Um serviço Node.js por usuário e ambiente mantém sessões, processos de terminal, Git, arquivos e worktrees. Fechar ou recarregar uma janela desconecta o cliente. O serviço pode continuar o turno e outra janela pode voltar a acompanhá-lo. O mesmo protocolo deixa aberta a possibilidade de outro cliente no futuro. Esta entrega usa transporte local. A divisão segue a escolha da pessoa e toma o T3 Code como referência. [T3 Code](https://github.com/pingdotgg/t3code)

```mermaid
flowchart LR
    UI[React] <-->|ações e eventos| E[Electron e preload]
    E <-->|ponte local via wsl.exe| W[Serviço Node na distribuição]
    E <-->|IPC local| N[Serviço Node nativo]
    W <--> DB[(SQLite do ambiente)]
    W <--> A[Codex ou Claude Code]
    W <--> T[Git, arquivos e terminal]
    N <--> X[Banco e ferramentas do ambiente nativo]
```

Cada serviço possui um endpoint do usuário em seu próprio ambiente, um socket local no Unix ou um pipe nomeado no Windows, com acesso restrito ao usuário do sistema. No WSL, o Electron inicia um cliente-ponte com a distribuição explícita. O cliente encaminha mensagens entre stdio e o socket da distribuição. A ponte pode terminar sem finalizar o serviço. A inicialização idempotente conecta ao serviço existente ou inicia uma única instância. Uma instalação inclui o runtime Node e os recursos do serviço para cada alvo, inclusive para o executor Linux do cliente Windows. O instalador ou lançador verifica compatibilidade de versão antes de anexar a janela. [Comandos do WSL](https://learn.microsoft.com/en-us/windows/wsl/basic-commands)

## Components

| Local proposto | Responsabilidade e contrato |
| --- | --- |
| `apps/desktop` | Abrir a janela React isolada, descobrir ambientes locais e conectar o preload ao serviço. Expor comandos tipados e assinatura de eventos. Validar a origem IPC. [IPC do Electron](https://www.electronjs.org/docs/latest/tutorial/ipc) |
| `apps/ui` | Sidebar de atividades, arquivos, diffs e sessões. A área central apresenta o arquivo, terminal ou conversa selecionada. Toda ação leva os identificadores do item acionado. A troca de aba só altera a navegação. |
| `packages/contracts` | Comandos e eventos versionados com validação em tempo de execução. Cada comando transporta identificador da operação e destino. Eventos carregam ambiente, sequência e as identidades pertinentes de workspace, sessão, conversa, turno e delegação. |
| `apps/service` | Resolver o destino, validar escopo no servidor, executar comandos e publicar eventos após persistência. Interfaces locais para cadastro, criação, arquivos, sessões, delegação, aprovação e histórico. |
| `apps/service/src/providers` | Adaptadores de produção criam e retomam conversas, enviam instruções, normalizam perguntas e resultados e aplicam permissões antes de executar ferramentas. Provedores compartilham o contrato do Mirai. |
| `apps/service/src/environment` | Resolver diretórios e executáveis no ambiente selecionado. Iniciar Git com argumentos separados, manter pseudoterminais e abrir o VS Code na worktree correta. |
| `apps/service/src/storage` | SQLite local com migrações transacionais, chaves estrangeiras e índice por sessão e sequência. Arquivos de atividade e checkouts ficam no sistema de arquivos do próprio ambiente. [SQLite no Node](https://nodejs.org/api/sqlite.html) |

## Data and Recovery

| Registro | Identidade e invariantes |
| --- | --- |
| Projeto, grupo, workspace e inclusão | O projeto pertence ao ambiente. Ao confirmar, a seleção do grupo ou de outra atividade vira inclusões próprias. Unicidade de projeto por workspace e de caminho de atividade por ambiente. Reservar o diretório com criação exclusiva e repetir a escolha do sufixo em caso de colisão. |
| Worktree | Uma por inclusão. Guardar caminho, branch, referência, commit e progresso das cópias. Na retomada, conferir checkout e branch no Git antes de continuar. Arquivos locais já modificados exigem preservação. |
| Sessão e conversa | A sessão do Mirai é estável. Uma global pertence ao ambiente. A principal e as adicionais pertencem ao workspace. A troca de conversa preserva o papel da sessão. SQLite mantém o vínculo com o ID do provedor e a última posição de navegação. |
| Pedido, envio e resultado | Persistir intenção e destino antes do envio. Uma chave de operação única impede criar o mesmo workspace ou aceitar o mesmo resultado duas vezes. Perder a confirmação do provedor exige procurar evidência no destino. Se continuar incerto, abrir a conferência humana. A unicidade local sozinha não comprova entrega ao processo externo. |
| Delegação e autorização | Vincular origem, destino, intenção, worktrees e estado da tarefa. Em uma transação, verificar todos os destinos e reservar a escrita antes de iniciar o turno. Guardar decisão humana com autor local, tarefas e data. Recuperar reservas após reinício e reconciliar com o estado das tarefas. |
| Arquivo de atividade, memória e limpeza | Conservar notas, chats e branches. Persistir o prazo a partir do arquivamento e a decisão de revisar, salvar ou dispensar o resumo. A limpeza revalida ocupação e arquivos imediatamente antes de cada remoção. |

O serviço publica uma sequência durável por ambiente. Ao reconectar, o cliente recupera eventos posteriores à última sequência ou carrega um retrato consistente e continua dali. A interface reúne workspaces dos ambientes conectados, com cada consulta e comando presos ao destino. Se um ambiente sair do ar, os outros continuam navegáveis. Perguntas pendentes e resultados pertencem à delegação original, inclusive quando a principal inicia uma conversa nova.

## Integration Flows

1. **Chat e delegação.** Registrar uma ferramenta de delegação da principal no adaptador, restrita ao workspace da sessão chamadora. O serviço cria a adicional e entrega a instrução. A resposta direta vai àquela conversa. A conclusão produz um resultado durável e agenda sua entrega à principal original do workspace, reconciliando a conversa corrente antes do envio. Testar com mensagens simultâneas e perda de confirmação.
2. **Criação e Git.** UI e global enviam o mesmo comando de criação. Registrar atividade e inclusões antes de preparar os projetos. Resolver cada referência após fetch no clone e criar uma branch exclusiva com worktree no commit fixado. Confinar os caminhos do manifesto também ao resolver links nas duas raízes. Reconciliar gravações interrompidas e preservar edições feitas desde a primeira tentativa.
3. **Execução local.** A resolução do caminho, o PTY, o processo do agente, o Git e a abertura do editor pertencem ao executor do ambiente. O desktop escolhe a distribuição explicitamente. O terminal transporta entrada, saída e redimensionamento. Encerrar uma visualização libera sua assinatura e permite ao serviço manter o processo.
4. **Encerramento.** Permitir arquivar mesmo sem resumo. Se a pessoa optar pela memória, reunir somente os chats da atividade, inclusive conversas anteriores, e esperar revisão. Limpeza manual, programada e remoção individual reutilizam a mesma decisão de elegibilidade. Conferir arquivos modificados, não rastreados e ignorados, além das tarefas em andamento. Preservar o checkout ao detectar disputa, erro de inspeção ou risco de perda. Registrar progresso por worktree e usar remoção pelo Git sem forçar.
5. **Distribuição.** Empacotar a janela, a UI e o serviço como artefatos distintos. Registrar arquitetura do processador, versão de protocolo e runtime no pacote. Validar instalação, localização do serviço, reconexão e abertura do editor nos alvos disponíveis. Nos demais, entregar a configuração real de empacotamento e o roteiro executável de aceite.

## Risks & Concerns

| Risco | Resposta de implementação e verificação |
| --- | --- |
| Processos terminarem junto com a janela | Derrubar o renderer e a ponte durante uma tarefa de teste, reconectar ao mesmo serviço e conferir resultado e PID. Testar também reinício do serviço com trabalho persistido. |
| Navegação ou reset redirecionar mensagens | Comparar IDs em cada borda e injetar eventos atrasados de dois workspaces nas provas de roteamento. |
| Queda após enviar e antes de registrar confirmação | Reconciliar com o provedor. Exibir a conversa correta em caso incerto e suspender reenvio automático. |
| Uma transição em texto livre liberar escrita | Restringir ferramentas da sessão de leitura e testar a reserva transacional antes de cada promoção. |
| Perda de arquivo local na cópia ou limpeza | Usar Git real, arquivos ignorados, links nas duas raízes e interrupções entre persistir o estado e alterar o disco. |
| Desktop ou provedor real indisponível | Exercitar o componente de produção pelos seus contratos. Registrar cada percurso real disponível ou pendente com ambiente, versão e motivo. |

## Provider Contracts

O identificador da sessão no Mirai representa o chat que a pessoa abriu. A retomada de uma conversa Codex usa a thread registrada. A retomada no Claude Agent SDK usa o identificador daquela sessão do provedor. Guardar o provedor junto ao identificador evita confundir conversas de provedores distintos. O teste de reset deve abrir uma conversa limpa mantendo a principal do workspace. [Codex App Server](https://learn.chatgpt.com/docs/app-server) · [Sessões do Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/sessions)

O adaptador da revisora precisa restringir as operações realmente disponíveis no turno de leitura, inclusive execução de comandos e ferramentas delegadas capazes de escrever. No SDK de Claude, a lista de ferramentas pré-aprovadas, isoladamente, é insuficiente para impor esse limite. O teste de contrato deve conferir a política efetiva usada ao iniciar e ao retomar a revisora. A liberação de edição depende da decisão registrada no Mirai. [Permissões do Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/permissions)

## Verification Environments

| Cenário | Evidência que a implementação pode obter aqui | Evidência de ponta a ponta |
| --- | --- | --- |
| Isolamento de atividades | Criar duas worktrees a partir do mesmo clone temporário. Conferir HEAD, arquivos locais, alterações ignoradas e diretório do comando. | Executar com a interface Windows e o executor WSL quando o desktop estiver acessível. |
| Delegação Codex | Exercitar o adaptador com processos de teste e falhas controladas. Tentar o fluxo com o Codex instalado e registrar o que a execução demonstrar. | Verificar pergunta exclusiva da adicional, resposta no chat certo e consumo do resultado pela principal após reconexão. |
| Claude Code e delegação mista | Implementar a integração real. Exercitar os pontos de entrada de produção com mensagens documentadas, retomada, eventos duplicados ou fora de ordem e aprovação de edição. Inverter os provedores de origem e destino. | Registrar Claude Code e os dois sentidos da delegação mista como pendentes de execução com o provedor real. [Sessões do Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/sessions) |
| Executor macOS | Implementar seleção de executável, argumentos, diretório inicial e abertura de editor. Verificar as entradas entregues ao executor, inclusive caminhos com espaços. | Em macOS nativo, iniciar o aplicativo, criar a worktree, executar Git e terminal, abrir o VS Code e conferir a resposta no chat de origem. |
| Windows nativo, Linux nativo e coexistência Windows/WSL | Exercitar a seleção de ambiente e registrar quais processos, sistemas de arquivos e sessões gráficas estiveram disponíveis. | Registrar o resultado por ambiente e provedor. Uma execução sob WSL identifica o WSL como ambiente do ensaio. |

A evidência de cada percurso registra a revisão do código, o ambiente, o provedor, o cenário, o resultado observado e a limitação concreta quando houver. Um erro observado é uma falha a investigar. Uma combinação indisponível fica pendente de execução real e permite seguir com os demais componentes.
