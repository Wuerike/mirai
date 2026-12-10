# area-de-trabalho proofs

**HEAD**: 31b4d8a
**Tree**: clean
**Shell**: /bin/sh
**Result**: 75 pass, 5 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run ui / ✓ WT5 AGENT-01.01 YOLO disponível na criação delegada` | pass |
| C2 | `run ui / ✓ WT5 AGENT-01.02 duas delegadas em YOLO mostram conflito` | pass |
| C3 | `run core / ✓ WT4 AGENT-01.03 segunda delegada aguarda autorização antes de escrever` | pass |
| C4 | `run ui / ✓ WT5 AGENT-01.04 configurações oferecem os três modos` | pass |
| C5 | `run ui / ✓ WT5 AGENT-01.05 criação direta permite substituir a preferência` | pass |
| C6 | `run live / PASS WT6 AGENT-01.06 Codex escreve e relê CSV sem projeto` | pass |
| C7 | `run core / ✓ WT3 AGENT-01.07 ambos os provedores preservam arquivo em leitura` | pass |
| C8 | `run core / ✓ WT3 AGENT-01.08 os dois provedores reaplicam modo na retomada` | pass |
| C9 | `run core / ✓ WT22 ARCH-01.01 vencimento parte do instante do arquivamento` | pass |
| C10 | `run core / ✓ WT22 ARCH-01.02 restaurar cancela a geração agendada` | pass |
| C11 | `run ui / ✓ WT26 ARCH-01.03 arquivada oferece Excluir agora` | pass |
| C12 | `run core / ✓ WT24 ARCH-01.04 exclusão manual conclui antes do vencimento` | pass |
| C13 | `run ui / ✓ WT26 ARCH-01.05 primeiro arquivamento sugere 15 dias` | pass |
| C14 | `run ui / ✓ WT26 ARCH-01.06 prazo global preenche o formulário em dois ambientes` | pass |
| C15 | `run core / ✓ WT22 ARCH-01.07 prazo escolhido determina o vencimento individual` | pass |
| C16 | `run ui / ✓ WT26 ARCH-01.08 editar prazo da atividade conserva preferência global` | pass |
| C17 | `run ui / ✓ WT26 ARCH-01.09 alterar padrão preserva vencimento anterior` | pass |
| C18 | `run core / ✓ WT25 ARCH-01.10 remoção manual e por prazo apaga a raiz e checkouts` | pass |
| C19 | `run core / ✓ WT25 ARCH-01.11 remoção manual e por prazo expurga conversas da atividade` | pass |
| C20 | `run core / ✓ WT25 ARCH-01.12 clone original conserva arquivos branch e mudanças locais` | pass |
| C21 | `run core / ✓ WT25 ARCH-01.13 todas as referências de branches mantêm o mesmo commit` | pass |
| C22 | `run core / ✓ WT21 ARCH-01.14 prévia identifica arquivo aberto alterações e branch sem merge` | pass |
| C23 | `run ui / ✓ WT26 ARCH-01.15 pendências identificadas exigem confirmação` | pass |
| C24 | `run ui / ✓ WT26 ARCH-01.16 cancelamento mantém atividade ativa sem prazo` | pass |
| C25 | `run core / ✓ WT25 ARCH-01.17 pendências aceitas permitem exclusão manual e automática` | pass |
| C26 | `run ui / ✓ WT26 ARCH-01.18 aviso lista terminal visível e em segundo plano` | pass |
| C27 | `run core / ✓ WT22 ARCH-01.19 confirmar encerra apenas terminais da atividade` | pass |
| C28 | `run ui / ✓ WT26 ARCH-01.20 cancelar preserva o mesmo processo de terminal` | pass |
| C29 | `run ui / ✓ WT26 ARCH-01.21 arquivamento move item para Arquivadas` | pass |
| C30 | `run ui / ✓ WT26 ARCH-01.22 restaurar devolve atividade à navegação ativa` | pass |
| C31 | `run ui / ✓ WT26 ARCH-01.23 Arquivadas mostra o vencimento individual` | pass |
| C32 | `run ui / ✓ WT9 TABS-01.01 selecionar B troca para as abas de B` | pass |
| C33 | `run ui / ✓ WT9 TABS-01.02 retornar a A restaura as abas de A` | pass |
| C34 | `run desktop / PASS WT14 TABS-01.03 reabrir Electron recupera os três tipos de aba` | pass |
| C35 | `run ui / ✓ WT9 TABS-01.04 fechar aba remove o item do conjunto persistido` | pass |
| C36 | `run ui / ✓ WT13 TABS-01.05 fechar aba mantém shell em execução` | pass |
| C37 | `run ui / ✓ WT13 TABS-01.06 reabrir terminal oculto recupera o mesmo processo` | pass |
| C38 | `run core / ✓ WT12 TABS-01.07 encerrar terminal finaliza somente o PID escolhido` | pass |
| C39 | `run ui / ✓ WT13 TABS-01.08 explorador lista terminais visíveis e ocultos da atividade` | pass |
| C40 | `run ui / ✓ WT13 TABS-01.09 seleção no explorador ativa ou reabre a mesma aba` | pass |
| C41 | `run ui / ✓ WT13 TABS-01.10 encerramento no explorador remove o terminal da lista` | pass |
| C42 | `run ui / ✓ WT9 TABS-01.11 duas globais compartilham uma faixa` | pass |
| C43 | `run ui / ✓ WT9 TABS-01.12 faixa global sobrevive à visita à atividade` | pass |
| C44 | `run desktop / PASS WT14 TABS-01.13 processos com abas abertas e fechadas sobrevivem à saída` | pass |
| C45 | `run desktop / PASS WT14 TABS-01.14 reconexão chega ao PID original sem repetir comando` | pass |
| C46 | `run desktop / PASS WT14 TABS-01.15 terminal oculto reaparece só no explorador` | pass |
| C47 | `run ui / ✓ WT9 TABS-01.16 mais oferece sessão arquivo e terminal` | pass |
| C48 | `run desktop / PASS WT14 TABS-01.17 rascunho recupera texto e estado Não salvo` | pass |
| C49 | `run ui / ✓ WT10 TABS-01.18 arquivo muda no disco apenas após Salvar` | pass |
| C50 | `run ui / ✓ WT10 TABS-01.19 rascunho permanece ao trocar de aba e atividade` | pass |
| C51 | `run ui / ✓ WT9 TABS-01.20 seletor abre ou foca sem perder abas irmãs` | pass |
| C52 | `run ui / ✓ WT9 TABS-01.21 mais continua disponível na faixa vazia` | pass |
| C53 | `browser captures/01-nova-atividade.running.png` | **not judged** (screens.md) |
| C54 | `browser captures/02-projetos-e-grupos.running.png` | **not judged** (screens.md) |
| C55 | `browser captures/03-conversa-atividade-teste-2.running.png` | **not judged** (screens.md) |
| C56 | `browser captures/04-arquivo-csv-atividade-teste-2.running.png` | **not judged** (screens.md) |
| C57 | `browser captures/05-sessão-global.running.png` | **not judged** (screens.md) |
| C58 | `run ui / ✓ WT11 HEAD-01.06 cabeçalho textual omite ícone variável e caminhos internos` | pass |
| C59 | `run ui / ✓ WT15 CHAT-01.01 Markdown renderiza a semântica dos sete formatos` | pass |
| C60 | `run ui / ✓ WT15 CHAT-01.02 frase entre marcas ganha destaque` | pass |
| C61 | `run ui / ✓ WT15 CHAT-01.03 código reconhecido tem realce e cópia isolada` | pass |
| C62 | `run ui / ✓ WT16 CHAT-01.04 link seleciona arquivo correto sem duplicar a aba` | pass |
| C63 | `run ui / ✓ WT16 CHAT-01.05 arquivo indisponível mantém acesso à conversa` | pass |
| C64 | `run ui / ✓ WT15 CHAT-01.06 mensagem renderizada não executa script nem comando` | pass |
| C65 | `run ui / ✓ WT17 TERM-01.01 bloco shell compatível mostra três ícones acessíveis` | pass |
| C66 | `run ui / ✓ WT17 TERM-01.02 copiar transfere exatamente o conteúdo do bloco` | pass |
| C67 | `run ui / ✓ WT17 TERM-01.03 revisar abre novo terminal na origem e espera Enter` | pass |
| C68 | `run ui / ✓ WT17 TERM-01.04 executar abre novo terminal na origem a cada gesto` | pass |
| C69 | `run ui / ✓ WT19 REPO-01.01 picker navega no ambiente escolhido` | pass |
| C70 | `run core / ✓ WT18 REPO-01.02 catálogo deriva o nome da pasta inclusive no legado` | pass |
| C71 | `run ui / ✓ WT19 REPO-01.03 formulário elimina o campo Nome do projeto` | pass |
| C72 | `run ui / ✓ WT19 REPO-01.04 lista oferece branches locais e remotas do clone` | pass |
| C73 | `run core / ✓ WT18 REPO-01.05 cadastro só aceita branch válida da lista` | pass |
| C74 | `run ui / ✓ WT20 REUSE-01.01 menu de contexto preenche ambiente projetos e referências` | pass |
| C75 | `run ui / ✓ WT20 REUSE-01.02 nova principal herda provedor e YOLO editáveis` | pass |
| C76 | `run ui / ✓ WT20 REUSE-01.03 edições ficam no rascunho até a confirmação` | pass |
| C77 | `run ui / ✓ WT20 REUSE-01.04 criação confirmada tem nova principal e worktrees próprias` | pass |
| C78 | `run ui / ✓ WT20 REUSE-01.05 histórico contexto e arquivos locais permanecem na origem` | pass |
| C79 | `run ui / ✓ WT20 REUSE-01.06 criação direta não oferece Partir de atividade` | pass |
| Build | `npm run check` | pass |

## Output

`Run ui` - exit 0

```

  ✓  87 tests/ui/workspace.spec.ts:45:1 › WS-06 usa só a seleção e as referências confirmadas (2.3s)
  ✓  88 tests/ui/workspace.spec.ts:65:1 › retoma a adicional selecionada e abre uma principal limpa depois do reset (2.6s)
  ✓  89 tests/ui/worktrees.spec.ts:33:1 › WS-08 acrescenta repo mantendo notas e conversas (1.8s)
  ✓  90 tests/ui/worktrees.spec.ts:65:1 › TREE-05 pede escolha explícita para usar commit local (1.8s)
  ✓  91 tests/ui/worktrees.spec.ts:90:1 › TREE-06 oferece nova tentativa sem referência local (1.2s)
  ✓  92 tests/ui/worktrees.spec.ts:104:1 › TREE-12 mantém pronto utilizável ao lado da falha (1.8s)
  ✓  93 tests/ui/worktrees.spec.ts:138:1 › TREE-13 exibe referência e commit fixado (1.2s)
  ✓  94 tests/ui/worktrees.spec.ts:150:1 › WS-09 abre o arquivo escolhido com caminho visível (2.0s)

  94 passed (2.8m)
