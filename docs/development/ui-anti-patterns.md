# Padrões a evitar na interface do Mirai

Antes de acrescentar um texto ou elemento visual, pergunte o que a pessoa
perderia sem ele. Se a resposta mudar com a largura da tela, o uso do
teclado ou o alto contraste, confira esses estados antes de remover o elemento.

## Textos e ações

| Evite | Prefira | Exemplo no Mirai |
|---|---|---|
| Repetir o título em uma legenda ou explicar o que já está visível. | Explique uma consequência que a pessoa precisa conhecer antes de agir. | Em **Nova atividade**, troque “A pasta da atividade aparece aqui” por “O Mirai usa o título para nomear a pasta”. |
| Enumerar na mensagem de erro os botões logo abaixo. | Diga o que falhou e o que continua disponível. Inclua a próxima ação quando o rótulo do botão não bastar. | Em **Reconexão → Histórico**, explique que o agente não retomou o histórico e que a conversa ainda pode ser lida. Os botões já oferecem **Reconectar** e **Nova sessão**. |
| Usar “Tente novamente” quando a ação pode ocorrer duas vezes. | Explique o que falta confirmar e ofereça uma forma de consultar o resultado. | Se o terminal não confirmar o envio, oriente a conferir a saída antes de reenviar o comando. |
| Repetir o rótulo do campo dentro dele. | Mantenha o rótulo visível e vinculado ao campo. Reserve o texto de exemplo para esclarecer o formato. | Em **Título da atividade**, “Corrigir login com SSO” exemplifica um título. |
| Depender da posição de outro elemento para explicar uma ação. | Nomeie o conteúdo ou o controle. | “Confira o código Mermaid” continua válido se o aviso mudar de lugar. |

## Ícones e indicadores

| Evite | Prefira | Quando manter |
|---|---|---|
| Acrescentar uma faixa lateral a mensagens de erro ou aviso. | Identifique o problema pelo texto e pelo ícone. Use o título para indicar a origem quando necessário. | Mantenha o octógono de erro e o triângulo de aviso em telas estreitas e em alto contraste, conforme o [contrato de recuperação](design-system.md#avisos-de-recuperação). |
| Repetir o título ou o rótulo de um botão com um ícone decorativo, com ou sem caixa colorida. | Use apenas o texto em **Diagnóstico** e **Copiar diagnóstico**. | Preserve o ícone quando ele for o controle, indicar um destino externo ou comunicar o resultado da cópia. Mantenha o nome acessível dos botões de ícone. |
| Usar selos, pontos ou animações para sugerir atividade sem dados que a confirmem. | Vincule o indicador ao estado que ele representa. | A contagem de pendências ajuda a acompanhar os avisos recolhidos. O nome acessível também informa o total. |
| Numerar itens para decorar uma lista. | Use os nomes dos itens. | Mantenha os números das etapas do guia inicial e os atalhos de teclado das respostas. |

## Como registrar novos casos

Descreva o padrão observado, o prejuízo para a tarefa e a alternativa.
Inclua uma tela ou história reproduzível e indique quando o padrão é útil.
Se a proposta mudar um contrato do [Design System](design-system.md),
identifique a decisão em aberto e descreva como avaliar a mudança.
Ao decidir, atualize a orientação e remova a pendência.
