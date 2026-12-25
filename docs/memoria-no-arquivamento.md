# Memória da atividade no arquivamento

A memória é um resumo das conversas de uma atividade. Você autoriza a leitura pelo Claude, revisa o rascunho e escolhe o texto que o Mirai guarda. A memória aprovada acompanha a atividade até sua exclusão definitiva.

## Arquivar e gerar

1. No painel de arquivamento, confira **Excluir após (dias)**. O padrão inicial é 15 dias. Você pode alterá-lo em **Prazo padrão de exclusão**.
2. Escolha **Autorizar e gerar memória**. Essa ação autoriza o envio dos registros das conversas da atividade ao Claude, inclusive das conversas anteriores a um reset. **Arquivar sem memória** dispensa a geração e arquiva a atividade.
3. Se o Mirai encontrar pendências, confira a lista e escolha **Confirmar arquivamento** ou **Cancelar**. Podem aparecer arquivos abertos, rascunhos, alterações locais, branches com commits não integrados e terminais em execução.
4. Ao arquivar, o serviço desconecta os chats e encerra os terminais da atividade. A atividade já está arquivada enquanto o painel mostra **Gerando rascunho…**.

## O que o Claude recebe

O serviço lê do SQLite os registros das sessões da atividade em ordem cronológica. A seleção inclui abertura e reset de conversa, mensagens, perguntas, entregas enfileiradas entre sessões e respostas de texto finalizadas no nível principal de cada conversa. Cada registro identifica o título da sessão, a conversa, o tipo de evento e, quando presentes, o papel do participante, o texto e as perguntas.

O serviço envia essa seleção como texto a uma conversa separada do Claude, aberta em uma pasta temporária. A instrução pede um resumo conciso em português com **objetivo, decisões, resultados e pendências**. A entrada vem do histórico registrado. Assim, um trecho de arquivo colado em uma mensagem pode entrar no resumo. O gerador não percorre o repositório nem anexa os arquivos da atividade. Ao terminar a tentativa, o serviço fecha a conexão do gerador e remove a pasta temporária. [Coleta e geração](../apps/service/src/lifecycle/memory.ts)

## Revisar, descartar ou tentar novamente

| O que aparece no painel | O que você pode fazer |
| --- | --- |
| **Rascunho da memória** | Edite o texto e escolha **Aprovar memória** para salvar a versão revisada. O texto precisa ter conteúdo. |
| **Descartar rascunho** | Dispense o resumo. A atividade fica arquivada sem memória. |
| Erro de geração | Com a atividade já arquivada, escolha **Tentar novamente** para autorizar uma nova geração ou **Manter sem memória** para dispensar. A atividade continua arquivada. |

A geração tem limite de três minutos. Se o serviço reiniciar durante uma geração, ele marca a tentativa como interrompida. A próxima tentativa exige nova autorização. [Painel de revisão](../apps/ui/src/lifecycle/ArchivePanel.tsx) · [Recuperação no serviço](../apps/service/src/server.ts)

## Onde a memória fica e por quanto tempo

O rascunho e o texto aprovado ficam no SQLite local do ambiente, na tabela `activity_memory`, vinculados à atividade. Você pode consultar **Memória aprovada** no painel. Desarquivar cancela o prazo de exclusão e preserva a decisão de memória. Ao arquivar novamente uma atividade que já tem memória aprovada, o Mirai conserva esse texto.

**Excluir agora** e a exclusão agendada ao fim do prazo removem a atividade e sua memória, inclusive o texto aprovado. Para conservar o resumo depois desse prazo, copie o texto enquanto a atividade ainda estiver disponível. [Arquivamento e restauração](../apps/service/src/lifecycle/archive.ts) · [Agendamento](../apps/service/src/lifecycle/scheduler.ts) · [Exclusão](../apps/service/src/lifecycle/delete.ts)
