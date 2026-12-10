# Mirai workspace design

A [especificação](spec.md) foi aprovada em 10 de dezembro de 2026. A pessoa escolheu a persistência por ambiente (AD-003). O serviço Node continua responsável pelos processos e arquivos (AD-001), e a janela reúne as abas e o cabeçalho definidos em AD-002.

## Architecture Overview

O serviço do ambiente grava no SQLite as abas e os rascunhos de cada atividade. A chave de um arquivo inclui ambiente, atividade, worktree quando aplicável e caminho relativo. O perfil desktop guarda as preferências globais e a ordem das abas de “Globais”, que pode reunir conversas de ambientes distintos. Uma falha de conexão mantém o estado persistido intacto.

```mermaid
flowchart LR
  UI[Janela React] --> G[Gateway do Electron]
  UI --> P[Perfil desktop e faixa de Globais]
  G --> S[Serviço do ambiente de origem]
  S --> D[(SQLite do ambiente)]
  S --> A[Adaptador Codex ou Claude]
  S --> T[Processos de terminal por ID]
  S --> F[Pasta da atividade e worktrees]
```

## Existing Behavior

| Componente | O que o código estabelece | Implicação para o desenho |
| --- | --- | --- |
| Serviço nativo e ponte WSL | O cliente inicia o serviço em processo destacado. Fechar o Electron encerra a conexão da janela. | Reaproveitar o serviço que já mantém os terminais. Testar o PID do shell e a saída produzida enquanto a janela esteve fechada. O ensaio atual de reabertura verifica o PID do serviço. |
| Registro de terminais | A sessão de terminal fica indexada pela worktree e a abertura exige checkout pronto. | Identificar cada terminal individualmente e resolver o diretório pela sessão. Dois cliques independentes podem criar dois terminais na mesma pasta, inclusive em atividade sem repositórios. Reconectar por ID deve preservar o processo. |
| Editor e explorador | O editor mantém o texto no componente React. As reservas de arquivos de uma conexão são liberadas ao desconectar. | Persistir o rascunho e distinguir aba aberta de conexão ativa. Uma restauração tardia do arquivo em disco precisa preservar o texto com “Não salvo”. |
| Arquivamento e prazo | O agendador existente recolhe worktrees elegíveis, lê uma política por ambiente e suspende o temporizador ao desconectar o último cliente. | Gravar o vencimento confirmado por atividade. A exclusão precisa funcionar com a janela fechada e retomar prazos vencidos quando o serviço iniciar. |
| Histórico e operações | O SQLite registra eventos e o conteúdo dos pedidos para permitir reexecução idempotente. | Na exclusão definitiva, limpar também as cópias de conteúdo em eventos e pedidos da atividade, preservando operações de outras atividades e globais. Evitar registrar o texto de cada edição de rascunho nesses históricos. |

## Components and data

