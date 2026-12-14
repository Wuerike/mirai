# Distribuição local do Mirai

Use o sistema e a arquitetura de destino. Na raiz do projeto, com Node 24.21.0, execute `npm ci` e `npm run installer`. Os instaladores ficam em `dist/installers/`. Para gerar apenas o aplicativo descompactado em `dist/packages/`, use `npm run package:local`. O build usa a distribuição fixada do Electron e os pacotes nativos do serviço. `npm start` continua disponível para desenvolvimento.

| Destino | Ferramentas de build | Instalação |
| --- | --- | --- |
| Debian/Ubuntu x64 | tar e dpkg-deb | Pacote .deb com lançador no menu de aplicativos |
| Windows x64 | tar e Inno Setup 6 (ISCC.exe em Program Files, no PATH ou indicado por ISCC_PATH) | Instalador .exe por usuário com atalho no menu Iniciar |
| macOS Apple silicon ou Intel | tar, codesign e productbuild | Pacote .pkg da arquitetura do host, com Mirai.app em /Applications |

O ícone do aplicativo usa o Giro em Maré. O build do Windows incorpora o ICO no executável e no instalador. O macOS usa ICNS no bundle. Os builds locais do macOS usam assinatura ad hoc. Publicação com Developer ID e notarização Apple, ou assinatura Authenticode no Windows, exige credenciais do distribuidor.

Instale Git e o VS Code no ambiente em que pretende usá-los e autentique os agentes desejados. O pacote inclui Node, PTY, DuckDB e os componentes nativos dos SDKs de Claude e Copilot. O serviço aceita os caminhos absolutos `MIRAI_CLAUDE_PATH` e `MIRAI_VSCODE_PATH` para instalações personalizadas.

O empacotador confere formato e arquitetura dos binários e executa o serviço, os SDKs, um terminal e uma consulta DuckDB. O workflow de distribuição instala cada artefato no sistema correspondente e abre o desktop com um perfil temporário para verificar a conexão ao serviço. Em uma execução manual, marque `verify_only` para obter os quatro artefatos e os resultados dos testes sem publicar a versão. Para repetir essa última prova localmente, use `npm run test:installed -- "<caminho do executável>"`.
