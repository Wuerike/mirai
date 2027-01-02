# Layout responsivo

## Escolha a medida que governa a mudança

- Use a largura do contêiner quando um painel puder encolher com a janela
  parada. No [compositor](../../../../apps/ui/src/chat/Composer.tsx), a largura
  da conversa define os rótulos visíveis.
- Use as dimensões da janela para decisões globais. Na [área de trabalho](../../../../apps/ui/src/App.tsx),
  abrir um painel, mover um divisor e reduzir a janela têm efeitos distintos.
- Prefira CSS para apresentação. Use estado de layout quando a decisão
  afetar o que permanece montado, a seleção, o foco ou a persistência.
  Consulte o [mapa de estilos](../architecture/styles.md).

## Preserve a tarefa

Defina quais ações precisam continuar visíveis. Permita quebra ou rolagem
no conteúdo que pode crescer e preserve o acesso ao rodapé. Ao esconder
texto de uma opção, mantenha seu nome acessível. Use [menus](../components/menus.md)
para reunir alternativas secundárias.

Compare imediatamente abaixo, no limite e acima da medida crítica.
Reduza e amplie novamente com um controle em foco e um painel aberto.
No Storybook, varie o contêiner além da janela. No Electron, confira
a janela mínima, os gestos e o estado restaurado em
[ambiente isolado](../../review/environments.md).
