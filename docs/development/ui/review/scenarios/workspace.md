# Revisão de janela, painéis e abas

Use os cenários afetados por mudanças em barra de título, posição das laterais,
abertura, edição e persistência de abas. Veja o
[contrato da área](../../features/workspace.md) e as
[condições de revisão](../environments.md#cenários-de-recuperação).

## Faixa de abas

Em **Composições → Trabalho**, abra **Nome longo** em largura ampla e
confira se o botão Nova aba acompanha o fim do título truncado. A 320 px,
abra 20 abas e confira se a ativa e o botão permanecem acessíveis.

Em [Trabalho](../../../../../apps/ui/src/tabs/WorkspaceTabs.stories.tsx),
percorra as [abas reais](../../../../../apps/ui/src/tabs/WorkspaceTabs.tsx) com
setas e feche todas com Delete. Reabra pelo navegador de arquivos. Redimensione
o painel e atualize Git para ver espera e falha. Arraste, divisores e
persistência dependem do Electron.

Ao fechar abas, confira se Nova aba acompanha a última. Com a faixa
rolada, confira o acesso ao botão ao lado do menu de abas ocultas.

## Recuperação de abas

Simule a falha. Durante composição, Escape deve manter o aviso aberto. Fora da
composição, confira o retorno ao indicador. Reabra, acione **Verificar abas** e
confira o foco durante a espera e em **Tentar de novo** quando a aba voltar.
Repita movendo o foco durante a consulta. Use **Manter como está** e confira o
retorno à aba selecionada do painel. Nos detalhes, selecione um trecho por arraste
e clique em **Copiar diagnóstico** com a escrita bloqueada. Confira a seleção e o
cancelamento da prévia. Compare a altura da faixa antes e depois em PT e EN a 320
px. Após o build, execute `node --test apps/desktop/test/tab-recovery.mjs` em
sessão gráfica com acesso à área de transferência. O teste copia um diagnóstico
fictício. Confira a recusa de gravação em painéis divididos e na janela mínima, um
rascunho novo antes da repetição e a seleção após reiniciar. Execute
`npm run test:file-editor` para conferir resposta perdida, falha de releitura,
conflito e isolamento entre atividades.

Em sessão gráfica, execute `node --test apps/desktop/test/tab-locations.mjs` para
conferir os destinos em PT e EN. A variável `MIRAI_TAB_CAPTURES` define a pasta
opcional de capturas. Confira se a mensagem acompanha o painel ao abrir Arquivos
ou Alterações, sem duplicação, inclusive em 500 × 480 px. O ensaio usa um
repositório Git local e simula as causas no renderer.

## Edição de abas

Confira o campo vazio com F2, Enter e Escape. Simule a leitura recusada, veja os
detalhes e volte. Repita a 320 px com cores forçadas. No Electron execute
`node --test apps/desktop/test/tab-editing.mjs` para validar PT e EN, leitura
inicial, nome, salvamento, descarte, comparação, cópia e primeiro salvamento.
Confira a posição do aviso e a leitura com tecnologia assistiva. Use
`MIRAI_TAB_CAPTURES` para exportar as evidências do perfil temporário.

## Recuperação de painéis

Simule a falha ao mover e verifique as abas antes de tentar novamente. Simule a
leitura dos marcadores e confira a consulta independente. Rode
`node --test --test-concurrency=1 apps/desktop/test/panel-{recovery,drafts}.mjs`
em sessão gráfica após o build. Confira o movimento por arraste, seleção, ordem,
foco após reiniciar e cancelamento do fechamento de um rascunho.

## Recuperação Nova Aba

Tente abrir uma sessão sem o serviço. Confira o fechamento do menu e a ação de
verificação no painel. Recolha o aviso com Escape e reabra com Enter. Repita a
partir de uma atividade e confirme que a linha conserva as dimensões e o aviso
identifica a atividade. Crie um arquivo sem título e confira a recuperação na
faixa. No Electron execute `node --test apps/desktop/test/new-tab-recovery.mjs`
para conferir a criação nos dois menus, a perda de resposta e a recuperação da
aba. Verifique as quantidades de sessões e terminais depois da tentativa.

## Recuperação da janela

Confira o indicador da barra de título. Execute os ensaios do Electron em série.

```sh
node --test --test-concurrency=1 apps/desktop/test/window-recovery.mjs apps/desktop/test/window-width-recovery.mjs
```

Troque de atividade com uma aba pendente e volte à origem. Compare a seleção
visível com a restaurada ao reabrir a janela depois de uma recusa e de uma
resposta perdida. Confira o foco, a prévia do diagnóstico e a ausência de execução
duplicada de comandos do menu. Redimensione cada lateral com o armazenamento
indisponível e confirme a última largura escolhida depois de recuperar o acesso.

## Fechamento nativo

Para revisar o fechamento no Linux com X11, execute em uma sessão gráfica
isolada com GTK 3 e um diretório temporário para as capturas.

```sh
MIRAI_NATIVE_CLOSE=1 MIRAI_TAB_CAPTURES="$(mktemp -d)" node --test apps/desktop/test/close-recovery.mjs
```

Capture a caixa nativa com o sistema operacional. Compare PT e EN
com a janela normal e reduzida. Confira a ação padrão, Escape, a prévia
antes da cópia, a leitura do aviso e o tema de alto contraste do sistema.
Recuse a gravação de abas e de rascunhos. Simule a perda da resposta e
recuse também a consulta. Confira se é possível cancelar a saída, retomar o
trabalho e reencontrar o texto ao reabrir depois da recuperação.

## Redimensionamento

- Em [Ações → Redimensionamento](../../../../../apps/ui/src/tabs/Resizers.stories.tsx),
  pressione Home no divisor direito. O explorador para em 332 px. A
  conversa fica com 438 px úteis. A seta para a direita no divisor
  esquerdo mantém a navegação em 400 px.
- No Electron, abra duas sessões lado a lado em 1.680 px. Amplie a direita
  de 300 para 332 px e tente mais 1 px. Ambos os chats continuam com
  438 px. Inverta o arraste e confirme que a lateral acompanha o ponteiro.
- Com as larguras iniciais, reduza a janela para 1.600 px e estreite a
  esquerda de 400 para 340 px. Cada chat passa de 566 para 596 px. Reabra
  o explorador manualmente e confira os 444 px de cada chat.
- Configure uma proporção desigual. Passe por 944, 943 e 500 px e volte
  à largura original. Confira a seleção, a proporção e o foco. Repita com
  uma lateral fechada manualmente e em alto contraste.
