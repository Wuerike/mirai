# Executar QA localmente

Use Node 24.21.0, Git, Chrome e as dependências do Electron. Faça `npm ci` em uma cópia de trabalho descartável por sistema operacional. Não reutilize os módulos nativos do Windows no WSL. Para Electron sem tela no Linux, use uma sessão de desktop virtual, por exemplo `dbus-run-session -- xvfb-run -a -s "-screen 0 1920x1080x24" npm run test:desktop`.

| Objetivo | Comando |
| --- | --- |
| Validar o particionamento sem abrir janelas | `node --test scripts/desktop-plan.test.mjs` |
| Ver quantidades e previsão | `node scripts/test-desktop.mjs plan` |
| Verificar regras rápidas de edição | `npm run test:file-editor` |
| Exercitar integrações de arquivo e Git | `npm run test:right-sidebar` |
| Serviço, migrações e agentes simulados | `npm run test:activity-sessions`, `npm run test:schema`, `npm run test:agents` |
| Jornada curta com build | `npm run test:smoke` |
| Regressão completa em série com build | `npm run test:desktop` |
| Pré-release local sem empacotar nem publicar | `npm run release:validate` |
| Catálogo e acessibilidade | `npm run build:storybook && npm run test:ui` |

Após `npm run build`, as entradas abaixo reutilizam o produto local. Refaça o build ao mudar código da aplicação. Execute uma por vez em cada cópia. O build substitui dist/ui e o harness grava bundles em dist.

| Seleção | Comando |
| --- | --- |
| Nome ou requisito do teste principal, expressão regular sem distinguir caixa | `npm run test:desktop:domain -- "VIDA-01|Laterais flutuantes"` |
| Desempenho com coleta e controles negativos | `npm run test:desktop:domain -- "TERM-01"` |
| Grupo específico, de 1 a 4 | `npm run test:desktop:shard -- 2` |
| Conferir os quatro JSON da mesma revisão e plataforma em dist/qa | `node scripts/test-desktop.mjs merge` |
| Reproduzir pais com falhas no relatório | `npm run test:desktop:failed -- dist/qa/desktop-full.json` |
| Verificar temas ou o recorte do PR | `npm run test:ui:themes`, `npm run test:ui:desktop` |
| Atualizações com dados locais | `node --test apps/desktop/test/updates.mjs` |

Para investigar intermitência, repita a seleção em processos novos, guardando o JSON de cada rodada antes de iniciar outra. Compare também a janela de execução completa e a execução individual. Uma falha continua sendo falha mesmo se uma rodada posterior passar. O subteste roda com o pai. Se o processo terminar sem relatório, consulte a primeira falha no log do job.

Use HOME, perfil Electron, diretório de dados e configuração Git temporários. Separe a sessão gráfica quando houver testes de foco ou clipboard. Evite credenciais de provedores e não execute os comandos live ou de instalação na conta pessoal. A pré-release local não comprova os instaladores, a transição de versões ou os quatro destinos de empacotamento. Consulte [CI](ci.md) e [migrações](../migracoes.md).
