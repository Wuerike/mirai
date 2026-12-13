# Roteiro de testes manuais do Mirai

Use uma atividade de teste com dois projetos Git locais. Em um deles, faça um commit inicial com um arquivo de texto de várias linhas, um arquivo vazio e uma pasta com um único arquivo. Assim dá para testar exclusão, restauração, movimentação e descarte sem mexer no trabalho em andamento. Para os testes entre agentes neste PC, use Codex no WSL e OpenCode no Windows pelo PowerShell.

## 1. Abrir uma sessão, enviar mensagens e dar um nome

- [ ] Em **Configurações → Sessões**, escolha o Codex como agente padrão. Abra duas sessões. A primeira deve começar com Codex selecionado. Na segunda, escolha OpenCode antes de enviar. Peça uma resposta curta em cada uma e confira a identificação de quem respondeu.
- [ ] Em uma sessão nova com nome genérico, envie “Revise o fluxo de arquivamento da atividade”. Sua mensagem deve aparecer imediatamente, mesmo enquanto o agente conecta. Envie outras duas mensagens numeradas. Cada texto deve aparecer uma vez e na ordem de envio, inclusive depois da confirmação do serviço.
- [ ] Confira se a primeira mensagem gera uma sugestão de título relacionada ao assunto. Aceite a sugestão, feche a aba e reabra a sessão. Confira o mesmo nome na aba e na lista lateral.
- [ ] Repita em sessões novas. Em uma, edite a sugestão antes de aceitar. Em outra, dispense-a e envie outra mensagem. O nome editado deve persistir e a sugestão dispensada deve aparecer uma única vez. Se renomear manualmente enquanto a sugestão é preparada, o nome escolhido deve prevalecer.
- [ ] Escolha Claude Code sem login e envie um texto reconhecível. Confira se a falha identifica o provedor e se o texto continua disponível para nova tentativa. Com GitHub Copilot, confira a resposta identificada se houver cota ou o erro correspondente se ela estiver esgotada.
- [ ] Se houver uma conversa Claude anterior à atualização, reabra-a e confira o histórico existente.

## 2. Trocar de agente na mesma conversa

- [ ] Peça ao Codex que registre uma decisão, por exemplo “O relatório terá duas colunas”. Ao terminar o turno, selecione OpenCode. Confira origem, destino e a prévia editável com objetivo, decisões, arquivos, resultados e pendências conhecidos.
- [ ] Edite a prévia e **cancele**. O Codex deve continuar ativo na mesma aba, sem envio ao OpenCode.
- [ ] Abra a troca novamente e acrescente à prévia uma instrução fácil de verificar, como “Use o identificador LIMA-42”. Confirme. Confira uma única passagem registrada, peça ao OpenCode que informe o identificador e confira a resposta. O texto compartilhado deve corresponder à versão confirmada. A mesma aba deve mostrar também as mensagens anteriores do Codex.
- [ ] Feche e reabra a sessão. Confira a atividade, o agente ativo, a passagem e o histórico dos dois agentes. Volte ao Codex. Quando a conversa nativa estiver disponível, o Mirai deve oferecer retomá-la e mostrar na prévia as novidades desde a participação anterior dele.
- [ ] Tente trocar durante uma resposta e, separadamente, enquanto houver aprovação de ferramenta pendente. O Mirai deve explicar o que aguarda e liberar a troca depois da resolução.
- [ ] Se o agente de origem estiver indisponível, abra a troca e componha a passagem manualmente ou selecione mensagens. Se a retomada de uma conversa nativa falhar, confira se aparece uma nova prévia para confirmar antes de o Mirai abrir outra conversa no provedor.

## 3. Atribuir trabalho a uma sessão filha

- [ ] Na sessão principal, peça “Delegue a uma sessão filha a tarefa de responder apenas ‘Oi’”. Abra a filha pelo vínculo da atribuição. Confira que o resultado chega uma única vez à origem, que a tarefa fica concluída e que reabrir a origem preserva essa entrega única.
- [ ] Feche apenas a aba da filha e reabra-a. A sessão deve continuar acessível. Depois da entrega, use a ação de encerrar a sessão. Sem pendências, um único acionamento deve bastar.
- [ ] Delegue outra tarefa e peça que a filha faça uma pergunta antes de terminar. Tente encerrar com a pergunta pendente. A interface deve mostrar a pendência uma vez. Use **Resolver pendência**, responda no local indicado e conclua. Repita com a janela estreita para conferir que a pergunta e o campo de resposta continuam acessíveis.

