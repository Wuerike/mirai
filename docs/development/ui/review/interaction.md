# Revisão de interação

Parta do controle da tarefa em um [ambiente adequado](environments.md).
Confira a ação executada e o estado que permanece depois de voltar à tarefa.

| Risco | Como exercitar | Resultado esperado |
|---|---|---|
| Ativação | Use ponteiro, teclado e o atalho disponível. Repita durante a espera. | A ação ocorre uma vez e o estado ocupado continua identificável. |
| Sobreposição | Abra pela origem, percorra o conteúdo e feche por Escape, ação e clique externo conforme o contrato. | A superfície correta fecha e o foco segue o destino esperado. |
| Lista | Intercale grupos, filtre até zerar e reabra. Navegue com o ponteiro parado. | Destaque, item anunciado e rolagem seguem a ordem exibida. Cancelar preserva a seleção confirmada. |
| Edição | Cole, selecione, componha texto e troque de painel. Simule recusa e resposta tardia. | O rascunho correto permanece e o retorno de uma ação anterior respeita a edição atual. |
| Janela | Alterne foco, arraste e redimensione. Reabra o perfil de teste. | Painéis, atalhos e estado persistido seguem o contrato da área. |

Em uma [auditoria de categoria](../../ui-review.md#escolha-do-alcance),
inclua controles locais com a mesma finalidade e compare as
[exceções justificadas](../architecture/components.md#limites-dos-controles-locais).
Em falhas, confira também [cobertura e foco dos avisos](scenarios/recovery.md).
