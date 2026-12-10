# Distribuição local do Mirai

Na raiz do repositório, use Node 24.21.0, execute `npm ci` e depois `npm run package:local`. O diretório `dist/packages/Mirai-linux-x64/` recebe a aplicação descompactada (`Mirai`). Conserve a pasta inteira ao mover a distribuição. O build precisa de conexão para baixar as distribuições fixadas de Electron, Node e das dependências nativas.

Instale Git e o VS Code no ambiente em que pretende usá-los e autentique o Claude Code. O pacote inclui o executável Claude do SDK. O serviço aceita os caminhos absolutos `MIRAI_CLAUDE_PATH` e `MIRAI_VSCODE_PATH` para instalações personalizadas.

O build inspeciona o executável do desktop e os binários do alvo. Também inicia o serviço e um PTY com o Node do pacote. Quando há uma sessão gráfica, abre a janela empacotada com perfil temporário e consulta o serviço pelo preload.
