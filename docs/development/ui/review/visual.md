# Revisão visual

## Geometria e tema

Compare a área útil do contêiner, a caixa do controle e o desenho.
Inspecione os estilos computados no estado normal e depois da interação.
Compare o grupo com uma região de mesma [densidade](../foundations/spacing-and-density.md).
Varie textos, escala e tema conforme os [ambientes](environments.md).
Em listas, mantenha seleção e foco em itens distintos para testar os
[contrastes](../foundations/colors-and-themes.md).

## Auditoria de uma família

- Para [tokens e layout](../architecture/styles.md#tokens-e-layout),
  inspecione CSS e TS. Em auditoria de seletores de valor, por exemplo,
  cruze a busca abaixo com ações traduzidas, histórias e usos indiretos.

```sh
rg -n 'SearchChoice|MenuOption|<Select|<select|combobox|listbox|aria-selected|data-active' apps/ui/src
rg -n 'choice|option|listbox|aria-selected' apps/ui/src apps/desktop/src
```

Na história **Segmentos**, alterne a visualização com teclado, confira o
nome acessível quando o texto estiver oculto e teste o bloqueio antes de
executar a consulta. Compare a troca de modo no editor, no diff, no uso da
assinatura e em MCP. Em **Trabalho**, meça o fechamento de aba com e sem
edição e os gatilhos dos menus. Em **Menus**, varie apenas o recuo do
painel e confirme que a altura das opções permanece estável.

## Marca e integração com o sistema

- Em **Ações → Marca**, alterne os seis temas e compare a andorinha sem fundo
  na barra de título com o quadrado arredondado do sistema. Personalize o
  destaque no Electron. Só a marca interna deve mudar de cor. Troque de
  tema mantendo esse destaque e reabra o app. Confira o ícone do tema na janela do Windows
  e no Linux e o Dock no macOS. Os instaladores usam Midori escuro.
  No Windows, execute `node --test apps/desktop/test/window-icon.mjs` após
  o build. Na instalação normal, compare o Iniciar e a barra de tarefas com
  e sem fixação, ao mudar o tema e após reabrir. Repita a troca depois que
  o atualizador reabrir o perfil padrão com `--user-data-dir`. Confira se
  atalhos com argumentos ou ícones personalizados permanecem intactos.
  Abra um perfil em outra pasta e confira se os atalhos da instalação
  permanecem iguais. Repita com `npm start` e confira o grupo separado.
