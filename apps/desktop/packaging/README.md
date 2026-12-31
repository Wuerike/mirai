# Distribuição local do Mirai

Use o sistema e a arquitetura de destino. Na raiz do projeto, com Node 24.21.0, execute `npm ci` e `npm run installer`. Os instaladores ficam em `dist/installers/`. Para gerar apenas o aplicativo descompactado em `dist/packages/`, use `npm run package:local`. O build usa a distribuição fixada do Electron e os pacotes nativos do serviço. `npm start` continua disponível para desenvolvimento.

| Destino | Ferramentas de build | Instalação |
| --- | --- | --- |
| Linux x64 | curl, sha256sum e squashfs-tools | AppImage executável por usuário |
| Debian/Ubuntu x64 | tar e dpkg-deb | Pacote .deb com lançador no menu de aplicativos |
| Windows x64 | tar e Inno Setup 6 (ISCC.exe em Program Files, no PATH ou indicado por ISCC_PATH) | Instalador .exe por usuário com atalho no menu Iniciar |
| macOS Apple silicon ou Intel | tar, codesign e productbuild | Pacote .pkg da arquitetura do host, com Mirai.app em /Applications |

Para gerar o AppImage em Linux x64, execute `npm run installer:appimage`. O build verifica o SHA-256 do runtime e inclui o mesmo serviço do pacote Debian. Na primeira execução o serviço prepara a pasta de atividades. O AppImage precisa de suporte ao sandbox do Chromium e FUSE ou extração com `--appimage-extract-and-run`. Ele consulta a versão pelo manifesto assinado e abre a release para atualização manual. Confira o arquivo em `SHA256SUMS` e mantenha a permissão de execução ao substituí-lo.

Os ícones de sistema ficam em [icons](icons/), com uma pasta por tema. O executável e o instalador do Windows, o bundle do macOS e os lançadores do Linux usam Midori escuro por padrão.

Ao adicionar um tema ou alterar a marca, execute `npm run generate:icons` na raiz em uma sessão gráfica. O [script](../../../scripts/generate-icons.mjs) lê [os temas oficiais](../../../packages/contracts/src/themes.ts), aplica as cores de [tokens.css](../../ui/src/styles/tokens.css) à [andorinha](../../ui/public/mirai.svg) e grava SVG, PNG e ICO por tema. Também gera o ICNS do tema padrão. Confira **Ações → Marca** no Storybook e inclua os arquivos gerados no Git. O build copia os arquivos prontos para `dist/desktop/icons`.

No Windows, o Mirai informa ao grupo da janela o caminho do ICO do tema. No perfil padrão da instalação, o Mirai também atualiza os atalhos padrão do Iniciar e da barra de tarefas que apontam para o mesmo executável, inclusive após a reabertura pelo atualizador. O Mirai preserva atalhos com argumentos ou ícones personalizados. O modo de desenvolvimento e os perfis em outras pastas preservam todos os atalhos da instalação.

Os builds locais do macOS usam assinatura ad hoc. Publicação com Developer ID e notarização Apple, ou assinatura Authenticode no Windows, exige credenciais do distribuidor.

Instale Git e o VS Code no ambiente em que pretende usá-los. Instale o cliente oficial separadamente. Em **Configurações → Sessões**, use **Detectar novamente** e faça login se necessário. O pacote inclui Node, PTY e DuckDB. O serviço aceita os caminhos absolutos `MIRAI_CODEX_PATH`, `MIRAI_CLAUDE_PATH`, `MIRAI_COPILOT_PATH`, `MIRAI_OPENCODE_PATH` e `MIRAI_VSCODE_PATH` para instalações personalizadas.

O empacotador confere formato e arquitetura dos binários, procura clientes e SDKs embutidos na árvore e executa o serviço, um terminal e uma consulta DuckDB. O workflow de distribuição instala cada artefato no sistema correspondente e abre o desktop com um perfil temporário para verificar a conexão ao serviço. Em uma execução manual, marque `verify_only` para obter os cinco artefatos e os resultados dos testes sem publicar a versão. Para repetir essa última prova localmente, use `npm run test:installed -- "<caminho do executável>"`.

