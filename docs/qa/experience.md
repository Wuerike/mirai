> Registro histórico da suíte anterior à remoção dos testes de interface. Para a validação atual, consulte a [execução local](execucao-local.md) e a [CI](ci.md).

# Regressão de experiência no Electron

A referência é o commit `3ed2804` e o log Windows de [interface / full](https://github.com/Wuerike/mirai/actions/runs/51666777849). Os 507 testes principais de experiência e migração de tema somaram 1.250,03 s no Windows. A soma inclui a execução de 103 subtestes. O caso PACK-107 requer uma sessão gráfica Linux, onde o total chega a 508 testes principais. Os cinco benchmarks são outra entrada.

## Como consultar a revisão

O [inventário](experience.json) tem um registro por nome completo. Os caminhos de origem e destino são relativos a `apps/desktop/test/`. O campo `pai` identifica os passos que pertencem à mesma jornada. Para reproduzir um subteste, selecione o pai. `windowsMs` mede o tempo na execução de referência e vale `null` quando o teste não foi registrado no Windows. O tempo do filho já está incluído no pai.

Para obter os casos, coletei as chamadas a `test` durante a importação, sem executar os corpos. Comparei nomes e ordem com o arquivo anterior, conferi os filhos com o log e verifiquei cada linha de destino. A revisão combina leitura de cenários e auxiliares com extração estática de predicados e dependências. O título e, nos critérios parametrizados, o contrato indicam o comportamento esperado. A evidência, quando presente, é um trecho da verificação e pode representar só uma das etapas. A classificação principal registra o risco inicial mais relevante. Considerei essenciais as jornadas com efeitos persistidos, perda de entrada, foco, acesso, despacho ou integridade de estado. Marquei como úteis os refinamentos de apresentação e os fluxos complementares. Uma espera pelo DOM pode ser a própria verificação quando exige o resultado do gesto. Uma condição que só aguarda a preparação não comprova o efeito.

Dos 611 registros, 372 foram classificados como essenciais, 220 como úteis, 12 como frágeis, 4 como redundantes e 3 como pouco efetivos. Os três casos VSC redundantes ganharam verificações distintas. A sobreposição de decisões de nomeação fica documentada abaixo.

Os cenários usam o renderer e a ponte IPC com serviço de teste, perfil e banco temporários, exceto contratos, transporte e montagens explicitadas na coluna de camada. Provedores, respostas de atualização e falhas são controlados. As integrações de Git local, PTY, Monaco, xterm, atalhos e foco dependem do ambiente. Os registros de dependências destacam usos diretos no corpo. Chamadas internas aos auxiliares podem acrescentar dependências.

## Organização

A entrada [experience.mjs](../../apps/desktop/test/experience.mjs) conserva o hook de construção das fixtures e os módulos de socket, Git, atalhos, aparência e tradução. Os 432 testes principais declarados no arquivo original passaram para [48 módulos de domínio](../../apps/desktop/test/experience/). O carregamento sequencial preserva a ordem inclusive quando dependências usam `await` no topo do módulo. Executar a entrada com o filtro de nome mantém a preparação necessária.

Os auxiliares usados por um único domínio ficam junto dos testes. [shared.mjs](../../apps/desktop/test/experience/shared.mjs) reúne operações compartilhadas, inclusive leitura de abas e do banco e a compilação em memória da montagem do compositor. Retirei o auxiliar `dialogAction`, que não tinha chamadas. Nenhum cenário foi excluído. O teste de tema permanece em [theme-selection.mjs](../../apps/desktop/test/theme-selection.mjs).

Para adicionar um domínio, importe o módulo na entrada, preserve um título único com o identificador do requisito e confira a descoberta do executor. Evite recursos compartilhados entre testes principais. As jornadas de configuração de modelos, guia e menções têm subtestes dependentes dos mesmos identificadores e devem permanecer juntas. A matriz de NOTICE-09 leva 44,04 s no Windows. Ela verifica as 24 combinações de idioma, tamanho e tema. Cada filho exercita recuperação de rede e instalação simulada pelo teclado. Cortar combinações ou distribuir apenas os filhos perderia a sequência de ações verificada no pai.

## Achados e correções

| Prioridade | Caso | Risco e decisão |
|---|---|---|
| Alta | CHAT-03 | Uma mensagem truncada podia parecer enviada. A nova verificação recarrega o histórico e exige exatamente uma mensagem com o texto original. |
| Alta | VIDA-01 | A interface exibiu o histórico enquanto o serviço retornava uma lista vazia no Windows. O teste espera a remoção persistida e depois compara a lista inteira com a identidade original. |
| Alta | Laterais flutuantes com teclado | A abertura também move o foco em um efeito e no próximo quadro. O cenário aguarda o painel recolhido, abre com Enter, observa o foco inicial e mantém a exigência de foco no divisor após a seta. Os casos vizinhos ainda exercitam o ponteiro. |
| Alta | Terminais de atividades distintas | Antes de exigir o encerramento dos dois processos, o teste agora rejeita dois resultados com o mesmo PID. |
| Média | Editor, diff, projetos e janela | O primeiro deslocamento positivo no Monaco foi intermediário em uma experiência local. O auxiliar exige estabilidade por quatro quadros. As ações aguardam foco, catálogo, painel ou seleção persistida conforme o caso. |
| Média | Critérios VSC repetidos | VSC-03 AC-07 corrige o arquivo inválido e confirma recuperação. VSC-01 AC-07 tenta selecionar a chave incompatível antes de importar. VSC-06 AC-06 usa F7 fora do editor e depois a sequência dentro dele. Os três pares antigos percorriam os mesmos ramos. |
| Média | Salvamento e diagnóstico | VSC-05 AC-11 verifica no disco a nova tentativa. VSC-06 AC-11 aguarda o diagnóstico antes de ler. Capturas opcionais de preferências e diagnóstico aguardam fontes e pintura. |

Em `3ed2804`, aguardar cada agente em PACK-061 reduz a dependência da ordem de detecção. A largura explícita de PACK-054 mantém os dois painéis sob teste. AGENT-01 cobre os dois lados do comportamento responsivo e preserva o nome acessível. PACK-078 exige rolagem real antes do quadro maior de referência. O progresso da transferência é observado pelo valor informado pela fixture. O PID positivo em ConPTY é uma pré-condição necessária para testar a parada. Esses ajustes foram preservados.

REV CHAT-09 e NAME-06 AC-09 ainda compartilham decisões. A busca de status no segundo tem escopo mais restrito. Manter os dois nomes evita quebrar filtros históricos até existir um contrato comum para ambos os IDs. A matriz isolada do seletor de modelos é candidata a testes de componente para filtragem e níveis de esforço. O comportamento de foco de popovers e a aplicação efetiva no transporte continuam exigindo integração. Os intervalos de observação de ausência de consultas em CAT-10 e na árvore oculta são finitos. Uma sondagem mais tardia pode escapar.

## Efetividade observada

Uma cópia descartável Linux com dependências próprias para a plataforma, HOME temporário, D-Bus de sessão e Xvfb em 1920 por 1080 executou os controles CHAT-02, CHAT-03 e TERM-02 com sucesso. Em cada ensaio alterei apenas a cópia da implementação do serviço, reconstruí a fixture e restaurei o original em seguida.

| Alteração controlada | Resultado |
|---|---|
| Gravar o texto de usuário sem o primeiro caractere em `sessions/chats.ts` | O CHAT-03 antigo passou. A versão reforçada encontrou “exto recuperável” em vez de “texto recuperável”. |
| Emitir outro evento de mensagem do usuário com nova operação no mesmo envio | CHAT-02 falhou ao aguardar exatamente duas mensagens confirmadas. |
| Inverter os caracteres da colagem antes de gravar no PTY em `environment/terminal.ts` | TERM-02 leu “uetsapv” em vez de “upastev”. O ensaio cobre a ordem dentro da colagem. |

Esses resultados medem apenas três defeitos injetados. Não demonstram cobertura global nem regressão do produto.

## Verificação local

No Linux, o recorte de CHAT-02, CHAT-03, PACK-078, rascunho com imagem, VIDA-01, lateral por teclado, rolagem de arquivos e encerramento de terminais passou de 7/8 em 37,64 s na base para 8/8 em 18,54 s após a extração. A base atingiu o limite de espera na abertura da lateral. Esse tempo inclui a falha e variações de carga. Ele não estima ganho da regressão completa. Uma tentativa anterior iniciada antes de concluir o build foi descartada por falta de `dist/ui/index.html`.

A primeira versão estabilizada de VIDA-01, lateral por teclado e rolagem passou em cinco repetições adicionais de cada um. Um recorte complementar passou em 9/9, incluindo PACK-107 Linux, histórico legado e leitura do banco a partir de dois compositores. Os cinco cenários selecionados de importação, concorrência e gravação e os três de teclado passaram no Linux. O lint Biome dos módulos extraídos, entrada e atalhos terminou sem erros. A [execução local](execucao-local.md) e a [estratégia de CI](ci.md) detalham os comandos e a distribuição da suíte.

Depois da centralização da rolagem, executei um segundo recorte com diff de arquivo, PACK-115, VIDA-01, duas laterais flutuantes, rolagem do editor, restauração do layout e ícone da seção ativa. A primeira versão falhou no foco após clique em 500 por 580. O log também registrou saída do processo gráfico, sem estabelecer causalidade. Com Enter no controle da lateral e a seleção confirmada no serviço, os oito passaram em 30,38 s e a restauração passou em mais quatro execuções isoladas. Para repetir em uma cópia Linux, preserve os links dos workspaces npm. Uma cópia que desreferenciou os links falhou antes de inscrever cenários porque o Node recusou TypeScript dentro de `node_modules`.