[WebServer] (node:538099) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
(node:538124) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
```

`Run core` - exit 0

```
 ✓ tests/core/lifecycle.test.ts > WT24 ARCH-01.04 exclusão manual conclui antes do vencimento 871ms
 ✓ tests/core/file-links.test.ts > WT16 normaliza caminhos Windows e WSL no ambiente da sessão 2ms
 ✓ tests/core/lifecycle.test.ts > WT25 ARCH-01.10 remoção manual e por prazo apaga a raiz e checkouts 1413ms
 ✓ tests/core/workspace-terminals.test.ts > WT12 TABS-01.07 encerrar terminal finaliza somente o PID escolhido 21ms
 ✓ tests/core/platforms.test.ts > matriz distingue Linux nativo, WSLg, alvo ausente e erro observado 1ms
 ✓ tests/core/lifecycle.test.ts > WT25 ARCH-01.11 remoção manual e por prazo expurga conversas da atividade 900ms
 ✓ tests/core/lifecycle.test.ts > WT25 ARCH-01.12 clone original conserva arquivos branch e mudanças locais 833ms
 ✓ tests/core/lifecycle.test.ts > WT25 ARCH-01.13 todas as referências de branches mantêm o mesmo commit 844ms
 ✓ tests/core/lifecycle.test.ts > WT25 ARCH-01.17 pendências aceitas permitem exclusão manual e automática 954ms
 ✓ tests/core/lifecycle.test.ts > WT25 serviço iniciado sem cliente exclui vencida e mantém arquivamento legado sem prazo 203ms

 Test Files  32 passed (32)
      Tests  103 passed (103)
   Start at  13:04:57
   Duration  28.73s (transform 17.90s, setup 0ms, collect 104.55s, tests 54.56s, environment 8ms, prepare 60.50s)
```

`Run live` - exit 0

```
../../dist/ui/assets/TerminalView-DlJ1mEwN.js   332.66 kB │ gzip:  84.39 kB
../../dist/ui/assets/index-BBbtyRPp.js          638.34 kB │ gzip: 195.08 kB
✓ built in 8.23s

> mirai@0.1.0 test:live
> node tests/live/run.mjs agent-files

codex criou numeros.csv com os bytes esperados.
codex retomou a mesma sessão, releu o CSV e gravou a alteração.
PASS WT6 AGENT-01.06 Codex escreve e relê CSV sem projeto

(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
```

`Run desktop` - exit 0

```
PASS WT14 TABS-01.13 processos com abas abertas e fechadas sobrevivem à saída
PASS WT14 TABS-01.03 reabrir Electron recupera os três tipos de aba
PASS WT14 TABS-01.17 rascunho recupera texto e estado Não salvo
PASS WT14 TABS-01.15 terminal oculto reaparece só no explorador
PASS WT14 TABS-01.14 reconexão chega ao PID original sem repetir comando
Electron reabriu a janela isolada e reencontrou o mesmo serviço.
```