## 4. Escrita na pasta da atividade e nos projetos

- [ ] No modo **Editar na atividade**, peça “Crie teste-mirai.csv na raiz desta atividade com duas colunas e duas linhas de dados. Reabra o arquivo e mostre o caminho e o conteúdo lido”. Abra o CSV em **Arquivos** e compare. Repita indicando explicitamente a pasta de um projeto da atividade.
- [ ] Troque de Codex para OpenCode na mesma sessão e peça que acrescente uma linha ao CSV autorizado. Confira a linha no arquivo em disco. Repita em modo somente leitura e verifique se a recusa identifica o modo.
- [ ] Teste uma ferramenta que exige aprovação e um arquivo reservado por outra atribuição de edição. Confira se cada bloqueio explica a própria causa e se trocar de agente preserva a restrição.
- [ ] Se tiver uma pasta de teste sem permissão de escrita para o serviço, configure-a como destino. Confira o caminho e a causa na interface. Corrija a permissão dessa pasta ou selecione uma gravável, use **Revalidar acesso** e repita o teste do CSV.
- [ ] Para validar instalação, use uma raiz de teste em uma instalação Linux com o pacote `.deb`. Confira que o serviço consegue criar, ler e remover o arquivo de diagnóstico. Repita na primeira inicialização via npm, ao trocar a raiz e ao preparar uma atividade ou checkout. A pasta precisa estar gravável para o usuário do serviço e a verificação deve limpar o arquivo temporário. Eventuais ajustes de instalação devem ficar restritos à pasta administrada.

## 5. Terminal e tempo de resposta

- [ ] Abra o terminal, digite devagar e depois rapidamente. O eco deve acompanhar as teclas. Digite parte de uma palavra, cole o restante e confira a sequência recebida pelo shell.
- [ ] No Bash, execute `read -rs linha`, digite e cole um texto fictício, pressione Enter e execute `echo "$linha"`. A entrada deve ficar oculta durante a leitura e aparecer completa e em ordem no resultado.
- [ ] Para comparar desempenho, separe a primeira mensagem de sessões novas das mensagens em conversa já aberta. As metas do ensaio local são até **100 ms** para aparecer o texto do chat e até **50 ms** para aparecer o caractere devolvido pelo terminal, no percentil 95 de 30 amostras por cenário. O tempo de resposta do agente é medido à parte.

## 6. Uso das assinaturas no rodapé

- [ ] Confira as assinaturas detectadas. Quando houver várias janelas de uso, compare o percentual do rodapé com a janela de maior utilização. Para contas que informam apenas créditos, confira a métrica fornecida.
- [ ] Abra os detalhes e confira a conta, as janelas, as renovações e os saldos disponíveis. Atualize uma conta e confira as demais. Teste também abrir pelo teclado e fechar com Esc.
- [ ] Se uma consulta falhar, confira a indicação de dado desatualizado ou indisponível. Um zero informado pela conta deve aparecer como zero. A presença isolada de um executável, sem evidência de assinatura, deve ser insuficiente para acrescentar uma assinatura ao rodapé.

## 7. Ordem dos projetos e revisão Git

- [ ] Em **Gerenciar atividade**, inverta dois projetos. Confira a nova ordem em **Arquivos**, **Alterações** e **Verificações** e reabra a atividade. A raiz da atividade deve continuar fixa. Em uma atividade antiga ainda não reordenada, confira a ordem anterior.
- [ ] Exclua o único arquivo de uma pasta rastreada. Em **Arquivos**, a pasta e o arquivo devem continuar visíveis, com nome tachado, vermelho no tema padrão e marcador **D**. Clique nele para abrir o diff da exclusão. Faça stage e abra-o de novo para conferir a versão correta.
- [ ] Restaure o arquivo e confira que o **D** desaparece. No projeto descartável, repita a exclusão e faça commit. O caminho deve então sair da árvore.
- [ ] Crie um arquivo, modifique outro e prepare uma das mudanças para commit. Compare as cores dos nomes e os marcadores em **Arquivos** e **Alterações**. Confira também os estados de exclusão, renomeação e, se disponível, conflito.
- [ ] Mova ou renomeie um arquivo de conteúdo único, sem editá-lo. Em **Alterações**, confira uma renomeação com os caminhos antigo e novo. Faça stage e unstage pela interface. Os dois caminhos devem mudar de grupo juntos. Repita com arquivo vazio de conteúdo único e nome com espaços.
- [ ] Renomeie um arquivo longo e edite só uma linha. Quando o Git reconhecer a renomeação, o diff deve destacar a linha editada. Em outro teste, deixe duas origens idênticas possíveis. Se o Git não resolver a origem, o Mirai deve exibir as entradas separadas.
- [ ] Faça alterações nos dois projetos. Confira agrupamento por projeto e por estado, contagens, caminhos e ações de stage e unstage. Se houver conflito, confira o grupo correspondente. Acione descarte e cancele. O conteúdo deve continuar no disco.