## Comparação com a distribuição anterior

Use Windows x64, Linux x64, macOS arm64 e macOS x64 descartáveis. Em cada destino, compile a referência `11009c374da35c0bc88ac8c035a54cdbdb355b9a` e a revisão candidata na mesma máquina ou no mesmo job. Use a mesma versão de Node, Electron e compilador, a mesma compressão e o mesmo modo de assinatura. Mantenha as árvores de código em diretórios separados e execute `npm ci` e `npm run installer` em cada uma.

O instalador e a medição candidata ficam em `dist/installers`. A medição registra a revisão, a arquitetura, os bytes, o SHA-256, as condições de build e o inventário do produto. Para registrar a referência a partir dos artefatos originais, execute na árvore candidata o comando abaixo. Guarde o JSON e o instalador original em `baseline` e o JSON e o instalador candidato em `current`, dentro de `dist/pack-evidence`.

```sh
node apps/desktop/packaging/pack-baseline.mjs --source "<árvore da referência>" --out dist/pack-evidence/baseline
```

Em CI com um tarball de código-fonte, defina `MIRAI_PACK_REVISION` com o SHA completo da revisão que originou o tarball. Para medir a referência, passe o SHA da referência nessa variável. Para compilar a candidata e registrar os ensaios dela, passe o SHA da candidata. O script também aceita `GITHUB_SHA` quando ele representa a árvore que está sendo usada. Num checkout Git, a revisão declarada precisa coincidir com `HEAD` e a prova exige a árvore limpa. Separe os dois builds no CI e arquive os JSONs junto dos instaladores correspondentes.

Instale o artefato candidato do destino em uma máquina descartável. Use o caminho real do executável, como `/opt/mirai/Mirai`, `/Applications/Mirai.app/Contents/MacOS/Mirai` ou `%LOCALAPPDATA%\Programs\Mirai\Mirai.exe`. Mantenha o instalador original e o JSON do build no mesmo diretório. O ensaio abre o desktop com um perfil temporário, verifica a arquitetura do executável e do Node e compara a árvore instalada com a medição.

```sh
npm run test:installed -- "<executável instalado>" --pack "<instalador candidato>" --out dist/pack-evidence/installed
```

Para cada um de `codex`, `claude`, `copilot` e `opencode`, use um ambiente descartável e uma conta de teste autorizada. Comece com a detecção vazia, instale o cliente oficial fora do Mirai, use **Detectar novamente**, conclua o login e confira seu retorno às listas. Feche o desktop antes do ensaio automatizado. Ele inicia o serviço da instalação, abre uma conversa com o cliente escolhido, reinicia o serviço e pede que o cliente recupere um texto da primeira conversa pelo mesmo ID nativo. O teste pode consumir cota. Os registros guardam hashes de identificação e de respostas, sem texto de conversa ou credenciais.

```sh
npm run test:pack-agents -- --disposable --agent codex \
  --executable "<executável instalado>" --pack "<instalador candidato>" --out dist/pack-evidence/agents
```

Reúna as pastas `baseline`, `current`, `installed` e `agents` dos destinos. A primeira contém os quatro instaladores originais e suas medições. A segunda contém os quatro candidatos e suas medições. A terceira contém quatro resultados de inicialização e de inspeção da instalação. A quarta contém os quatro registros de abertura e retomada com clientes reais. Na revisão candidata, execute os comandos abaixo. Use `MIRAI_PACK_EVIDENCE` se os arquivos estiverem em outra pasta.

```sh
npm run build:node
node --test --test-isolation=none --test-reporter=spec apps/desktop/test/pack-native.mjs
```

## Atualizações integradas

