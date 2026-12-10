# Mirai

## Feature Boundary

Em 10 de dezembro de 2026, a pessoa responsável pediu para planejar “todo o desenvolvimento do software como descrito”, inclusive o trabalho que depende da validação inicial. A prova de chat entra na sequência de construção. A especificação aprovada cobre também as funcionalidades que dependem dela.

## Delivery Sequence

| Ordem do design | Entrega para a pessoa | Dependência e demonstração |
| --- | --- | --- |
| 1. Chat Codex | A principal delega uma tarefa. A pessoa abre o segundo chat, responde a uma pergunta e a principal usa a resposta. | Usar uma pasta de teste e um dado conhecido apenas pela adicional. Derrubar a conexão depois do envio e antes da confirmação. Conferir conversa, turno e quantidade de resultados recebidos na principal. Ensaiar também reset, compactação, retomada e reinício com pergunta pendente. |
| 2. Projetos | Cadastrar clones e referências padrão no ambiente e reutilizar grupos nomeados. | Reabrir o cadastro. Usar um grupo, alterar o grupo e conferir a seleção do workspace anterior. Essa entrega pode avançar enquanto a integração de chat está em investigação. |
| 3. Workspace | Criar uma atividade vazia ou a partir de projetos, grupo ou seleção de outra atividade. Ver o caminho antes de criar, renomear, acrescentar repos e criar ou abrir arquivos na raiz e nas worktrees. | Depende do cadastro. Conferir colisão de nomes, caminho estável, isolamento das notas e reabertura na atividade e conversa corretas. O lançamento depende da retomada da principal. |
| 4. Worktrees | Preparar todos os repos selecionados. Cada linha mostra a base, o estado e a ação disponível. Diff, terminal e VS Code abrem no checkout escolhido. | Depende de projetos e workspace. Preparar duas atividades sobre o mesmo clone. Conferir branches e diffs distintos e o estado original do clone. Testar remoto indisponível com e sem referência local, cópia parcial do manifesto e repetição após edição local. |
| 5. Conversas globais | Criar uma atividade por conversa com título, projetos e referências. A principal recebe contexto e objetivo quando o pedido inclui uma tarefa. A global continua acessível. | Reutilizar a criação da interface e a correlação demonstrada no chat. Retomar a mesma criação após queda e verificar que há um workspace e, quando solicitada, uma mensagem inicial. |
| 6. Delegações | A pessoa ou a principal inicia adicionais na raiz ou em uma worktree. A pessoa acompanha perguntas, responde no destino e encontra o resultado associado à atribuição. | Depende da identidade estável da principal e de worktrees prontas para atribuições em projetos. Simular duas escritas simultâneas, leitura paralela, promoção de leitura a escrita e conclusão após troca de conversa da principal. |
| Aceite do marco WSL | Fazer uma investigação real do pedido na global até os resultados na principal. | Usar três apps, responder diretamente em uma adicional e provocar sobreposição de edição. A pessoa confere destino das mensagens, caminho de trabalho e quem autorizou a segunda edição. |

## Product Decisions From the Design

- Cada workspace tem um ambiente. No primeiro marco, a interface roda no Windows e o WSL resolve caminhos, Git, agentes e terminais. Um clone pode estar em um caminho Linux ou sob `/mnt/c/`.
- Cada atividade tem pasta estável. O título conserva a grafia. O nome da pasta tem até 64 caracteres com sufixo de colisão, começa com `workspace` quando a conversão gera nome vazio e usa o primeiro caminho livre. Uma atividade derivada copia a seleção de repos.
- Um par workspace–projeto tem uma inclusão e no máximo uma worktree. A preparação de um projeto pode falhar enquanto outro já está disponível. Usar uma referência local depois de falha remota exige escolha explícita do commit exibido.
- O manifesto `mirai.json` da worktree indica arquivos do clone que devem ser copiados. Origem e destino resolvidos ficam dentro das respectivas raízes. Uma nova tentativa preserva alterações locais.
- Cada workspace ativo tem uma principal. A sessão conserva seu papel quando o provedor troca a conversa. Ler histórico anterior ao reset exige pedido ou aceite explícito. A global inicia a atividade e a principal coordena o trabalho dentro dela.
- O destino de um comando acompanha a sessão que o recebeu, inclusive quando a pessoa troca de chat. Uma segunda edição declarada na mesma worktree espera decisão humana. Recusar mantém a primeira tarefa em andamento.

## Later Releases

