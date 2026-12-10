# mirai proofs

**HEAD**: 31c733e
**Tree**: clean
**Shell**: /bin/sh
**Result**: 78 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run ui / ✓ CHAT-01 abre dois chats após a delegação` | pass |
| C2 | `run ui / ✓ CHAT-02 responde à adicional no próprio chat` | pass |
| C3 | `run core / ✓ CHAT-03 entrega um resultado em um turno da principal` | pass |
| C4 | `run core / ✓ CHAT-04 reconcilia confirmação perdida sem duplicação` | pass |
| C5 | `run core / ✓ CHAT-05 suspende reenvios de uma entrega incerta` | pass |
| C6 | `run ui / ✓ CHAT-06 abre a conversa da entrega incerta` | pass |
| C7 | `run ui / ✓ CHAT-07 preserva o destino ao trocar de chat` | pass |
| C8 | `run ui / ✓ PROJ-01 reabre cadastro com ambiente caminho e referência` | pass |
| C9 | `run ui / ✓ PROJ-02 preenche a referência padrão do projeto` | pass |
| C10 | `run ui / ✓ PROJ-03 seleciona os projetos do grupo` | pass |
| C11 | `run core / ✓ PROJ-04 alterar grupo preserva seleção anterior` | pass |
| C12 | `run ui / ✓ WS-01 mostra o caminho antes de confirmar` | pass |
| C13 | `run core / ✓ WS-02 normaliza título vazio acentuado e longo` | pass |
| C14 | `run core / ✓ WS-03 reserva sufixos livres sob concorrência` | pass |
| C15 | `run ui / ✓ WS-04 abre principal na raiz sem repos` | pass |
| C16 | `run ui / ✓ WS-05 renomeia sem mudar a pasta` | pass |
| C17 | `run ui / ✓ WS-06 usa só a seleção e as referências confirmadas` | pass |
| C18 | `run core / ✓ WS-07 deriva só a seleção da atividade original` | pass |
| C19 | `run ui / ✓ WS-08 acrescenta repo mantendo notas e conversas` | pass |
| C20 | `run ui / ✓ WS-09 abre o arquivo escolhido com caminho visível` | pass |
| C21 | `run core / ✓ WS-10 mantém nota da raiz fora do Git` | pass |
| C22 | `run core / ✓ WS-11 restaura uma principal e a navegação` | pass |
| C23 | `run core / ✓ WS-12 conserva papel da principal após clear e new` | pass |
| C24 | `run core / ✓ WS-13 exige aceite para ler histórico descartado` | pass |
| C25 | `run core / ✓ WS-14 reconecta e sinaliza falha da sessão` | pass |
| C26 | `run core / ✓ TREE-01 inicia todos os repos ao confirmar` | pass |
| C27 | `run core / ✓ TREE-02 deduplica inclusão e worktree concorrentes` | pass |
| C28 | `run core / ✓ TREE-03 cria nova branch no commit remoto resolvido` | pass |
| C29 | `run core / ✓ TREE-04 preserva índice arquivos e branch do clone` | pass |
| C30 | `run ui / ✓ TREE-05 pede escolha explícita para usar commit local` | pass |
| C31 | `run ui / ✓ TREE-06 oferece nova tentativa sem referência local` | pass |
| C32 | `run core / ✓ TREE-07 copia cada arquivo do manifesto da worktree` | pass |
| C33 | `run core / ✓ TREE-08 rejeita escape por links nas duas raízes` | pass |
| C34 | `run core / ✓ TREE-09 identifica o arquivo ausente` | pass |
| C35 | `run core / ✓ TREE-10 só marca pronta após as cópias necessárias` | pass |
| C36 | `run core / ✓ TREE-11 retoma a mesma worktree preservando edição local` | pass |
| C37 | `run ui / ✓ TREE-12 mantém pronto utilizável ao lado da falha` | pass |
| C38 | `run ui / ✓ TREE-13 exibe referência e commit fixado` | pass |
| C39 | `run ui / ✓ TREE-14 abre as três ferramentas na worktree escolhida` | pass |
| C40 | `run ui / ✓ GLOB-01 abre globais independentes na raiz do ambiente` | pass |
| C41 | `run core / ✓ GLOB-02 usa o cadastro e a regra de criação da interface` | pass |
| C42 | `run ui / ✓ GLOB-03 abre principal com tarefa contexto e bases` | pass |
| C43 | `run ui / ✓ GLOB-04 abre principal sem iniciar tarefa implícita` | pass |
| C44 | `run core / ✓ GLOB-05 retoma criação e reconhece entrega inicial` | pass |
| C45 | `run ui / ✓ GLOB-06 recupera identidades e históricos das globais` | pass |
| C46 | `run ui / ✓ DEL-01 inicia adicional na raiz ou na linha do projeto` | pass |
| C47 | `run core / ✓ DEL-02 vincula intenção e destino ao mesmo workspace` | pass |
| C48 | `run ui / ✓ DEL-03 exibe sessão tarefa worktree intenção e estado` | pass |
| C49 | `run ui / ✓ DEL-04 reencontra a pergunta na sidebar e na delegação` | pass |
| C50 | `run core / ✓ DEL-05 encaminha à mesma sessão da resposta direta` | pass |
| C51 | `run core / ✓ DEL-06 permite revisão durante outra edição` | pass |
| C52 | `run ui / ✓ DEL-07 verifica conflito ao permitir edição` | pass |
| C53 | `run ui / ✓ DEL-08 bloqueia a segunda escrita e identifica as tarefas` | pass |
| C54 | `run ui / ✓ DEL-09 abre a sessão que ocupa a worktree` | pass |
| C55 | `run core / ✓ DEL-10 registra quem autorizou antes da escrita` | pass |
| C56 | `run ui / ✓ DEL-11 recusar preserva somente a edição original` | pass |
| C57 | `run core / ✓ DEL-12 conserva resultado na delegação após reset` | pass |
| C58 | `run ui / ✓ PORT-01 roteia ações para a distribuição do workspace` | pass |
| C59 | `run core / ✓ PORT-02 seleciona ferramentas e diretórios dos três alvos nativos` | pass |
| C60 | `run core / ✓ PORT-03 separa destinos Windows e WSL coexistentes` | pass |
| C61 | `run ui / ✓ PORT-04 guarda o provedor escolhido por sessão` | pass |
| C62 | `run core / ✓ PORT-05 entrega resultado entre provedores nos dois sentidos` | pass |
| C63 | `run core / ✓ PORT-06 mantém pergunta e autorização em delegação mista` | pass |
| C64 | `run ui / ✓ LIFE-01 mostra o projeto alvo antes da remoção` | pass |
| C65 | `run core / ✓ LIFE-02 remove somente a inclusão e worktree selecionadas` | pass |
| C66 | `run core / ✓ LIFE-03 arquiva sem restaurar a principal como ativa` | pass |
| C67 | `run core / ✓ LIFE-04 inclui chats anteriores ao reset na revisão autorizada` | pass |
| C68 | `run core / ✓ LIFE-05 salva somente a versão aprovada` | pass |
| C69 | `run core / ✓ LIFE-06 encerra sem memória após dispensa ou descarte` | pass |
| C70 | `run core / ✓ LIFE-07 protege worktrees durante revisão da memória` | pass |
| C71 | `run ui / ✓ LIFE-08 exibe prévia antes da limpeza manual` | pass |
| C72 | `run core / ✓ LIFE-09 preserva checkout ocupado ou com arquivo local` | pass |
| C73 | `run core / ✓ LIFE-10 preserva branch clone notas chats e memória` | pass |
| C74 | `run core / ✓ LIFE-11 exige ativação e prazo para limpeza automática` | pass |
| C75 | `run core / ✓ LIFE-12 limpa somente elegíveis no vencimento` | pass |
| C76 | `run core / ✓ LIFE-13 reavalia elegibilidade após prazo vencido fechado` | pass |
| C77 | `run core / ✓ LIFE-14 retoma limpeza sem repetir a remoção` | pass |
| Build | `(test -f package.json && npm run check) // (test ! -e package.json && test ! -d apps && test ! -d packages && ` | pass |