A primeira versão com o atualizador exige a instalação inicial descrita no [README](../../../README.md). O serviço e o desktop vêm do mesmo pacote. O Mirai instalado verifica a última versão estável na abertura e a cada seis horas. O aviso no rodapé oferece as notas e o tamanho antes de baixar. Para instalar, termine os turnos, encerre os terminais de todas as atividades e confirme **Instalar e reiniciar**. A reabertura usa a conta e o perfil originais. Em **Configurações → Atualizações**, confira o resultado ou tente novamente. Se o Mirai não voltar, siga o diálogo de recuperação e use o instalador da tag indicada.

### Distribuição manual no macOS

O workflow usa `MIRAI_MAC_MANUAL=1`. Os runners do GitHub instalam os dois pacotes macOS, abrem o aplicativo e conferem o serviço local. Cada prova registra a revisão e o hash do instalador, que a publicação confere antes de assinar o manifesto dos quatro destinos. No Windows e no Linux o workflow também executa as transições de atualização descritas abaixo.

No Mac, o aplicativo usa assinatura ad hoc. O PKG não tem assinatura Developer ID nem notarização. O Mirai verifica a oferta assinada e abre a página da release para instalação manual. O pacote não inclui o daemon de atualização. As instruções de autorização e os testes de transição para Mac abaixo se aplicam somente à distribuição com Developer ID, que exige as duas identidades, os runners descartáveis e a execução sem `MIRAI_MAC_MANUAL`.

### Chaves e ambientes

- Use Ed25519. A variável do repositório `MIRAI_UPDATE_PUBLIC_KEY` contém a chave pública PEM em SPKI. O segredo `MIRAI_UPDATE_PRIVATE_KEY` contém a chave privada PEM em PKCS#8. Apenas a etapa de assinatura da publicação lê a chave privada. Mantenha a chave pública estável. Antes de substituí-la, distribua o suporte à sucessora em uma versão assinada com a chave anterior.
- Sem chave configurada, o build local cria uma chave pública efêmera e marca o pacote como ensaio. Para controlar a origem durante um ensaio, gere A com `MIRAI_UPDATE_TEST_PUBLIC_KEY`. Só A com modo de ensaio aceita `MIRAI_UPDATE_TEST_ORIGIN` no endereço de loopback e a porta CDP de reabertura. Uma distribuição de produção recusa insumos de ensaio.
- Em `verify_only`, B também recebe chave de ensaio. A matriz usa chaves efêmeras, confere os pacotes e o manifesto e termina sem publicar. Nenhum artefato de ensaio deve ser distribuído aos usuários.
- Em produção, B já contém a chave pública definitiva durante o ensaio. A recebe uma chave efêmera cujo par assina os quatro arquivos de B para a transição. A chave de A só vale para confirmar aquela instalação. A publicação confere novamente os mesmos bytes de B e a chave que o desktop reaberto carregou. Só então assina e verifica `mirai-update.json` e `mirai-update.sig` e os entrega junto com os instaladores e `SHA256SUMS`.

### Máquinas descartáveis

Execute o [workflow de distribuição](../../../.github/workflows/release.yml) em máquinas de teste sem instalação pessoal e com uma sessão de usuário. A transição troca o aplicativo instalado no sistema. O perfil temporário isola os dados do ensaio. Ele não isola os binários.

| Destino | Preparação |
| --- | --- |
| Windows x64 | Windows 2025 com Inno Setup 6. Instale A na pasta padrão da conta. Não eleve o instalador e mantenha a mesma sessão para testar B. |
| Ubuntu 24.04 x64 | APT, polkit, Xvfb e usuário comum. Passe `MIRAI_SERVICE_USER` ao instalar A. O workflow cria uma regra de polkit temporária limitada à conta de teste e ao auxiliar de root em `/opt/mirai/resources/app/desktop/linux-update.cjs`. Primeiro nega e depois concede a autorização. Remove a regra ao sair. Em uma sessão gráfica manual, use o agente de autenticação do sistema. |
| macOS arm64 e x64 | macOS 13 ou superior com Xcode e Swift. Use runners descartáveis da equipe com os rótulos `self-hosted`, `macOS`, `ARM64` ou `X64` e `mirai-disposable`. Mantenha uma sessão gráfica com acesso aos certificados na chaveira e permissão para instalar A com `sudo -n installer`. Use máquinas limpas sem aprovação prévia do daemon. |