| Frente descrita depois do marco WSL | Trabalho a considerar | Condição de aceite ou decisão |
| --- | --- | --- |
| Claude Code | Integrar o segundo provedor depois de Codex. Reusar os mesmos cenários de conversa, correlação, retomada e autorização. | Uma delegação com pergunta intermediária e resultado chega ao destino correto com o provedor escolhido. |
| Windows, Linux e macOS nativos | Planejar executores por ambiente. Cobrir também workspaces Windows e WSL coexistindo no mesmo computador. | Para cada combinação declarada suportada, executar o percurso real com chat, Git, terminal e editor. |
| Remoção, encerramento, limpeza e memória | Arquivar a atividade, oferecer resumo opcional revisado e retirar worktrees elegíveis por ação manual ou por prazo configurado. | Reabrir o arquivo da atividade após a limpeza e conferir notas, branches, chats e memória aprovada. Testar worktrees ocupadas ou com trabalho local a preservar. |
| Coordenação após a criação | Considerar consulta de status pela global, comandos posteriores, filas entre níveis, delegação em cascata e perfis reutilizáveis. | Se entrar, detalhar entrega e retomada. O design registra a preferência de oferecer fila ou nova sessão quando ocupada e exigir aceite para enfileirar. |
| Mapa de repositórios | Considerar arquivo persistente fora dos repos que descreva papéis e dependências. | Escolher quem mantém o arquivo. |
| Recursos do editor | Avaliar separadamente lint, realce de sintaxe, edição e pré-visualização de Markdown e a extensão desejada da IDE. | Definir as operações que a pessoa precisa realizar dentro do Mirai além de criar e abrir arquivos. |
| Navegador e cliente HTTP | Considerar as duas ferramentas separadamente para a área central. | Escolher quais investigações devem poder ser concluídas no próprio workspace. |
| Outros provedores | OpenCode é a possibilidade nomeada no design. | A ordem já estabelecida é Codex e depois Claude Code. O compromisso com outros provedores depende da decisão de escopo. |

## Confirmed Decisions

Em resposta às três recomendações de escopo, recuperação e permissão de escrita, a pessoa registrou “siga as três recomendações”.

1. O plano inclui remoção de repo, encerramento, limpeza e memória como um ciclo de produto, além de Claude Code e execução nativa em Windows, Linux e macOS. Coordenação pela global após a criação, mapa de repos, editor avançado, navegador, cliente HTTP e provedores além de Claude Code ficam em avaliação.
2. Quando a entrega continua incerta após reconexão, o Mirai suspende o reenvio automático. A pessoa abre a conversa de destino para conferir a entrega e decidir como prosseguir. Uma entrega duplicada ou ao chat errado continua sendo falha.
3. Se o provedor não interceptar a mudança de intenção, a revisora permanece em leitura até a pessoa usar **Permitir edição** no mesmo chat. O Mirai verifica sobreposição antes de liberar a primeira escrita.
4. Ao encerrar, arquivar a atividade com arquivos e chats. A limpeza manual lista os itens a remover e preserva branches, notas, trabalho local e worktrees em uso. A pessoa acrescentou “Incluir também limpeza automática configurável”. As mesmas condições de preservação valem nos dois modos.
5. A pessoa escolheu “Resumo opcional revisado antes de salvar”. Gerar a memória requer autorização para considerar os chats da atividade. A pessoa revisa o texto e decide se o guarda com a atividade arquivada. Pode encerrar sem resumo.
6. A pessoa escolheu “Permitir misturar provedores entre sessões de um workspace”. A escolha acompanha a sessão. O aceite inclui delegações de Codex para Claude Code e no sentido inverso.
7. A pessoa escolheu “Adotar prazo configurável após arquivar”. A limpeza automática começa desativada. A pessoa define o prazo em dias após o arquivamento. O Mirai verifica o vencimento enquanto aberto e ao reabrir. A retirada de um repo de uma atividade ativa é manual.
8. A pessoa aprovou a especificação com a condição “desolvama mesmo assim, mesmo quando não puder testar ponta a ponta”. Claude Code e macOS permanecem no escopo de implementação. Registrar separadamente as verificações locais e os percursos reais pendentes por indisponibilidade de ambiente ou provedor.
9. A pessoa escolheu “Electron para a janela desktop, React para a interface e um processo Node.js separado para agentes, terminais, Git e worktrees”. As sessões têm ciclo de vida próprio. Clientes web e execução remota são possibilidades futuras.
10. Para a cobertura, a pessoa decidiu “Adotar essa cobertura e definir os comandos no plano”. O plano inclui regras, persistência e Git reais, contratos dos provedores, interface e percursos reais por disponibilidade.

## Sources

- Objetivos, marcos, decisões D1–D6 e comportamentos por fatia. [Design do Mirai](../../../.design/mirai.md)
- Protocolo do primeiro candidato à integração de chat. A correlação ponta a ponta após reconexão exige o ensaio no Mirai. [Codex App Server](https://learn.chatgpt.com/docs/app-server)
- Operações de Git usadas no ensaio de isolamento. [git-worktree](https://git-scm.com/docs/git-worktree)
