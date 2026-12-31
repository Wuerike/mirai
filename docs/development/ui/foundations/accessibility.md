# Acessibilidade da interface

Use WCAG 2.2 AA como referência. Mantenha a semântica e a interação
esperadas pelo [controle escolhido](../../design-system.md#contratos-e-exemplos).

## Nome e estado

- Prefira elementos nativos. Associe o rótulo ao campo. Use nome acessível
  traduzido em ações de ícone e em opções cujo texto pode ficar oculto.
- Diferencie o nome da ação, a descrição e o atalho. Vincule o erro
  enquanto estiver visível. Veja o [padrão de formulários](../patterns/forms.md).
- Expresse seleção, expansão, bloqueio e espera pela semântica do controle.
  Em [avisos](../patterns/recovery.md), escolha entre atualização de estado
  e alerta e evite repetir o anúncio inteiro a cada mudança.

## Teclado e percepção

Preserve a ordem de leitura e o foco visível. Ao fechar uma superfície,
respeite o destino escolhido pela pessoa ou pela ação. Se a origem tiver
sumido, procure o controle equivalente na mesma tarefa. Durante composição
de texto, preserve as teclas utilizadas pelo método de entrada.

Combine cor com nome, forma ou outro sinal perceptível. Mantenha ações
identificáveis em cores forçadas. Com movimento reduzido, use um estado
estático para comunicar a mesma mudança. Confira a [revisão de acessibilidade](../review/accessibility.md).