| Área | Contrato e ponto de integração |
| --- | --- |
| Persistência | Adicionar tabelas de abas, seleção e rascunhos ligadas por ID à atividade. Usar migração idempotente para bases existentes. Guardar ordem, tipo e chave do recurso. Sessão usa sua identidade estável através de resets. Terminal usa seu ID próprio. Arquivo usa escopo e caminho relativo normalizado. Persistir cada mutação em transação curta e usar revisão para impedir que uma resposta atrasada substitua uma mais nova. |
| Editor | Carregar conteúdo salvo e rascunho separadamente. Manter revisão e identidade do conteúdo-base para detectar outra gravação antes de salvar. Drenar as edições pendentes na troca de atividade e na saída normal do desktop. Uma falha de gravação conserva o texto e informa o erro. Só limpar o rascunho correspondente depois da gravação explícita bem-sucedida. |
| Navegação | Centralizar abrir, selecionar e fechar em um modelo por conjunto de abas alcançável por testes. Sidebar, explorador, links, seletor “+” e troca de atividade usam essas operações. Fechar abre o foco na aba vizinha, e a faixa vazia mantém o “+”. Preservar os destinos já existentes, inclusive diffs. Ativar terminal e criar terminal são operações distintas. Uma resposta de outro ambiente não troca o foco. |
| Cabeçalho | Derivar os segmentos do destino da aba ou do formulário. Compor uma única trilha com os títulos públicos e retirar duplicatas dos painéis internos. Manter Salvar, renomear, seletor de ambiente, explorador e estados de conexão acessíveis. Usar os tokens CSS atuais, rótulos de leitor de tela e navegação por teclado. |
| Permissões | Persistir modo na sessão; passá-lo por criação direta, principal de atividade, global, delegação, reset e retomada. Consultar a reserva de edição antes de iniciar um turno delegado com ferramentas capazes de escrever, inclusive em YOLO. Para tarefas de revisão, manter ferramentas mediadas até a autorização. Preservar as limitações de sessões legadas sem modo gravado; uma principal nova usa o padrão aprovado. Verificar as capacidades efetivas nos adaptadores; propagar falha de negociação. Para escrita limitada, reutilizar o serviço de arquivos dentro das raízes autorizadas quando o SDK não assegurar esse limite com ferramentas nativas. |
| Terminais | Ampliar o registro mantido pelo serviço destacado para vários PTYs por pasta. Associar cada terminal a ambiente, atividade ou global e diretório resolvido pelo serviço. Oferecer criação idempotente por operação, listagem, conexão por ID e encerramento individual. Retomar a leitura por cursor. Uma aba restaurada de processo já terminado mostra seu estado sem reexecutar comandos. |
| Chat | Renderizar Markdown com uma árvore de nós e componentes React. Prever parser GFM e realce de sintaxe como dependências da UI; selecionar versões compatíveis no lockfile durante a implementação. Converter `==texto==` em marca-texto apenas na prosa. Desativar conteúdo executável. Resolver os links do Windows, POSIX e relativos no serviço de origem usando os limites do explorador. Para revisão de comandos, colocar o texto em um campo editável da aba de terminal; Enter envia o conteúdo uma vez. Isso evita executar acidentalmente comandos multilinha ao preencher um PTY. |
| Catálogo | Resolver o nome a partir da raiz do clone em leituras e gravações; preservar IDs e grupos antigos. O ambiente selecionado enumera diretórios para o picker, inclusive em WSL, e valida a raiz Git. Enumerar heads locais e referências remotas, excluir aliases simbólicos e revalidar a seleção ao salvar. A limitação à lista vale para o cadastro, preservando a leitura de registros legados e as referências já escolhidas em atividades. |
| Reuso | Estender a consulta de seleção existente com o provedor e o modo da principal. O menu da atividade abre o mesmo formulário com um rascunho editável. A confirmação usa a criação normal, incluindo reservas de pasta, chave idempotente e preparação de novas worktrees. |

## Archive and deletion

