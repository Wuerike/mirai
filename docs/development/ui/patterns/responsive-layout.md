# Layout responsivo

## Escolha a medida que governa a mudança

- Use a largura do contêiner quando um painel puder encolher com a janela
  parada. No [compositor](../features/chat.md#barra-do-compositor), a largura
  da conversa define os rótulos visíveis.
- Use as dimensões da janela para decisões globais. Na [área de trabalho](../features/workspace.md#redimensionamento-da-área-de-trabalho),
  abrir um painel, mover um divisor e reduzir a janela têm efeitos distintos.
- Prefira CSS para apresentação. Use estado de layout quando a decisão
  afetar o que permanece montado, a seleção, o foco ou a persistência.
  Consulte o [mapa de estilos](../architecture/styles.md).

## Preserve a tarefa

Defina quais ações precisam continuar visíveis. Permita quebra ou rolagem
no conteúdo que pode crescer e preserve o acesso ao rodapé. Ao esconder
texto de uma opção, mantenha seu nome acessível. Use [menus](../components/menus.md)
quando o contrato da área permitir recolher alternativas.

Compare imediatamente abaixo, no limite e acima da medida crítica.
Reduza e amplie novamente com um controle em foco e um painel aberto.
No Storybook, varie o contêiner além da janela. No Electron, confira
a janela mínima, os gestos e o estado restaurado conforme os
[cenários da área](../../design-system.md#funcionalidades-e-cenários).
