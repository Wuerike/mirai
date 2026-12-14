# Mirai

O Mirai é um aplicativo desktop que reúne agentes de código, repositórios Git,
arquivos e terminais em uma atividade. Você pode pedir ao agente que altere um
arquivo, abrir o resultado pelo chat e revisar o diff na mesma janela. Cada
atividade guarda suas próprias abas quando você muda de tarefa ou reabre o app.

## Instalar

O Mirai roda em Debian ou Ubuntu x64 com interface gráfica. Baixe
`Mirai-<versão>-linux-x64.deb` na [release mais recente](https://github.com/Wuerike/mirai/releases/latest)
e, na pasta do download, execute `sudo apt install ./Mirai-*-linux-x64.deb`.
Abra **Mirai** pelo menu de aplicativos ou execute `mirai`. A instalação inclui
o aplicativo e o runtime Node usado pelo serviço local. Cada release inclui
`SHA256SUMS` para conferir os arquivos baixados.

### Instalar pelo terminal

Baixe `install.sh` na mesma release e execute `sh ./install.sh`. O script baixa
o instalador e verifica seu SHA-256 antes de abri-lo. Para escolher uma versão
específica, use `sh ./install.sh v0.1.0`. Para atualizar, feche o Mirai e
instale a nova versão. Se o app pedir para reiniciar o serviço, conclua os
comandos e turnos em andamento antes de confirmar.

## Criar a primeira atividade

O Mirai abre em inglês. Para acompanhar os nomes deste guia, selecione
**Português (Brasil)** em **Settings → Sessions → Language**.

1. Instale o Git na máquina onde ficam seus repositórios. Para usar o chat,
   autentique o agente escolhido no ambiente que executará a sessão. O Mirai
   aceita Claude Code, Codex, OpenCode e GitHub Copilot.
2. Abra **Projetos** no rodapé da barra lateral e cadastre o caminho de um clone Git que já
   existe na máquina. Você também pode criar uma atividade sem repositórios.
3. Em **Nova atividade**, escolha o ambiente, dê um nome à tarefa e selecione
   os repositórios que quer usar.
4. Comece a conversar na **Sessão 1**, que já vem aberta. Cada sessão começa
   na raiz da atividade e compartilha os arquivos dela com as demais.
5. Use o **+** na barra de abas para criar uma sessão, arquivo ou terminal.
   Para voltar a uma sessão ou terminal existente, selecione-o na árvore da
   atividade à esquerda. Fechar a aba de um terminal mantém o processo em
   execução; para encerrá-lo, use **Encerrar terminal** na árvore.

O chat renderiza Markdown. Em blocos de comandos compatíveis, os ícones
permitem copiar, revisar no terminal ou executar. Em **Configurações**, você
pode definir as permissões sugeridas para novas sessões. O modo **Acesso
total** permite ao agente trabalhar fora da pasta da atividade.

Atividades arquivadas ficam em **Arquivadas**. O prazo inicial para exclusão
é de 15 dias e pode ser ajustado nas configurações ou no momento de arquivar.
Restaurar a atividade cancela o prazo. Para saber quais conversas o Claude recebe
e até quando o resumo fica disponível, veja [Memória da atividade no arquivamento](docs/memoria-no-arquivamento.md).

## Conversar com o agente

Escolha o agente no seletor da conversa antes do primeiro envio. Para continuar
com outro agente entre turnos, use o mesmo seletor, revise ou edite o texto
da passagem e clique em **Confirmar troca**. O destino recebe o texto
confirmado. O histórico dos dois agentes continua na aba, com a autoria de
cada resposta. Em **Configurações → Sessões**, você escolhe o agente padrão.

O chat exibe a resposta e a atividade que o provedor informa durante o turno.
Clique numa linha para ver o comando, a saída ou o diff. Quando o turno
termina, o trabalho recolhe atrás de "Trabalhou por …" e a resposta fica
visível. O trabalho de um subagente aparece recuado sob a linha "Delegando".

- **Fila e Parar**: uma mensagem enviada durante um turno entra na fila e
  segue quando o turno acaba. Use **Enviar agora** para mandá-la ao turno em
  andamento, ou o botão Parar para interromper o turno.
- **Mencionar arquivos**: digite `@` para buscar arquivos da atividade e dos
  projetos dela, ou arraste arquivos e pastas do explorador para qualquer
  ponto do chat.
- **Delegar**: peça a uma sessão independente que delegue uma tarefa. Você pode
  abrir a sessão filha pela origem e responder ali às perguntas pendentes.
  A entrega final volta à origem, onde você pode consultar o resultado.
- **Encerrar e retomar**: fechar a aba mantém a conversa na barra esquerda.
  Ao lado do nome da sessão, use o lápis para renomear ou o quadrado para encerrar. Resolva primeiro
  as pendências indicadas. Use `/resume` em outro chat da atividade para retomar
  uma sessão encerrada. `/new` e `/clear` reiniciam o contexto na mesma sessão.
- **Aprovações**: quando o agente quer usar uma ferramenta fora do modo da
  sessão, um card acima do campo de mensagem pede **Permitir**, **Permitir
  nesta sessão** ou **Negar**. Em **Configurações > Ferramentas**, escolha as
  ferramentas liberadas em cada modo de acesso.
- **Modo de acesso**: troque o modo da sessão no seletor de modo do campo de
  mensagem. O novo modo vale a partir da próxima ferramenta, também no turno
  em andamento. **Acesso total** pede confirmação. O modo de uma sessão delegada
  não pode exceder o da sessão que delegou a tarefa.
- **Configuração do Claude Code**: cada sessão abre com a sua configuração
  completa do Claude Code: settings de usuário e do projeto, hooks, servidores
  MCP, plugins, skills e `CLAUDE.md`. Digite `/` para ver as suas skills. Os
  seus hooks também rodam nas sessões do Mirai: um hook que bloqueia edições
  na `main`, por exemplo, bloqueia também aqui. O Mirai continua decidindo
  pelo modo de acesso quais ferramentas pedem um card.
- **Subagentes**: enquanto subagentes do Claude rodam, uma faixa acima do campo
  de mensagem mostra quantos são, com a descrição e o tempo de cada um. A
  barra esquerda lista os subagentes abaixo da sessão que os iniciou, com os
  que estão rodando primeiro. Clique em um para abrir sua timeline numa aba, ao
  vivo enquanto ele roda. Um subagente em segundo plano continua depois do fim
  do turno. Se o Claude encerra antes de ele terminar, ele fica "Sem
  conclusão".
- **Voltar e ramificar**: passe o mouse numa mensagem sua. **Voltar até aqui**
  retira essa mensagem e as seguintes da conversa, guarda esses turnos em
  "Conversas anteriores" e devolve o texto ao campo de mensagem. Se o Claude
  guardou cópias dos arquivos, você pode restaurá-los também. Edições feitas
  por `mirai_file` não voltam. **Ramificar daqui** abre uma sessão nova na
  atividade com a conversa até essa mensagem.
- **Continuar no chat**: se você usou o `claude` num terminal do Mirai, a aba
  do terminal oferece **Continuar no chat**. O Mirai abre uma sessão nova com
  a mesma conversa. Se o Claude ainda estiver rodando, o Mirai pede para
  encerrá-lo antes.

## Editar e consultar arquivos

Os arquivos abrem no mesmo editor do VS Code, com números de linha, busca,
múltiplos cursores e realce de sintaxe para mais de 200 linguagens. Salve com
**Ctrl+S**. Uma aba com alterações não salvas mostra um ponto. Ao fechá-la, o
Mirai pergunta se você quer salvar ou descartar as alterações. As alterações
não salvas continuam guardadas se você fechar o app.

- **Markdown**: abre renderizado e editável, com barra de formatação, tabelas
  e listas de tarefas. Digite `/` para inserir um bloco. Ao salvar, só mudam
  os blocos que você editou. Use **Código** no canto superior direito, ou
  **Ctrl+Shift+V**, para alternar para o texto bruto.
- **CSV, TSV, Parquet, JSON e JSONL**: o modo **Consulta** roda SQL com o
  DuckDB, e o arquivo é a tabela `data`. Por exemplo:
  `SELECT categoria, sum(valor) FROM data GROUP BY ALL`. Execute com
  **Ctrl+Enter**. A grade mostra até 10.000 linhas, e **Esquema** lista as
  colunas e os tipos. A consulta lê o arquivo salvo em disco e não tem acesso
  a outros arquivos. CSV e JSON também abrem em **Código**. Parquet só tem a
  consulta.
- **HTML**: abre no código; **Visualizar** mostra a página numa área isolada,
  sem rede e sem acesso a outros arquivos.
- **Imagens** (PNG, JPEG, GIF, WebP, AVIF, BMP, ICO e SVG): abrem como imagem.
  Clique para alternar entre ajustar à janela e o tamanho real. SVG também
  abre em **Código**. As imagens com caminho relativo aparecem no Markdown
  renderizado.

## Desenvolvimento

Use Node.js 24.21.0 e npm. Na raiz do clone, execute:

```sh
npm ci
npm start
```

Para validar uma mudança, execute:

```sh
npm run check
```

Para testar agentes com contas já autenticadas, execute o ensaio opcional no
ambiente em que os agentes estão disponíveis. O exemplo usa Codex e OpenCode:

```sh
npm run test:agents:live -- codex opencode
```

Você também pode selecionar `claude` e `copilot`. Cada agente recebe dois turnos
com dados sintéticos, que consomem a cota normal da conta. O ensaio inicia o
serviço com um perfil temporário, verifica a autoria da resposta e confere a
escrita e a releitura de um CSV na atividade e no checkout Git. O comando
informa o resultado de cada provedor selecionado e retorna erro se algum falhar.

### Traduções

Os textos da interface, dos menus nativos e dos erros do serviço ficam em
`packages/contracts/src/i18n/`, com um arquivo por idioma. Para acrescentar
uma mensagem, escolha um identificador em inglês no formato `camelCase`, como
`diffLines`. Use a mesma chave em cada idioma e traduza a frase inteira.
Use `{0}`, `{1}` e assim por diante para inserir nomes e outros valores.
Na interface React, use `t(chave, ...valores)`. No desktop, use
`translate(idioma, chave, ...valores)`. Para oferecer um novo idioma, adicione
seus erros ao registro em `i18n/messages.ts` e o catálogo completo em
`i18n/index.ts`. Preferências lista os idiomas registrados.

## Gerar e publicar instaladores

Execute `npm run installer` no sistema de destino. O resultado fica em
`dist/installers/`. O instalador requer `dpkg-deb`. Para gerar apenas a pasta do aplicativo,
consulte o [guia de empacotamento](apps/desktop/packaging/README.md).

O GitHub Actions compila e testa cada push em `main` e cada pull request.
Para distribuir uma versão, atualize as versões dos manifests e o lockfile,
envie a alteração e crie uma tag `vX.Y.Z` correspondente ao `package.json`
da raiz. Você também pode executar **Distribuir instaladores** manualmente
em `main`. Após os testes e o build passarem, o workflow publica os
instaladores, os scripts e os checksums no GitHub Releases.
