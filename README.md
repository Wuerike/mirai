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

1. Instale o Git na máquina onde ficam os seus repositórios. Autentique o
   Claude Code quando quiser usar o chat.
2. Abra **Projetos** no rodapé da barra lateral e cadastre o caminho de um clone Git que já
   existe na máquina. Você também pode criar uma atividade sem repositórios.
3. Em **Nova atividade**, escolha o ambiente, dê um nome à tarefa e selecione
   os repositórios que quer usar.
4. A atividade abre sem sessões. Para conversar, clique em **+ Nova sessão**
   na barra esquerda. O clique abre na raiz; a seta permite escolher um repo
   pronto. Sessões no mesmo repo trabalham nos mesmos arquivos.
5. Use **+** na faixa de abas para abrir uma sessão existente, arquivo ou terminal.
   Fechar a aba de um terminal mantém o processo em execução. Para encerrá-lo,
   use o explorador da atividade.

O chat renderiza Markdown. Em blocos de comandos compatíveis, os ícones
permitem copiar, revisar no terminal ou executar. Em **Configurações**, você
pode definir as permissões sugeridas para novas sessões. O modo de acesso
total (YOLO) permite ao agente trabalhar fora da pasta da atividade.

Atividades arquivadas ficam em **Arquivadas**. O prazo inicial para exclusão
é de 15 dias e pode ser ajustado nas configurações ou no momento de arquivar.
Restaurar a atividade cancela o prazo.

## Conversar com o agente

O chat mostra ao vivo o que o Claude Code faz: o texto da resposta, o
raciocínio e cada ferramenta, como "Lendo README.md" ou "Executando npm".
Clique numa linha para ver o comando, a saída ou o diff. Quando o turno
termina, o trabalho recolhe atrás de "Trabalhou por …" e a resposta fica
visível. O trabalho de um subagente aparece recuado sob a linha "Delegando".

- **Fila e Parar**: uma mensagem enviada durante um turno entra na fila e
  segue quando o turno acaba. Use **Enviar agora** para mandá-la ao turno em
  andamento, ou o botão Parar para interromper o turno.
- **Delegar**: peça a uma sessão independente que delegue uma tarefa. Você pode
  responder na sessão delegada. O resultado volta à sessão que pediu a tarefa.
- **Encerrar e retomar**: fechar a aba mantém a conversa na barra esquerda.
  Em **Ações da sessão**, você pode renomeá-la ou encerrá-la. Resolva primeiro
  as pendências indicadas. Use `/resume` em outro chat da atividade para retomar
  uma sessão encerrada. `/new` e `/clear` reiniciam o contexto na mesma sessão.
- **Aprovações**: quando o agente quer usar uma ferramenta fora do modo da
  sessão, um card pede **Permitir**, **Permitir nesta sessão** ou **Negar**.
  Em **Configurações > Ferramentas**, escolha as ferramentas liberadas em cada
  modo de acesso.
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