No Mac, configure as variáveis `MIRAI_MAC_APPLICATION_IDENTITY` e `MIRAI_MAC_INSTALLER_IDENTITY` com os nomes completos dos certificados Developer ID Application e Developer ID Installer, incluindo o mesmo identificador da equipe entre parênteses. A assinatura ad hoc de desenvolvimento não habilita a instalação integrada. Na primeira passagem, cancele o pedido de autorização. Na segunda, autorize o Mirai em **Ajustes do Sistema → Geral → Itens de Início** e clique em **Continuar**. Esse consentimento exige uma pessoa na sessão gráfica. O Mirai não recebe senhas. Descarte os runners e revogue seu registro após a execução.

### Reproduzir a matriz localmente

1. Em quatro máquinas descartáveis na mesma revisão, gere B com `npm ci` e `npm run installer`. Reúna os quatro arquivos em `dist/installers` de cada máquina. Mantenha os originais inalterados.
2. Prepare um segundo checkout limpo da mesma revisão em `rehearsal` e execute `npm ci` nele. Na raiz principal, rode `node apps/desktop/packaging/release.mjs trial`. Isso grava a assinatura de ensaio de B em `dist/update-evidence/test/<plataforma>-<arquitetura>` e atribui a A uma versão anterior apenas no checkout de ensaio.
3. No checkout de ensaio, defina `MIRAI_UPDATE_TEST_PUBLIC_KEY` com o conteúdo de `public.pem` do diretório anterior. Remova `MIRAI_UPDATE_PUBLIC_KEY` do ambiente de A. Gere A com `npm run installer`, copie o instalador para `dist/update-evidence/from` da raiz principal e instale A na pasta padrão da máquina descartável. Copie apenas `mirai-update.json` e `mirai-update.sig` do diretório de ensaio para junto dos arquivos de B.
4. Execute o comando abaixo no checkout principal, substituindo o caminho de A. No Linux e no Mac execute primeiro com `--deny` e recuse a autorização do sistema. Repita sem a opção e autorize a instalação. No Windows faça apenas a segunda execução.

```sh
node apps/desktop/packaging/update-smoke.mjs --disposable \
  --from dist/update-evidence/from/<instalador-de-A> \
  --to dist/installers --revision "$(git rev-parse HEAD)" \
  --out dist/update-evidence/results
```

A automação dirige os controles do desktop instalado e espera até 20 minutos pela transição. O produto conserva os limites de 15 segundos para consultar, 60 segundos sem progresso no download e 60 segundos para confirmar a reabertura. A prova usa dados sintéticos de atividade, mensagem, abas e rascunho em um perfil descartável. Ela confere os processos, a conta, o serviço, o perfil e os dados preservados. O histórico registra somente as etapas da atualização.

Durante o ensaio, a automação rejeita pedidos de senha e campos de entrada no painel de atualização. O observador não lê o conteúdo dos campos. No Linux e no macOS, o auxiliar de A registra no perfil descartável o mecanismo observado (`pkexec` ou `SMAppService`) e o resultado da autorização. A automação só aceita a transição se esse registro corresponder ao desfecho visto após a reabertura. Resultados antigos sem esse registro exigem repetir o ensaio.

Reúna os diretórios `from`, `results` e `test` dos quatro destinos em `dist/update-evidence`. Na mesma revisão, mantenha B em `dist/installers`, execute `npm run build:node` e `node --test apps/desktop/test/update-native.mjs`. As variáveis `MIRAI_UPDATE_EVIDENCE` e `MIRAI_UPDATE_INSTALLERS` permitem indicar outras pastas. O verificador exige os quatro destinos, os pacotes e assinaturas correspondentes, os resultados de recusa nos sistemas que pedem elevação e o retorno dos dados. Uma matriz incompleta bloqueia a publicação.
