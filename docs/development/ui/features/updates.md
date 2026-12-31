# Atualizações

Este contrato cobre consulta, download e instalação de uma versão.

[Implementação](../../../../apps/ui/src/updates/UpdateNotice.tsx) · [Histórias](../../../../apps/ui/src/updates/UpdateNotice.stories.tsx) · [Revisão](../review/scenarios/updates.md) · [Padrão de recuperação](../patterns/recovery.md)

Use a [evidência da janela de origem](../../operation-confirmation.md) para
decidir se a consulta pode ser repetida.

## Recuperação das atualizações

[Composições → Recuperação das atualizações](../../../../apps/ui/src/updates/UpdateNotice.stories.tsx) · [Como verificar](../review/scenarios/updates.md#recuperação-das-atualizações)

Use a linha de estado em Configurações para distinguir a versão atual, a
ausência de pacote verificável e as falhas de consulta. Diferencie rede,
certificado, resposta inválida e limite de consultas. Se houver horário de
liberação, mostre-o no idioma da janela e aguarde o prazo antes de liberar nova
consulta.

Se falhar a leitura inicial ou a inscrição nos eventos de atualização,
ofereça nova leitura e inscrição. Suspenda as ações de uma oferta antiga.
Se faltar a resposta de uma consulta manual, verifique o estado antes
de emitir outra consulta. Disponibilize detalhes da operação sem dados
do perfil, endereços ou mensagens técnicas brutas.

## Recuperação da instalação

[Composições → Recuperação da instalação](../../../../apps/ui/src/updates/UpdateNotice.stories.tsx) · [Como verificar](../review/scenarios/updates.md#recuperação-da-instalação)

Mantenha o mesmo aviso nos detalhes da atualização pelo rodapé e em
Configurações. Se faltar confirmação de uma ação, consulte o identificador da
operação sem repeti-la. Se o estado mudar, peça revisão. Preserve a pendência ao
alternar entre os dois locais.

Diferencie falhas de download, verificação, preparação e instalação.
Separe a atualização do estado da repetição de uma ação. Explique
pendências antes de liberar a instalação e ofereça detalhes seguros.
Se o aplicativo não reabrir, identifique o pacote na caixa nativa.
Permita abrir a página da versão e, se o navegador falhar, informe
o endereço para abertura manual.
