# Revisão de UI do Mirai

Consulte o [guia de desenvolvimento](ui-development.md),
os [contratos e exemplos](design-system.md) e a
[API pública](../../apps/ui/src/ui/index.ts). Siga os
[comandos de revisão manual](validation.md#revisão-manual-da-interface)
pertinentes ao risco.

## Contexto do Mirai

- No Storybook, compare as histórias afetadas com os contratos em largura
  normal e em 320 px. Use o Electron para janelas, atalhos nativos, arraste,
  persistência e integrações com Git, Monaco e xterm.
  Para inspeção programática, use o [ambiente isolado](../../apps/desktop/review/harness.mjs).
- Para telas ou mudanças de texto ou largura, compare português e inglês.
  Para mudanças compartilhadas, varie região
  e densidade e inclua alto contraste. Compare ações equivalentes, como
  fechar no chat, abas, editor, explorador e ajustes. Para escala, escolha
  100%, 125%, 150% ou 200% pelo risco.
- Ao revisar a marca, alterne os temas e personalize a cor de destaque. Confira a pena solta na barra de título e o ícone da janela no Windows e no Linux. O ícone dos instaladores permanece em Midori claro.
  No Windows com o Mirai instalado, confira se `npm start` abre em um grupo separado na barra de tarefas.
- Para temas, percorra chat, área densa, formulário, Git, editor, diff e
  terminal. Em `full`, cubra todas as paletas de [Aparência](../../apps/ui/src/settings/appearance.ts).
- No desktop, considere cliques central e direito, IME, arraste, atalhos,
  janela inativa e transições de foco entre editor, terminal e painéis.
  Para desempenho, inclua árvores, editores e conversas longas.
- Para [tokens e layout](design-system.md#tokens-e-layout),
  inspecione CSS e TS. Em auditoria de seletores de valor, por exemplo,
  cruze a busca abaixo com ações traduzidas, histórias e usos indiretos.

```sh
rg -n 'SearchChoice|MenuOption|<Select|<select|combobox|listbox|aria-selected|data-active' apps/ui/src
rg -n 'choice|option|listbox|aria-selected' apps/ui/src apps/desktop/src
```

Em **Composições → Trabalho**, abra e feche abas e confira se o botão Nova aba
acompanha a última. Abra 20 abas, role a faixa e verifique se o botão continua
acessível ao lado do menu de abas ocultas.

Em **Ações → Catálogo**, conclua a detecção e confira os cinco nomes completos
na lateral em 800 e 556 px de conversa. Em 555 e 320 px, abra o menu de agentes.

Ao revisar o catálogo de modelos, compare o compositor, a configuração inicial
e os ajustes de sessão. Confira se descrições longas ocupam uma linha com
reticências e se o texto completo aparece ao passar o ponteiro. Pesquise e altere o esforço pelas setas. Verifique
os favoritos no compositor. No guia e nos ajustes, confira a busca sem estrelas
e a seleção direta na página. Confira as três etapas do guia, a ordem alfabética
em cada grupo de agentes e a troca da lista pelo menu em largura reduzida.
Abra o guia em Sessões e troque de agente e modelo. Confira a altura estável
do seletor, a ausência de moldura e a atualização do fundo só ao fechar.
Compare respostas imediatas e demoradas de modelos e esforço. O indicador
deve aparecer centralizado apenas quando a coluna sem dados esperar 200 ms.
No OpenCode, selecione Enhanced com esforço alto e atrase a consulta de
Plain. Confira a espera e o retorno ao esforço padrão após a resposta.
Em alto contraste com movimento reduzido, confira a abertura do indicador
e o sinal de menos dos agentes ausentes na lista e no menu.
Abra o guia com uma prévia de agente ausente em Sessões. Detecte esse agente
no guia e salve outro modelo do agente original. Feche e reabra o guia
para confirmar que a prévia não substituiu a escolha.
Selecione um agente ausente em cinza e confira se o padrão foi preservado e se o
painel informa a ausência sem oferecer instalação. Confira o login de um
cliente detectado e a nova detecção após uma instalação externa.
Atrase dois agentes na primeira detecção e na repetição. Confira o carregamento
inicial e, na repetição, a ordem estável até a última resposta.
Simule uma falha de outro agente após o Codex ficar pronto. Confira se o
catálogo continua acessível e se o aviso aparece no agente que falhou.
Nos ajustes, restaure agente, modelo e esforço.
Confira a persistência dos padrões ao reabrir e o descarte de uma escolha
pendente no compositor com Escape.

Em Configurações, execute `node --test apps/desktop/test/settings.mjs` após o build.
Role Atalhos e busque “editor” na lateral. Troque a consulta por “terminal” e
confira o topo e o foco. Em Editor e terminal, informe zero, saia do campo e
volte ao tamanho de fonte original. Confira se o alerta desaparece e a descrição
continua vinculada. Compare com o prazo de Arquivamento. Em Aparência e idioma,
altere a posição da atividade e confira se Cores permanece no lugar.

Em **Composições → Reconexão**, confira Histórico, Login, Inicialização e Falha
em português e inglês, com 320 e 1440 px de largura e em alto contraste.
Use Tab e Enter para abrir os detalhes e acessar as ações. Confira se o
texto quebra sem ocultar os botões. Execute
`node --test apps/desktop/test/composer-commands.mjs` após o build.
Na janela mínima, acompanhe a mudança de causa entre tentativas e confira
se o aviso some e o rascunho permanece ao reconectar.

Em **Composições → Comandos → Comandos**, digite `/mcp`, `/skills` e `/status`
e pressione Enter. Com o painel aberto, redimensione a conversa pelos dois
lados de 532 px de largura e 448 px de altura. Compare as bordas com o
compositor em 800 px e na janela mínima do Electron (500 × 480 px).
Confira título, fechamento, rolagem até a última ação e foco após Escape.
Filtre e selecione uma skill, use Tab nos argumentos MCP e atualize o status.
Com resposta demorada, acione Atualizar pelo teclado e confira se o foco
permanece no botão. No Copilot, confira se as ações de inserção permanecem
visíveis e desabilitadas durante a consulta. Em 320 px, confira o rótulo
Atualizar em uma linha.
No teste do Electron, inicie o login MCP simulado e reconecte o Codex com
o painel aberto. Volte ao mesmo servidor e confira se o link antigo sumiu.
Repita nas variantes dos demais agentes conforme a [matriz](agent-commands.md).
Confira o filtro Só skills quando disponível, a inserção sem envio, o seletor
de modelo com `/model` nos cinco agentes e o aviso do OpenCode em Pedir aprovação.
Feche o seletor com Escape e reabra imediatamente com `/model`. A digitação
deve ir para a busca do seletor em todas as tentativas.
Em `/mcp`, alterne servidores, confira Configurado e Desativado e teste a
inserção de `/mcp show` no Copilot sem enviar a mensagem. Em **Copilot sem
comando MCP**, confirme que a lista de servidores e Atualizar continuam
disponíveis e que as ações de inserir `/mcp list` e `/mcp show` estão ausentes.

Na história **Segmentos**, alterne a visualização com teclado, confira o
nome acessível quando o texto estiver oculto e teste o bloqueio antes de
executar a consulta. Compare a troca de modo no editor, no diff, no uso da
assinatura e em MCP. Em **Trabalho**, meça o fechamento de aba com e sem
edição e os gatilhos dos menus. Em **Menus**, varie apenas o recuo do
painel e confirme que a altura das opções permanece estável.

Em **Composições → Comandos**, no Claude, digite `/usage` e pressione Enter. Confira o status, feche com Escape e repita com seta para baixo e Enter. Confira a inserção de `/usage-report` sem envio.

## Escolha do alcance

Reconstrua a tarefa e o resultado esperado a partir do pedido, das decisões
aprovadas, dos exemplos e de uma região equivalente. Retome achados e
cobertura anterior. Consulte as mudanças relevantes, inclusive arquivos novos.
Em auditoria, investigue também fora do diff. Prefira uma segunda leitura em
contexto limpo quando possível.

Informe modo, estados e limites. Use o menor alcance que cubra o pedido.
Amplie por risco ou mudança compartilhada e explique o motivo.

| Modo | Pergunta e condição de saída |
|---|---|
| `quick` | O ajuste preserva a interação? Confira o estado afetado e uma interação vizinha em uma passagem. Recheque uma vez se houver correção. |
| `feature` | A pessoa consegue concluir a tarefa? Percorra entrada, resultado, cancelamento, espera, vazio, bloqueio, erro, recuperação e reabertura aplicáveis. Confira foco e estado final. |
| `screen` | A tela continua utilizável? Compare hierarquia, ações, rolagem e sobreposições em larguras crítica e ampla, com painéis reduzidos e textos longos nos idiomas relevantes. |
| `component` | A mudança compartilhada funciona em outros usos? Compare contrato, exemplo, variantes e pelo menos dois consumidores em regiões ou densidades distintas. Inclua alto contraste e registre se não puder verificá-lo. Se houver menos usos, confira todos e informe o limite. |
| `category` | Quais equivalentes escapam ao padrão? Inventarie por finalidade em todo o escopo, incluindo alternativas locais e nativas. Classifique a cobertura de cada ocorrência e justifique exceções. |
| `theme` | O tema preserva os papéis de cor? Percorra as superfícies representativas nos temas solicitados. Confira seleção, foco, bordas, avisos, bloqueio e personalizações. Relate lacunas por tema. |
| `full` | Que inconsistências atravessam áreas? Liste áreas, estados e riscos. Percorra os seis focos, os fluxos críticos na plataforma real e todos os temas suportados. Registre evidência ou lacuna por superfície e tema. |

## Passagem comum

1. Localize o uso real, o contrato e o exemplo. Para inventários, siga
   exportações, imports, aliases e wrappers. Cruze com uma busca independente
   por ação, rótulo traduzido, ícone, controle nativo, papel acessível,
   evento ou estilo. Confronte contagens, exceções e histórias.
2. Abra o estado afetado com dados seguros. Compare o resultado renderizado
   com o exemplo e o uso equivalente. Exercite integrações no ambiente real.
   Se só houver código, registre a validação visual pendente.
3. Reproduza a tarefa. Observe legibilidade, cortes, teclado, retorno de foco,
   contraste e resposta à ação.
   Distinga texto visível exigido, dica, nome acessível, estado anunciado e
   comando executado. Inspecione árvore acessível, caixas e estilos computados
   se houver dúvida. Preserve evidências sem dados pessoais.
4. Em implementação, corrija a causa dentro do escopo e repita o cenário.
   Em auditoria somente de leitura, relate. Separe quebra de contrato,
   decisão visual em aberto e sugestão. Consulte referências aprovadas e
   leve escolhas novas de identidade ao responsável.

## Seis focos conforme o risco

Em `quick`, escolha só os itens ligados à mudança. Em `full`, percorra os seis.

1. **Reutilização.** Compare API, variantes e estilos locais. Rastreie medidas
   da escala ao papel semântico e ao controle. Procure redefinições, seletores
   internos e valores duplicados. Ao investigar acoplamento, varie um papel
   em cópia descartável e compare um consumidor afetado e outro independente.
2. **Geometria e densidade.** Meça alvo, desenho, alinhamento óptico,
   grupos e colunas. Teste menus nas bordas e após redimensionar.
   Diferencie zoom da aplicação, emulação e escala do sistema.
3. **Hierarquia e idioma.** Confira prioridade, truncamento e quebras com
   textos longos. Varie a largura do conteúdo além da janela.
4. **Interação.** Confira ponteiro, teclado, toque e gestos aplicáveis.
   Teste tabulação, setas, Home, End, Escape, confirmação, bloqueio de
   envio duplo e retorno de foco. Em listas, intercale grupos, filtre,
   esvazie e reabra. Compare ordem renderizada, destaque, rolagem, opção
   referenciada, prévia, seleção persistida e valor confirmado.
5. **Temas e acessibilidade.** Use WCAG 2.2 AA como referência. Confira
   contraste, sinais além da cor, alvos, foco, ordem de leitura e movimento
   reduzido. Compare normal, hover, foco, pressionado, desabilitado e espera.
   Diferencie automação, inspeção da árvore e uso de tecnologia assistiva.
6. **Coerência entre áreas.** Compare ações equivalentes. Confirme o motivo
   de diferenças intencionais. Retome casos antigos afetados por mudanças
   compartilhadas mesmo fora da área de origem.

Para risco de desempenho, observe listas extensas, digitação, troca de tema
e redimensionamento. Se houver lentidão ou mudança estrutural relevante,
investigue renderizações, quantidade de elementos e tamanho do pacote.

## Resultado e continuidade

Encerre ao percorrer os focos definidos ou identificar impedimentos.
Registre na tarefa, de forma proporcional ao alcance, os seguintes dados.

- Modo, escopo e ambiente relevante (plataforma, tema, idioma, largura e escala).
- Usos encontrados, só inspecionados, exercitados e pendentes, com limites da amostra.
- Para cada achado, classificação, local, estado, passos, observado, esperado
  com referência, impacto, evidência, correção proposta ou aplicada e rechecagem.
- Lacunas e próximo cenário reproduzível. Uma revisão curta pode caber em
  poucas linhas. Evite concluir conformidade geral por uma amostra.

Transfira decisões duráveis para contratos e exemplos. Se um problema
escapar ou voltar, investigue a causa, melhore o exemplo ou este roteiro
e teste a mudança em caso conhecido e controle válido. Ao mudar o alcance
do roteiro, exercite uma alteração pequena e uma auditoria de categoria.
Confira se outra sessão consegue identificar a cobertura e retomar lacunas.

## Atualização da base Git

Em perfil descartável, abra Alterações com um projeto local e outro com commits remotos. Cancele a prévia e confira o índice. Atualize com stash e provoque conflito. Confira a aba de diff em 500 × 480, teclado, rolagem e foco após cancelar o aborto. Reabra a atividade, combine trechos e conclua. Confira que um conflito do stash troca os rótulos e mantém o commit integrado. Repita o aborto em outro projeto.

Com agente simulado, abra Resolver com IA, compare as duas versões, aprove um trecho, edite outro no Monaco e aplique o lote. Confira o aviso de sugestão desatualizada e a preservação da edição manual.