## Output

`Run ui` - exit 0

```
  37 passed (23.2s)
[WebServer] (node:288873) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
(node:288910) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:288929) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:288917) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:288911) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:288923) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:288930) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
```

`Run core` - exit 0

```
 ✓ tests/core/provider-router.test.ts > PORT-06 mantém pergunta e autorização em delegação mista 1178ms
 ✓ tests/core/editor.test.ts > encaminha a distribuição WSL e o checkout com espaços em argumentos individuais 5ms
 ✓ tests/core/editor.test.ts > explica a falta do executável de VS Code ao pedir abertura 7ms
 ✓ tests/core/protocol.test.ts > protocolo rejeita versão, operação, destino e corpo inválidos 3ms
 ✓ tests/core/protocol.test.ts > protocolo associa resposta à operação e ao destino completos 1ms
 ✓ tests/core/native.test.ts > PORT-02 seleciona ferramentas e diretórios dos três alvos nativos 5ms
 ✓ tests/core/packaging.test.ts > pacote Windows inclui Node e módulos nativos para o serviço e a distribuição Linux 6ms
 ✓ tests/core/platforms.test.ts > matriz distingue Linux nativo, WSLg, alvo ausente e erro observado 1ms
 ✓ tests/core/catalog.test.ts > cadastro reabre os clones e referências de cada ambiente 86ms
 ✓ tests/core/claude.test.ts > Claude inicia e retoma com ferramentas explícitas, reconhece o turno e consulta a transcrição 262ms

 Test Files  26 passed (26)
      Tests  72 passed (72)
   Start at  04:47:44
   Duration  20.78s (transform 22.65s, setup 0ms, collect 77.18s, tests 34.16s, environment 5ms, prepare 51.65s)
```