1. O formulário lê o padrão do perfil desktop (inicialmente 15 dias). O serviço recebe o prazo escolhido e inspeciona abas, arquivos abertos, terminais, estado do Git e commits ainda não integrados à referência configurada. Incluir arquivos novos e worktrees de múltiplos projetos. Se a referência não puder ser resolvida, identificar a incerteza na prévia.
2. Identificar a prévia por versão. Cancelar deixa tudo em execução. Ao confirmar, revalidar o estado observado, registrar o arquivamento e o vencimento fixo e impedir novas aberturas de processos ou escritas da atividade. Concluir o encerramento de terminais e agentes e retomar passos interrompidos. Integrar o mesmo fluxo ao encerramento com memória e à dispensa de memória.
3. Desarquivar cancela o vencimento e devolve a atividade à lista ativa com o mesmo ID. Preservar o estado real das worktrees que a limpeza anterior já recolheu. Registros legados sem vencimento de exclusão continuam sem agendamento.
4. O temporizador do serviço processa vencimentos com ou sem janela conectada e verifica os vencidos ao iniciar. Separar essa regra do prazo opcional existente que recolhe worktrees elegíveis. Exclusão manual e automática iniciam a mesma operação retomável. Um pedido de restauração e outro de exclusão disputam a mesma transição transacional.
5. Antes de remover, verificar raiz canônica, posse, descendência, ausência de redirecionamento e identidade Git de cada checkout. Impedir remoção do clone original, de pastas de outra atividade e de branches. Remover registros Git apenas das worktrees pertencentes à atividade. Perda de identidade interrompe o passo, registra motivo e preserva os dados. A confirmação anterior já cobre as pendências apresentadas.
6. Remover dados Mirai da atividade (conversas, trabalho delegado, memória, abas, rascunhos e cópias em eventos/operações), preservando dados independentes em mensagens e operações de globais. Manter marcador mínimo de exclusão por ID, suficiente para idempotência e atualização das janelas abertas. SQLite e sistema de arquivos não compartilham uma transação; persistir o passo antes de executar a ação externa e reconciliar o resultado na retomada.

## Risks & Concerns

| Risco observado | Mitigação verificável |
| --- | --- |
| O editor atual perde estado quando React desmonta a tela. | Alternar entre arquivos homônimos de atividades distintas, sair imediatamente após digitar e conferir o rascunho e os bytes salvos de cada arquivo. |
| O processo existente é indexado pela worktree. Confundir conexão com criação repetiria comandos. | Testar dois terminais no mesmo diretório, retries e reabertura do Electron com o mesmo PID de shell e um arquivo sentinela criado exatamente uma vez. |
| Dados de atividade também transitam em históricos e pedidos globais. | Inventariar tabelas e vínculos antes da migração. Injetar falhas entre remoção Git, limpeza da pasta e do SQLite. Verificar o histórico da atividade vizinha e o clone original após cada retomada. |
| Alterações de papel, de revisão para edição e reconexões podem contornar as reservas. | Exercitar os adaptadores com conflito, retomada e recusa. Conferir o conteúdo real do arquivo antes de liberar a segunda edição. |
| Capturas fornecidas têm tamanhos diferentes e documentam problemas visuais. | Comparar o aplicativo nos cinco tamanhos de origem; aplicar as diferenças aprovadas em AD-002. Registrar foco, ação de salvar e acesso ao explorador além da imagem. |

## Verification

- **Escrita do agente.** Criar e reler o CSV usando a principal autenticada do Codex. Em seguida, abrir o arquivo pelo link na resposta.
- **Persistência.** Editar um arquivo, iniciar dois terminais na mesma pasta e fechar a aba de um deles. Sair do Electron, reabrir e conferir as duas identidades de processo, as abas restauradas e o rascunho. Conferir o arquivo em disco antes e depois de salvar.
- **Exclusão.** Usar clones e atividades temporários. Comparar branch, referências Git e alterações locais do clone antes e depois de excluir a atividade, por ação manual e por vencimento. Exercitar cancelamento, desarquivamento e recuperação de exclusão interrompida.
- **Interface.** Percorrer as cinco telas das capturas em seus tamanhos originais. Conferir uma trilha por tela, leitura dos títulos, foco da aba, ação de salvar e acesso ao explorador.

## Sources

[Descoberta do serviço](../../../apps/service/src/client.ts) · [Processo por ambiente](../../../apps/service/src/server.ts) · [Terminais](../../../apps/service/src/environment/terminal.ts) · [Editor](../../../apps/ui/src/files/FileView.tsx) · [Agendador](../../../apps/service/src/lifecycle/scheduler.ts) · [Persistência de eventos e operações](../../../apps/service/src/storage/database.ts) · [Ensaio de reabertura do Electron](../../../tests/live/desktop-reopen.mjs)
