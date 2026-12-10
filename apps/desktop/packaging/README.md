# Distribuição local do Mirai

Na raiz do repositório, use Node 24.21.0, execute `npm ci` e depois `npm run package:local`. O diretório `dist/packages/` recebe a aplicação descompactada. Conserve a pasta inteira ao mover a distribuição.

| Sistema | Comando de build | Aplicação |
| --- | --- | --- |
| Windows x64 | `npm run package:local -- win32 x64` | `dist/packages/Mirai-win32-x64/Mirai.exe` |
| Linux x64 com glibc, inclusive WSLg | `npm run package:local -- linux x64` | `dist/packages/Mirai-linux-x64/Mirai` |
| macOS em Apple Silicon | `npm run package:local -- darwin arm64` no Mac | `dist/packages/Mirai-darwin-arm64/Mirai.app` |

O segundo argumento também aceita `arm64` em Windows/Linux e `x64` no macOS Intel. O build precisa de conexão para baixar as distribuições fixadas de Electron, Node e das dependências nativas. O pacote Windows inclui o serviço para as distribuições WSL da mesma arquitetura. A janela descobre as distribuições com `wsl.exe --list --quiet`.

Instale Git, o CLI Codex e o VS Code no ambiente em que pretende usá-los. Para abrir uma pasta da distribuição pelo editor Windows, instale a extensão WSL do VS Code. Autentique o Codex ou o Claude Code no ambiente do workspace. O pacote inclui o executável Claude do SDK. O serviço aceita os caminhos absolutos `MIRAI_CODEX_PATH`, `MIRAI_CLAUDE_PATH` e `MIRAI_VSCODE_PATH` para instalações personalizadas.

O build inspeciona o executável do desktop e os binários de cada alvo. Para os alvos compatíveis com a máquina, também inicia o serviço e um PTY com o Node do pacote. Quando há uma sessão gráfica compatível, abre a janela empacotada com perfil temporário e consulta o serviço pelo preload.
