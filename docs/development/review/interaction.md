# Revisão de interação

Parta do controle da tarefa em um [ambiente adequado](environments.md).
Confira a ação executada e o estado que permanece depois de voltar à tarefa.

| Risco | Como exercitar | Resultado esperado |
|---|---|---|
| Ativação | Use ponteiro, teclado e o atalho disponível. Repita durante a espera. | A ação ocorre uma vez e o estado ocupado continua identificável. |
| Sobreposição | Abra pela origem, percorra o conteúdo e feche por Escape, ação e clique externo conforme o contrato. | A superfície correta fecha e o foco segue o destino esperado. |
| Lista | Intercale grupos, filtre até zerar e reabra. Navegue com o ponteiro parado. | Destaque, item anunciado e rolagem seguem a ordem exibida. Cancelar preserva a seleção confirmada. |
| Edição | Cole, selecione, componha texto e troque de painel. Simule recusa e resposta tardia. | O rascunho correto permanece e o retorno de uma ação anterior respeita a edição atual. |
| Janela | Alterne foco, arraste e redimensione. Reabra o perfil de teste. | Atalhos respeitam a janela ativa e preferências persistidas são restauradas. |

Em uma [auditoria de categoria](../review.md#escolha-do-alcance),
inclua controles locais com a mesma finalidade e compare as
[exceções justificadas](../ui/architecture/components.md#limites-dos-controles-locais).

Para [avisos de recuperação](../ui/patterns/recovery.md), provoque duas falhas.
Antes de rolar, confira se o campo e a ação principal estão visíveis e clicáveis.
Abra os detalhes e use Escape com e sem composição de texto. Resolva o aviso
em foco e confira o próximo destino, inclusive se a origem desapareceu.
