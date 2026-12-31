# Revisão de atualizações

Use os cenários afetados por mudanças em consulta, download e instalação de uma
versão. Veja o [contrato da área](../../features/updates.md) e as
[condições de revisão](../environments.md#cenários-de-recuperação).

## Recuperação das atualizações

`node --test apps/desktop/test/update-check-recovery.mjs`

Compare versão atual, pacote ausente, falha de rede e limite de consultas. Confira
o horário de liberação e a retomada após o prazo. Interrompa a confirmação de uma
consulta manual. Confira se a verificação recupera o estado sem disparar outra
consulta de versão.

## Recuperação da instalação

`node --test apps/desktop/test/update-details-recovery.mjs`

Compare o aviso no rodapé e nas configurações. Simule perda de resposta, download
interrompido, falha de integridade e bloqueio da instalação. Verifique o estado
sem repetir a ação. Confira a orientação se o aplicativo não reabrir e se o
navegador não abrir a página da versão. Confira o nome do pacote e o endereço de
recuperação.
