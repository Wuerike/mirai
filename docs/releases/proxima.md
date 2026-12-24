# Próxima versão

## Interface

- As abas do explorador acompanham a largura do painel. A aba ativa sempre exibe o ícone e o nome. O conteúdo começa logo abaixo delas. Clique com o botão direito em **Arquivos** para buscar arquivos ou recolher pastas.
- As confirmações agrupam os botões no fim do diálogo e permitem quebra de linha. A ação de cancelar recebe foco inicial nas confirmações simples.
- A navegação destaca a atividade selecionada. O chat usa o mesmo peso de fonte no texto e na camada de menções.
- Os menus de contexto aproveitam a altura disponível da janela. Menus de ações e de contexto compartilham a navegação por setas, Home e End.

- A seleção de agentes no guia deixa claro que apenas uma opção pode ser escolhida. Os campos e seletores mantêm a operação por teclado.
- Depois de arrastar uma aba, o divisor preserva o foco recebido pelo teclado. O editor de Markdown informa o carregamento ao abrir documentos longos.
- No Windows, arquivos dentro da pasta da sessão aparecem com caminho relativo no chat. O destino do clique continua sendo o arquivo original.

## Aparência e atualização do perfil

Midori, Sumire e Sakura têm versões claras e escuras. Quando o tema salvo não está no catálogo ou não há uma escolha salva, o Mirai usa **Midori escura**. O aplicativo preserva as cores personalizadas e mantém o valor original de `workbench.colorTheme` em `settings.json` até você escolher outro tema.

O Mirai usa sempre os ícones Mirai Seti, inclusive nos perfis que antes ocultavam os ícones. A atualização remove a antiga preferência `workbench.iconTheme` de `settings.json`. A descoberta de temas do VS Code e a importação de pastas e pacotes VSIX foram retiradas. O aplicativo não apaga pacotes, arquivos originais ou cópias antigas. O esquema SQLite permanece na versão 3.

Em **Configurações → Aparência e idioma**, escolha a paleta e ajuste as cores individualmente. O Mirai continua aplicando as cores de `workbench.colorCustomizations` em `settings.json`, mas o campo de edição desse objeto saiu da seção **Cores**.
