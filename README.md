# Mirai

O Mirai é um aplicativo desktop que reúne agentes de código, repositórios Git,
arquivos e terminais em uma atividade. Você pode pedir ao agente que altere um
arquivo, abrir o resultado pelo chat e revisar o diff na mesma janela. Cada
atividade guarda suas próprias abas quando você muda de tarefa ou reabre o app.

![Uma atividade com conversa e explorador no Mirai](.specs/features/area-de-trabalho/captures/03-conversa-atividade-teste-2.running.png)

## Instalar

Baixe o instalador do seu sistema na [release mais recente](https://github.com/Wuerike/mirai/releases/latest).
A instalação inclui o aplicativo e o runtime Node usado pelo serviço local.

| Sistema | Arquivo | Como instalar e abrir |
| --- | --- | --- |
| Windows x64 | `Mirai-<versão>-windows-x64.exe` | Execute o instalador e abra **Mirai** no menu Iniciar. A instalação é por usuário. |
| Debian ou Ubuntu x64 com interface gráfica | `Mirai-<versão>-linux-x64.deb` | Na pasta do download, execute `sudo apt install ./Mirai-*-linux-x64.deb`. Abra **Mirai** pelo menu de aplicativos ou execute `mirai`. |
| macOS em Apple Silicon | `Mirai-<versão>-macos-arm64.pkg` | Abra o pacote, conclua a instalação e abra **Mirai** em **Aplicativos**. |

Os instaladores Windows e macOS são distribuídos sem assinatura de editor.
O sistema pode pedir confirmação de procedência. Cada release inclui
`SHA256SUMS` para conferir os arquivos baixados.

### Instalar pelo terminal

Na mesma release, baixe `install.ps1` para Windows ou `install.sh` para
Linux/macOS. Na pasta do download, execute o comando do seu sistema. O script
baixa o instalador correspondente e verifica seu SHA-256 antes de abri-lo.

**Windows (PowerShell)**

```powershell
.\install.ps1
```

**Linux e macOS**

```sh
sh ./install.sh
```

Para escolher uma versão específica, use `.\install.ps1 -Version v0.1.0` ou
`sh ./install.sh v0.1.0`. Para atualizar, feche o Mirai e instale a nova
versão. Se o app pedir para reiniciar o serviço, conclua os comandos e turnos
em andamento antes de confirmar.

## Criar a primeira atividade

1. Instale o Git no ambiente onde ficam os seus repositórios. Para usar o
   Codex, instale o CLI e execute `codex login` nesse mesmo ambiente. No
   Windows, você também pode selecionar uma distribuição WSL instalada.
2. Abra **Projetos e grupos** e cadastre o caminho de um clone Git que já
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
`dist/installers/`. O Windows requer Inno Setup 6, o Linux requer `dpkg-deb`
e o macOS usa `productbuild`. Para gerar apenas a pasta do aplicativo,
consulte o [guia de empacotamento](apps/desktop/packaging/README.md).

O GitHub Actions compila e testa cada push em `main` e cada pull request.
Para distribuir uma versão, atualize as versões dos manifests e o lockfile,
envie a alteração e crie uma tag `vX.Y.Z` correspondente ao `package.json`
da raiz. Você também pode executar **Distribuir instaladores** manualmente
em `main`. Após os testes e os três builds passarem, o workflow publica os
instaladores, os scripts e os checksums no GitHub Releases.
