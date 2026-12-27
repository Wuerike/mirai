# Comandos dos agentes no Mirai

O menu combina os painéis locais com o catálogo da sessão. O catálogo pode
mudar conforme a versão do cliente, conta, diretório, extensões e modo de
acesso. Comandos exclusivos da interface do terminal podem ficar de fora.

Todos os agentes oferecem `/mcp`, `/skills`, `/status` e `/model`.
O último abre o seletor de modelo e esforço do Mirai. Os quatro atalhos
são locais e podem ser usados mesmo quando o catálogo nativo está vazio.

| Agente | Como o Mirai encontra skills |
| --- | --- |
| Codex | Consulta própria por caminho e origem. Aceita menções no texto. |
| Claude Code | Cruza os comandos anunciados com os metadados de contexto do Claude ao abrir o painel. Exibe o caminho quando disponível. |
| Copilot | Identifica a indicação `instructions for the skill` no argumento do catálogo. |
| OpenCode | Recebe comandos e skills juntos, sem tipo ou caminho. Em Pedir aprovação o painel explica a restrição. |
| Antigravity | Usa os comandos anunciados pela sessão autenticada. O catálogo real ainda precisa de validação. |

Sem conexão ativa, o Mirai consulta as skills do Codex em um processo
restrito, sem criar uma conversa nativa. Os painéis de status e MCP podem
precisar de uma conexão. Abrir esses painéis mantém a sessão no estado
de criação até o primeiro uso.

Fora do Codex, o painel **Skills e comandos** insere `/nome ` para completar
os argumentos antes do envio. **Só skills** aparece apenas quando há
identificação positiva. Se o cliente omitir os metadados, a pesquisa continua
disponível no catálogo combinado. No OpenCode, templates podem executar shell
antes da aprovação. O Mirai mantém os comandos nativos desativados nesse modo.

O status apresenta a sessão do Mirai e os dados de uso disponíveis.
No Claude e no Copilot, `/usage` e `/context` abrem o status. O Copilot aceita
também `/session`. No Claude, `/effort` abre o seletor de modelo e
`/reload-skills` abre o catálogo atualizado.

## Servidores MCP

O Codex mantém o gerenciamento de conexões e ferramentas. O Claude consulta
servidores e ferramentas da sessão. Os outros três clientes mostram o que
está configurado, com atualização manual. A sessão pode restringir os
servidores disponíveis. O card apresenta o estado **Configurado** ou
**Desativado** sem presumir conectividade.

- [Copilot](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference)
  usa `copilot mcp list --json`. O painel também permite inserir `/mcp list`
  ou `/mcp show nome` para consulta na conversa quando a sessão anuncia `mcp`.
- [Antigravity](https://antigravity.google/docs/mcp/) usa `agy mcp list`.
  A versão 1.6.4 retorna uma tabela. O serviço descarta a coluna de comando e URL.
- [OpenCode](https://opencode.ai/docs/mcp-servers) aceita também `/mcps`.
  O serviço lê `opencode.json` e `opencode.jsonc` do perfil e, em Acesso total,
  do projeto. A listagem administrativa da CLI pode executar servidores locais,
  inclusive com `--pure`. A leitura estática omite configurações remotas,
  plugins e expansão de variáveis. A consulta requer uma instalação nativa
  quando o serviço Linux roda no WSL.

Os três leitores devolvem apenas nome, transporte e estado de configuração.
As consultas foram testadas com perfis descartáveis e sem assinatura.

## Inventário observado

Levantamento local em sessões descartáveis, sem enviar prompts. A lista abaixo
separa comandos nativos mantidos de comandos substituídos ou bloqueados.
Skills e comandos definidos pelo usuário variam por projeto.

- **Claude Code 2.1.358** anunciou `/code-review`, `/deep-research`, `/design-sync`,
  `/dataviz`, `/verify`, `/debug`, `/simplify`, `/batch`, `/doctor`, `/claude-api`,
  `/workflow-authoring`, `/run`, `/run-skill-generator`, `/plugin-authoring`,
  `/agents`, `/focus`, `/init`, `/security-review`, `/insights`, `/recap`,
  `/list-agents` e `/team-onboarding`. A consulta de contexto identificou
  uma skill de teste em `.claude/skills`.
- **Copilot 1.0.129** anunciou `/blame`, `/chronicle`, `/index`, `/init`,
  `/list-dirs`, `/memory`, `/research`, `/review`, `/rubber-duck`,
  `/security-review`, `/subconscious` e skills de teste em `.agents`,
  `.claude` e `.github`.
- **OpenCode 1.19.6** anunciou `/customize-opencode`, `/init`, `/review`,
  um comando local e skills em `.agents`, `.claude` e `.opencode`.
- **Antigravity 1.6.4** exigiu login antes de fornecer comandos. O catálogo
  de comandos foi simulado. A listagem administrativa MCP funcionou sem login.

## Proteções de sessão

A [política compartilhada](../../packages/contracts/src/composerCommands.ts)
reserva nomes exatos no início da mensagem. Vale para menu, digitação direta
e fila. Um comando de projeto com o mesmo nome também fica reservado.
Na fila, uma edição com comando reservado preserva o texto anterior.
Se um item antigo já contiver esse comando, a fila pausa antes de registrar
a mensagem no histórico. Edite ou remova o item e retome a fila.
Caminhos como `/equipe/plan` e menções no meio de uma frase continuam literais.

- A base do Codex bloqueia `/plan`, `/compact`, `/goal`, `/rename` e `/logout`.
- Nos demais agentes, o Mirai também reserva criação, limpeza, retomada,
  bifurcação e saída da sessão, incluindo `/new`, `/clear` e `/resume`.
- No Claude, bloqueia mudanças de configuração, acesso remoto, permissões e
  automações como `/update-config`, `/remote-control` e `/loop`.
- No Copilot, bloqueia mudanças de diretório, permissões, compartilhamento,
  plugins e agendamento, incluindo `/cwd`, `/allow-all`, `/share` e `/every`.
- No OpenCode, reserva também `/undo`, `/redo`, `/share` e `/unshare`.
  No Antigravity, reserva `/mode`, `/permissions`, `/remote` e `/share`
  preventivamente.

O bloqueio por nome complementa os controles de acesso. Um comando de projeto
pode executar ações próprias, mesmo com outro nome.
