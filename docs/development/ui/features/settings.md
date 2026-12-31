# Configurações

Este contrato cobre preferências, atalhos, restauração, importação e exportação.

[Implementação](../../../../apps/ui/src/settings/Settings.tsx) · [Histórias](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Revisão](../review/scenarios/settings.md) · [Padrão de recuperação](../patterns/recovery.md)

Use o [padrão de formulários](../patterns/forms.md). Para os valores do catálogo
de modelos, consulte [agentes](agents.md).

## Recuperação dos ajustes

[Composições → Recuperação dos ajustes](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-dos-ajustes)

Mostre a falha de gravação no painel de avisos e vincule a orientação ao campo
afetado. Preserve o valor pendente ao navegar entre seções. Diferencie a
rejeição de um valor, a falha ao gravar e a falta de confirmação após a
gravação.

Se o resultado for incerto, releia o perfil antes de repetir uma escrita.
Uma edição concorrente exige revisão da preferência afetada. Mostre a
falha de restauração no painel de avisos. Ao restaurar uma página, todos
os ajustes ou uma preferência que amplie o acesso, peça nova confirmação
após conferir o estado salvo. Omita conteúdo do perfil, caminhos e mensagens brutas de sistema
nos detalhes.

## Recuperação da fonte

[Composições → Recuperação da fonte](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-da-fonte)

Vincule a orientação ao campo de tamanho ou família da fonte. Para o editor e o
terminal, aceite tamanhos inteiros de 8 a 64 px. Mantenha a edição inválida ao
trocar de seção e preserve o valor salvo até a correção.

**Restaurar valor anterior** e Escape no campo desfazem a edição local
sem gravar no perfil. Mantenha o foco no campo. Se o valor salvo mudar
durante a digitação, preserve o texto e peça revisão. A ação de restaurar
o padrão é independente e pode alterar o arquivo de preferências.

## Recuperação dos padrões de sessão

[Composições → Recuperação dos padrões de sessão](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-dos-padrões-de-sessão)

Mostre as falhas de detecção junto à ação de detectar agentes. Em **Sessões**,
diferencie a falha de consulta do catálogo de uma escolha salva que deixou de
estar disponível. Indique o modelo ou esforço afetado na coluna correspondente.
Atualizar o catálogo não deve substituir os padrões salvos por outro modelo ou
nível de esforço.

Identifique no aviso o agente, modelo ou esforço cuja gravação falhou.
Mantenha os avisos de acesso e de exibição de ferramentas junto a cada
campo. Se o resultado for incerto, consulte o perfil sem repetir a
gravação. Mantenha o campo, o valor e as ações **Conferir** e **Ver
detalhes** visíveis juntos no aviso de exibição de ferramentas.
Antes de oferecer outra tentativa, confira a disponibilidade
da escolha para o agente atual.

## Recuperação de atalhos

[Composições → Recuperação de atalhos](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-de-atalhos)

Diferencie no editor uma combinação vazia, uma condição inválida e uma
atribuição duplicada. Se outro comando já usar as teclas no mesmo contexto,
identifique a atribuição afetada antes de permitir uma reatribuição explícita.
Mantenha o atalho anterior até confirmar a gravação.

Exiba a falha de gravação no editor ativo. Para ações sobre a lista,
mantenha o aviso junto à lista sem repetir a mesma mensagem no editor.
Uma consulta de resultado incerto deve verificar as preferências e os
atalhos antes de liberar outra alteração. Omita o conteúdo dos arquivos
e os caminhos locais nos detalhes.

Ao falhar a leitura dos grupos expandidos, ofereça nova consulta e
permita salvar os grupos atuais apenas por escolha explícita. Se a
gravação falhar, preserve a visualização na janela.

## Recuperação da aparência

[Composições → Recuperação da aparência](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-da-aparência)

Mostre a falha de gravação junto à preferência de idioma, tema ou cor. Para a
posição das atividades, use o aviso no topo da página. Identifique a escolha
solicitada e mantenha no controle o valor confirmado. Após recusa, permita
tentar de novo ou cancelar. Se o resultado for incerto, ofereça a consulta do
valor salvo sem nova escrita.

Enquanto houver alteração pendente, impeça mudanças incompatíveis de
tema ou cor. Se a preferência já estiver salva e o menu ou a barra de
título não refletir a escolha, ofereça no aviso da janela uma nova
tentativa de aplicar o ajuste ao componente afetado.

Se faltar o tema salvo, aplique o padrão temporariamente. Só grave
após confirmação e preserve as cores personalizadas. Se a prévia das
cores falhar, use um único aviso no grupo e permita reler todas as cores.

## Recuperação do prazo

[Composições → Recuperação do prazo](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-do-prazo)

Explique no aviso vinculado ao campo por que o prazo de exclusão é inválido.
Aceite dias inteiros a partir de 1, desde que a data de vencimento seja válida.
Valide ao digitar e grave com Enter ou ao sair do campo. Preserve a edição
inválida ao trocar de seção. Escape ou a ação de recuperar o prazo atual desfaz
a edição local sem gravar.