## 8. Diffs no arquivo, no projeto e no chat

- [ ] Abra um diff de arquivo e alterne entre **Unificado** e **Lado a lado**. Compare as linhas adicionadas e removidas. Abra o diff do projeto e um cartão de edição no chat. A disposição escolhida deve acompanhar você e persistir ao reabrir o app.
- [ ] Abra um diff com linhas longas e mais linhas do que cabem na janela. No editor Monaco, role, selecione e copie texto de ambos os lados. Confira o início e o fim das mudanças.
- [ ] Abra um cartão de chat com apenas trechos de uma edição. Alterne os modos e confira a numeração e os intervalos omitidos. Abra o arquivo pelo cartão e confira o projeto correto, inclusive se houver outro arquivo de mesmo nome na atividade.
- [ ] Abra a alteração de um arquivo binário. Confira a indicação de que o diff textual está indisponível.

## 9. Idioma, aparência e atalhos

- [ ] Em um perfil novo, confira o inglês inicial. Em **Settings → Sessions → Language**, escolha **Português (Brasil)**. Percorra menus nativos, configurações, chat, ferramentas e mensagens de erro. Feche e reabra o app. O idioma deve persistir, e mensagens de usuários e agentes, nomes escolhidos e conteúdo dos arquivos devem manter o texto original.
- [ ] Em **Configurações → Aparência**, experimente os temas escuro, claro e de alto contraste. Personalize fundo, texto, destaque e cores Git. Confira a aplicação no editor, nos diffs, no terminal e nas duas listas de arquivos. Reabra o app e depois restaure os padrões.
- [ ] Em **Configurações → Atalhos**, busque um comando do app e outro de editor. Confira ação, contexto e combinação da plataforma. Troque uma combinação, teste a nova e a antiga no contexto indicado e reinicie. A nova deve continuar ativa.
- [ ] Tente atribuir a dois comandos uma combinação conflitante. O Mirai deve identificar o conflito antes de substituir o vínculo existente. Restaure os padrões e teste a combinação original.
- [ ] Com uma linha longa em foco, pressione **Alt+Z** duas vezes no editor e nos diffs unificado e lado a lado. Confira também um cartão com trecho parcial. A linha deve quebrar visualmente e voltar ao estado anterior sem alterar o arquivo.
- [ ] Com o terminal Bash em foco, experimente **Ctrl+W** para apagar a palavra anterior, **Ctrl+R** para buscar no histórico e **Ctrl+C** para interromper. As teclas devem chegar ao shell.

## 10. Memória no arquivamento

- [ ] Abra o guia de memória pelo README e compare-o com o painel de arquivamento de uma atividade descartável. A entrega desta área foi a documentação do fluxo existente. [Memória no arquivamento](memoria-no-arquivamento.md)
- [ ] Sem login no Claude, escolha **Arquivar sem memória** e confira a atividade arquivada. Se testar a geração e ela falhar, confira as opções para tentar novamente ou dispensar a memória.
- [ ] Se houver Claude autenticado, autorize a geração em uma atividade com histórico fictício. Revise o rascunho, edite uma frase, aprove e confira o texto salvo. Em outra atividade, teste descartar. Confira também o prazo inicial de exclusão de 15 dias e a opção de desarquivar.

O cadastro de projeto e a abertura de tarefa por link do GitHub ficaram fora desta entrega por decisão de escopo.
