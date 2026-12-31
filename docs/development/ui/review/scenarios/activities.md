# Revisão de atividades e sessões

Use os cenários afetados por mudanças em pasta, criação, ordenação,
gerenciamento, avisos de sessão e arquivamento. Veja o
[contrato da área](../../features/activities.md) e as
[condições de revisão](../environments.md#cenários-de-recuperação).

## Pasta da atividade

Confira a quebra de um caminho longo a 320 px nos dois idiomas e em alto
contraste. Abra **Ver detalhes** pelo teclado, confira que o diagnóstico omite o
caminho, feche com Escape e ative **Verificar novamente**. Compare os retângulos
dos botões antes, durante e após a consulta lenta. Confira o indicador junto ao
caminho.

Abra **Arquivar atividade** com rascunhos e projetos sem inspeção.
Confira se o título e os botões continuam visíveis ao rolar as pendências em 320 ×
480 px. Cancele com Escape e confira o retorno de foco. Confirme e verifique o
foco no título, o indicador de espera e o bloqueio de Escape e de novo envio.
Compare as posições dos botões nas duas etapas. Em **Ações → Confirmação**, repita
a remoção de projeto após a recusa simulada para conferir a variante padrão.

No Electron, execute `node --test apps/desktop/test/activity-folder.mjs` em uma
sessão gráfica isolada. Mova a pasta temporária com um rascunho e uma edição em
memória. Confira a tela única, os atalhos, o menu de contexto, a troca durante uma
consulta lenta e o retorno à aba após restaurar a pasta. Repita com acesso negado
e com outra pasta no mesmo caminho. A falta de um arquivo isolado deve manter a
atividade acessível.

Arquive sem a pasta, reabra o app e confira que a atividade
só aparece no **Arquivo**, sem prazo de exclusão. Com a resposta de arquivamento
pendente, simule uma troca de atividade e volte. Confira que só um pedido foi
enviado. Desarquive antes de devolver a pasta. Confira o foco em **Verificar
novamente**, devolva a pasta e pressione Enter. Confira o rascunho após a
recuperação.

## Recuperação da atividade

`node --test apps/desktop/test/activity-recovery.mjs`

Recuse a prévia e a criação com projeto selecionado. Confira o título e a branch
ao retomar. Simule perda da resposta após criar uma atividade e recuse a consulta
de confirmação. Verifique se a retomada abre a atividade original e se há uma
única criação após reiniciar.

## Recuperação da escrita

`node --test apps/desktop/test/directory-access-recovery.mjs`

Em uma raiz temporária, recuse a escrita e restaure a
permissão. Confira o título preenchido em **Nova atividade**. Em **Gerenciar
atividade**, provoque falhas simultâneas na pasta da atividade e na árvore de
trabalho. Repita a verificação de uma delas e confira se o aviso da outra continua
disponível.

## Recuperação da lateral

`node --test apps/desktop/test/sidebar-recovery.mjs`

Recuse uma renomeação e compare o texto digitado com o título salvo em outra
janela. Simule uma resposta perdida. Abra o menu com Shift+F10 e recuse a criação
de sessão e terminal. Mova um item com Alt+↑ ou Alt+↓, recuse a gravação da ordem
e confira a recuperação ao reiniciar.

## Recuperação do gerenciamento

`node --test apps/desktop/test/management-recovery.mjs`

Recuse a leitura, a inclusão e a reordenação. Interrompa a resposta depois de
incluir um projeto e confirme que a verificação recupera o vínculo uma única vez.
Compare a ordem após uma alteração concorrente. Use um commit local por decisão
explícita, corrija o arquivo de origem da cópia e retome a preparação. Reconecte o
serviço e confira os projetos ao reabrir.

## Recuperação das sessões

`node --test apps/desktop/test/session-recovery.mjs`

Com duas sessões abertas, recuse um título, confira o texto digitado e abra a
outra sessão. Compare o título salvo por outra operação. Simule perda da resposta
e indisponibilidade da leitura. Verifique o resultado sem repetir a renomeação.
Recuse a alteração do nome de um terminal e confira o nome salvo. Mova uma sessão
e recuse a gravação da ordem antes de salvá-la de novo. Recuse uma decisão sobre
uma sugestão na conversa e confira o título depois de resolver a pendência e
reabrir o aplicativo.

## Recuperação do encerramento

`node --test apps/desktop/test/session-lifecycle-recovery.mjs`

Tente encerrar uma sessão com turno ativo e mensagem na fila. Acesse a conversa,
responda à pergunta pendente e interrompa a confirmação do encerramento. Verifique
a sessão antes de retomar. Recuse uma retomada e abra os detalhes no diálogo.
Depois de recuperar a sessão, confira o histórico e a aba ao reiniciar.

## Recuperação do arquivo

`node --test apps/desktop/test/archive-recovery.mjs`

Corrija o prazo de zero para 21 dias. Recuse a prévia e impeça a inspeção de um
projeto. Confira o nome exibido, recupere a pasta e atualize as pendências. Crie
um arquivo antes de confirmar. Revise a prévia atualizada, interrompa a resposta
do arquivamento e consulte o resultado. Recuse uma restauração, retome a atividade
e confirme que as alterações locais permaneceram após o reinício.

## Recuperação da memória

`node --test apps/desktop/test/memory-recovery.mjs`

Recuse a leitura, interrompa a geração e simule falha de autenticação. Autorize
outra tentativa, edite o rascunho e recuse a aprovação. Confira o texto após
perder a resposta e reabrir o aplicativo. Em outra atividade, dispense a memória
durante a revisão e compare o texto local com a decisão salva.

## Recuperação da limpeza

`node --test apps/desktop/test/cleanup-recovery.mjs`

Recuse a leitura e a gravação do prazo. Após uma falha do agendador, consulte o
estado e confira que nenhuma pasta foi removida. Em pastas descartáveis, recuse a
remoção individual e altere uma pasta depois da prévia de limpeza em lote. Confira
o motivo da preservação. Interrompa a resposta da limpeza e verifique o pedido
original. Confira os clones e o arquivo local ao reiniciar.

## Recuperação da exclusão

`node --test apps/desktop/test/deletion-recovery.mjs`

Use uma atividade descartável. Abra a prévia de limpeza e cancele o diálogo de
exclusão. Confira a recusa após uma mudança de identidade da pasta ou do
arquivamento. Simule a perda da resposta e a indisponibilidade da consulta.
Verifique o resultado sem repetir a exclusão e confira as demais atividades ao
reiniciar.

## Avisos de sessão

Em **Composições → Atividades**, abra **Busca** e confira o destaque
em **Testar atalhos**. Selecione a sessão pelo teclado. Confira a leitura
da linha, o foco, o alto contraste e o movimento reduzido nos dois idiomas.
Nas seis paletas, confira o contraste do título da atividade selecionada
e de **Aprovação pendente** com o destaque na intensidade máxima.

No Electron, abra a segunda sessão de uma atividade e troque de atividade.
Termine um turno da primeira sessão. Ao voltar, a segunda continua aberta
e a primeira pisca até ser selecionada. Confira a mesma situação com a
atividade recolhida, abas divididas e janela estreita. Com a janela em
foco, as sessões visíveis ficam em silêncio. Teste também falha, pergunta,
aprovação, interrupção e uma fila com duas mensagens.
Com dois pedidos pendentes na mesma sessão fora de vista, expire o mais
recente. Confira que o anterior continua destacado sem novo aviso do sistema.

Em **Composições → Notificações do sistema**, percorra as quatro opções
pelo teclado nos dois idiomas. Confira a descrição e a largura do seletor.
No Electron, abra **Configurações → Sessões**. Com **Atividade fora de
foco**, confira os avisos ao trocar de atividade e ao abrir **Arquivadas**
sem selecionar uma atividade. Nessa tela, o aviso da conversa anterior
deve permanecer até a leitura. Clique na notificação e confirme que ela
abre a sessão. Se outra sessão da mesma atividade tiver um aviso, confira
que apenas essa sessão continua piscando e o cabeçalho parou.
Com **Sessão fora de foco**, teste outra sessão da mesma
atividade e depois duas conversas visíveis lado a lado. Selecione
**Desativadas**, minimize a janela e confira que apenas as listas avisam.
Reabra o Mirai, verifique a escolha salva e restaure o padrão **Mirai
fora de foco**. A troca de opção deve manter os destaques sem repetir avisos.

Minimize o Mirai e clique na notificação do sistema. Confira a restauração
da janela, a sessão aberta e o fim do destaque. Repita com a entrega
bloqueada e verifique a lista. Reabra o aplicativo e confirme que o
histórico não produz avisos antigos.

No Windows, confira o nome **Mirai** e a andorinha no cabeçalho do
aviso. Troque de tema sem reiniciar, gere outro aviso e compare o
ícone com **Ações → Marca**. Repita com destaque personalizado e após
reabrir. Teste a instalação e o `npm start` com temas diferentes,
mantendo separados os dois remetentes nas configurações do Windows.

```sh
node --test apps/desktop/test/session-notifications.mjs
```