Se o perfil mudar durante a edição, permita usar o valor atual ou
revisar a alteração. Mostre a falha de gravação no aviso com o
prazo solicitado e acesso aos detalhes. Após recusa, permita repetir
ou cancelar. Se faltar confirmação, consulte o perfil antes de liberar
outra gravação. Separe a restauração do padrão de 15 dias da opção
de recuperar o valor atual.

## Recuperação da configuração avançada

[Composições → Recuperação da configuração avançada](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-da-configuração-avançada)

Identifique o arquivo que não abriu e ofereça nova leitura e detalhes junto à
ação de abertura. Mantenha as referências padrão em modo de leitura.

No aviso do editor de JSONC, diferencie erro de sintaxe, formato inadequado,
preferência inválida e atalho inválido. Leve à posição do problema quando
disponível. Preserve a edição ao navegar entre seções. Peça confirmação
antes de descartar o texto alterado. Após recusa de
gravação, permita corrigir o texto ou tentar salvar novamente. Se faltar
confirmação, mantenha o texto somente para leitura até verificar o
resultado. Omita caminhos e conteúdo dos arquivos nos diagnósticos.

## Recuperação de edições simultâneas

[Composições → Recuperação de edições simultâneas](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-de-edições-simultâneas)

Mostre o conflito acima da seção de origem. Para cada preferência ou regra de
atalho, compare o valor anterior, a edição local e o valor do arquivo. Oculte
por padrão os valores de preferências desconhecidas e de regras com argumentos.
Permita exibi-los e ocultá-los no próprio item. Preserve as escolhas ao trocar
de seção e mostre a quantidade de itens decididos. Só habilite a aplicação após
uma decisão explícita para cada item. Se o arquivo mudar novamente, solicite
nova revisão.

Mantenha a falha de gravação no painel de resolução, com detalhes
seguros. Em caso de incerteza, verifique o resultado antes de permitir
outra escrita ou descarte. Peça confirmação antes de descartar a edição
inteira e preserve as escolhas ao cancelar.

## Recuperação da importação

[Composições → Recuperação da importação](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-da-importação)

Apresente a falha de leitura em Avançado junto à prévia. Permita reler o arquivo
ou escolher outro. Indique a posição do erro de sintaxe quando disponível.
Separe itens incompatíveis de conflitos que exigem escolha. Oculte dados
desconhecidos, mantenha as substituições desmarcadas inicialmente e só habilite
a aplicação quando houver alguma mudança selecionada.

Se aplicar ou desfazer falhar, preserve a seleção e identifique a ação
pendente. Ofereça nova tentativa após recusa confirmada. Enquanto o
resultado for incerto, permita verificar sem repetir a escrita.
Direcione conflitos posteriores no perfil à resolução de edições
simultâneas. Preserve a prévia e a opção de desfazer apenas na janela
atual. Omita caminhos e conteúdo do arquivo nos detalhes.

## Recuperação da exportação

[Composições → Recuperação da exportação](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-da-exportação)

Apresente a quantidade de itens omitidos junto à prévia. Se não houver itens
exportáveis, mantenha a gravação indisponível. Ao falhar a leitura ou mudar a
origem, ofereça uma nova prévia. O cancelamento da escolha de destino preserva a
prévia sem gerar alerta.

Após recusa de gravação, permita escolher o destino novamente. Se faltar
confirmação, consulte o resultado sem repetir a escrita. Se o arquivo
divergir, oriente a conferência do destino. Mantenha o aviso junto à
prévia e omita dados do perfil e caminhos nos detalhes.

## Recuperação da restauração de atalhos

[Composições → Recuperação da restauração de atalhos](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-da-restauração-de-atalhos)

Informe qual comando recuperará a combinação e qual atribuição será retirada.
Inclua a condição de uso quando aplicável. Foque Cancelar inicialmente e exija
confirmação explícita para reatribuir. Escape cancela sem gravar e devolve o
foco ao controle de restauração.

Após recusa, preserve as duas atribuições e permita revisar a escolha.
Se faltar a confirmação, consulte os documentos de preferências e
atalhos sem repetir a gravação. Se uma regra mudar durante a decisão,
exija nova revisão. Preserve os atalhos independentes do outro comando.
Se o diálogo fechar com confirmação pendente, mantenha a verificação
acessível na lista ou no editor da combinação.

## Recuperação da edição de atalhos

[Composições → Recuperação da edição de atalhos](../../../../apps/ui/src/settings/Settings.stories.tsx) · [Como verificar](../review/scenarios/settings.md#recuperação-da-edição-de-atalhos)

Identifique no diálogo o comando em edição e o próximo comando. Antes de salvar,
permita voltar à captura com **Continuar editando** ou Escape. **Descartar**
abre o próximo comando sem gravar. Para salvar, exija uma combinação válida e
livre de conflitos. Oriente a correção ou a reatribuição no editor.

Após recusa de gravação, mantenha o diálogo e a edição original.
Permita tentar novamente ou revisar. Se faltar confirmação, bloqueie a
troca de comando e ofereça a verificação no diálogo. Se o diálogo for
fechado, cancele a troca e mantenha a pendência acessível no editor
ou acima da lista quando o editor estiver oculto. Se o perfil mudar,
solicite revisão antes de gravar. Omita as combinações e os documentos
nos detalhes.
