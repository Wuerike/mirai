# Próxima versão

## Interface

- As ações do explorador e das árvores usam alvos de 24 px. O cabeçalho reserva 28 px para fechar o painel. O título cede espaço quando a busca está aberta.
- As confirmações agrupam os botões no fim do diálogo e permitem quebra de linha. A ação de cancelar recebe foco inicial nas confirmações simples.
- A navegação destaca a atividade selecionada. O chat usa o mesmo peso de fonte no texto e na camada de menções.
- Os menus de contexto aproveitam a altura disponível da janela. Menus de ações e de contexto compartilham a navegação por setas, Home e End.

- A seleção de agentes no guia deixa claro que apenas uma opção pode ser escolhida. Os campos e seletores mantêm a operação por teclado.
- Depois de arrastar uma aba, o divisor preserva o foco recebido pelo teclado. O editor de Markdown informa o carregamento ao abrir documentos longos.
- No Windows, arquivos dentro da pasta da sessão aparecem com caminho relativo no chat. O destino do clique continua sendo o arquivo original.

## Aparência e atualização do perfil

O Mirai oferece nove paletas próprias, ícones Mirai Seti e a opção de ocultar os ícones de arquivos. A descoberta de temas do VS Code e a importação de pastas e pacotes VSIX foram retiradas.

Na primeira abertura, uma escolha externa de cor é substituída pela última paleta oficial válida registrada no perfil. Para temas externos, o histórico pode guardar Claro ou Escuro conforme a luminosidade. Sem histórico válido, o Mirai usa Escuro. Uma escolha externa de ícones passa a Mirai Seti. Quem desativou os ícones continua com essa opção.

As escolhas internas e as personalizações individuais de cor são preservadas na atualização. A conversão altera apenas as preferências de tema incompatíveis em `settings.json`. O aplicativo não apaga pacotes, arquivos originais ou cópias antigas. O esquema SQLite permanece na versão 3.

Em **Configurações → Aparência e idioma**, confira a paleta, os ícones e as cores após a atualização.
