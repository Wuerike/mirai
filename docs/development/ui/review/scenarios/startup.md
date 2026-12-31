# Revisão de inicialização e serviço

Use os cenários afetados por mudanças em primeiro acesso, leitura do perfil e
conexão por ambiente. Veja o [contrato da área](../../features/startup.md) e as
[condições de revisão](../environments.md#cenários-de-recuperação).

## Recuperação do início

Compare a falta de ambiente antes e depois de tentar novamente. Confira o
diagnóstico, o foco e os botões em PT e EN a 320 px e em largura normal. No
Electron, execute `node --test apps/desktop/test/startup-recovery.mjs`. Inicie sem
ambiente na página inicial e no guia, repita com a falha ativa e reconecte.
Confira a retomada do guia e o acesso à atividade após reabrir a janela. Simule
separadamente as falhas de leitura do perfil, de consulta de primeiro uso e de
geração de padrões. Compare os arquivos pessoais antes e depois.

## Recuperação do serviço

Compare o aviso do ambiente atual com o de outro ambiente. Na história, recolha
a primeira falha e use **Cadastrar projetos** para simular a desconexão do
segundo ambiente. Confira a reabertura automática, a rolagem e a remoção
independente de cada aviso. **Iniciar atividade** simula uma nova interrupção do
primeiro ambiente. Execute `node --test apps/desktop/test/service-recovery.mjs`
em uma sessão gráfica isolada. Interrompa um dos dois serviços de teste, troque
de atividade e volte. No ambiente afetado, confira a tela de recuperação e a
volta do texto do compositor após reconectar. No outro, compare os retângulos de
abas, painel e compositor antes e depois da falha. Confira também o rodapé, o
foco e a recuperação no início.

Confira também a [posição do aviso](recovery.md#posição-e-leitura) ao redimensionar a janela.
