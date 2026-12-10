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

1. Instale o Git e autentique o Claude Code na máquina onde ficam os seus
   repositórios.
2. Abra **Projetos** e cadastre o caminho de um clone Git que já
   existe na máquina. Você também pode criar uma atividade sem repositórios.
3. Em **Nova atividade**, escolha o ambiente, dê um nome à tarefa e selecione
   os repositórios que quer usar.
4. Na conversa **Principal**, peça ao agente para criar um arquivo na pasta
   da atividade. Use **Editar na atividade** para permitir a escrita. Abra o
   arquivo pelo explorador ou por um link na resposta.
5. Use **+** na faixa de abas para abrir outra sessão, arquivo ou terminal.
   Fechar a aba de um terminal mantém o processo em execução. Para encerrá-lo,
   use o explorador da atividade.

O chat renderiza Markdown. Em blocos de comandos compatíveis, os ícones
permitem copiar, revisar no terminal ou executar. Em **Configurações**, você
pode definir as permissões sugeridas para novas sessões. O modo de acesso
total (YOLO) permite ao agente trabalhar fora da pasta da atividade.

Atividades arquivadas ficam em **Arquivadas**. O prazo inicial para exclusão
é de 15 dias e pode ser ajustado nas configurações ou no momento de arquivar.
Restaurar a atividade cancela o prazo.

## Desenvolvimento

Use Node.js 24.21.0 e npm. Na raiz do clone, execute:

```sh
npm ci
npm start
```

Para validar uma mudança, execute:

```sh
npm run check
npm run test:core
npm run setup:browser
npm run test:ui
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
