> Registro histórico da suíte anterior à remoção dos testes de interface. Para a validação atual, consulte a [execução local](execucao-local.md) e a [CI](ci.md).

# Resultados de QA

## Referências e escopo

| Execução | Ambiente | Resultado | Duração |
| --- | --- | --- | --- |
| [51657403692](https://github.com/Wuerike/mirai/actions/runs/51657403692) | Windows, 9b04c54 | 554 passaram e 56 falharam | 27 min 40 s de testes |
| [51666777849](https://github.com/Wuerike/mirai/actions/runs/51666777849) | Windows, 3ed2804 | 613 passaram e 2 falharam | 21 min 31 s de testes, release bloqueada aos 22 min 38 s |
| Atualizações locais | Windows, Node 24.15.0 | 131/131 antes e 132/132 depois | 23,65 s e 21,21 s |
| Atualizações locais | Linux, Node 24.21.0 | 132/132 | 4,07 s |
| Catálogo Chrome | Linux | 34/34 em cada execução | 48,38 s antes, 25,00 e 28,05 s depois |
| Serviço | Linux | 588 passaram e 1 condicional Windows com WSL | [tempos por suíte](servico.md) |
| Primeira regressão distribuída | Linux, quatro displays Xvfb | 608 passaram e 8 falharam | 637,18 / 532,50 / 542,59 / 586,62 s por grupo |
| Segunda regressão distribuída | Linux | 614 passaram e 2 falharam | 500,73 / 437,56 / 439,99 / 456,34 s por grupo |
| Regressão final distribuída | Linux | **616 passaram, nenhuma falha ou pulo** | 472,33 / 428,14 / 418,64 / 444,77 s por grupo |

A última rodada levou aproximadamente **7 min 56 s** do início do primeiro log ao término do último, sem instalação ou build. Os outros três grupos começaram 32 s depois do primeiro para deixar o benchmark medir sem concorrência. Cada grupo usou um display, diretório, sessão D-Bus e HOME próprios. Os 513 pais somaram 1.762,30 s de trabalho. Os campos linuxFinalMs e grupoLinux em [experiência](experience.json) e [infraestrutura](infraestrutura.json) permitem localizar cada uma das 616 medições, incluindo os 103 filhos. A consolidação validou 165, 170, 145 e 136 registros por grupo. A contagem por nome foi conferida também contra o inventário.

O histórico de 45 minutos locais não foi reproduzido na mesma máquina com as mesmas condições. O tempo de GitHub após a alteração permanece desconhecido. A redução observada no catálogo foi de 42–48% fora do build. As execuções de atualizações e de serviço não comprovam ganho de velocidade. Nenhuma taxa global de cobertura de linhas foi medida.

## Execução desktop

Os logs de referência continham 512 pais únicos no Windows e 103 subtestes. Os maiores custos foram NOTICE-09 com 44,04 s, o instrumento de pintura com 30,95 s e PACK-114 com 11,95 s. O Linux possui um teste adicional de integração com a sessão gráfica. A distribuição Windows calculada foi 122, 129, 132 e 129 pais. Os testes do planejador passaram nos dois sistemas. O controle negativo confirmou a rejeição de omissão, duplicação, substituição e falha de subteste.

A execução de quatro grupos em um único Windows foi interrompida por contenção. Alguns cenários chegaram a 15–40 s e houve falhas em atalhos, geometria e diff. As quatro árvores de processos foram encerradas e as cópias temporárias removidas. Uma tentativa anterior de reprodução durante o build perdeu o index.html. Não contabilizamos essa tentativa como defeito do produto. As duas falhas de 3ed2804 passaram em três execuções válidas no Windows. Outro recorte Windows passou em 11/11 em 73,09 s e o recorte posterior de layout, ícone e configurações em 3/3 em 15,87 s.

No Linux, o agregador recusou a primeira rodada por TERM-01, rolagem do diff, PACK-115, largura da lateral flutuante, restauração de layout, ícone da seção ativa, layout dos cartões de configuração e menu de atalhos. A reprodução em série pelo comando failed passou em 12/12 em 45,58 s, incluindo os demais benchmarks. A investigação adicional do menu detectou um falso positivo. Consulte a [auditoria](auditoria.md). Os ajustes de preparação por teclado preservam cliques reais nos ícones, nos divisores e nas jornadas vizinhas de painel.

| Pintura p95 em ms | Envio frio | Envio quente | Terminal |
| --- | ---: | ---: | ---: |
| Referência Windows Actions | 15,29 | 21,18 | 24,51 |
| Windows local após espera das fontes | 30,62 | 29,19 | 46,19 |
| Primeira distribuição Linux sob carga | 70,15 | 36,69 | 63,08 |
| Reprodução Linux em série | 41,97 | 33,52 | 33,78 |
| Segunda medição Linux sem outros grupos concorrentes | 24,18 | 23,62 | 39,99 |
| Terceira medição Linux sem outros grupos concorrentes | 22,44 | 18,31 | 31,88 |

A segunda rodada falhou em PACK-106 e NAME-EDGE-06. No primeiro, o explorador não abriu após a redução da janela. O teste agora espera a lateral recolhida, abre o painel pelo teclado e só então exerce o clique direito e o caminho revelado. PACK-106 e PACK-107 passaram em cinco repetições conjuntas. O caso de erro PACK-118 passou em quatro rodadas. O modo Linux usou o lançador de prova local, sem controlar o gerenciador de arquivos do usuário.

No segundo, as sugestões ficaram vazias após a reconexão. A aba exibida podia divergir da última seleção gravada quando o serviço parava. Esperar apenas os botões ainda permitiu falhas de foco. A versão final exige a seleção gravada antes de desligar, confere as cinco ações bloqueadas, exige o retorno da navegação e compara os três nomes. Os dois casos da segunda rodada passaram em seis reproduções conjuntas pelo executor de falhas após os ajustes. Os relatórios originais foram mantidos separados dessas reproduções durante a validação.

Os limites continuam em 100/100/50 ms. O primeiro ensaio Windows não identificou os glifos da primeira mensagem. A espera por fontes precede a primeira digitação. Uma medição posterior passou, sem estabelecer causalidade. Os cenários negativos de texto coberto, invisível, transparente, fora da janela e eco oculto foram preservados.

## Efetividade

Defeitos temporários em cópias descartáveis exercitaram os seguintes casos. A interpretação vale somente para os defeitos injetados.

* [Serviço](servico.md) detectou cinco das oito alterações antes e as oito depois, incluindo revisão de rascunho, idempotência e regra de prefixo.
* [Electron](experience.md) detectou duplicação de mensagem e inversão de colagem. CHAT-03 passou a detectar truncamento persistido.
* [Catálogo](ui.md) passou a detectar a quebra de ArrowRight na seleção de esforço.
* Uma consulta compartilhada que só libera a promessa em caso de sucesso deixou CHECK-05 positivo verde e falhou no novo teste de recuperação. A troca do primeiro escopo retornado pelo motor JavaScript provocou erro com identificação do motor. A referência íntegra passou com os dois motores.

Não houve regressão funcional do produto confirmada nesta rodada. Permanecem fora da execução os cinco cenários com provedores reais, instalação nativa, transições e publicação. Não houve push nem disparo remoto. TypeScript, build do aplicativo, build Storybook, lint sem erros e actionlint 1.7.9 passaram. Os comandos da pré-release foram verificados por partes, em sistemas diferentes.

## Diagnóstico posterior à auditoria

A [distribuição de 0c16f1e](https://github.com/Wuerike/mirai/actions/runs/51678472522) consolidou 615 registros Windows e recusou dois deles. Os grupos 2 e 3 passaram.

* No grupo 1, UNTITLED recuperou o título da aba, mas o editor não exibiu a segunda linha a tempo. No Windows local a versão original passou três vezes. Em uma cópia temporária, atrasar em 700 ms a chamada draft.put contendo a segunda linha reproduziu o mesmo timeout. A lista de rascunhos já podia informar o título da primeira linha enquanto outra gravação estava na fila. Exigir o conteúdo completo via draft.read antes de reiniciar passou com o mesmo atraso e em três rodadas sem atraso. A verificação da segunda linha após reabertura e a comparação exata do arquivo salvo continuam obrigatórias. O ensaio confirma uma corrida possível. O log remoto não mostra o conteúdo persistido. Recuperar um rascunho já gravado e interromper uma gravação em curso são contratos distintos.
* No grupo 4, NAME-06 AC-10 terminou em 41,72 s com AbortError por timeout. A pilha não identifica o processo e não indica falha na comparação de idioma ou geometria. O harness agora contextualiza a espera inicial com o papel, PID e estado do IPC sem mudar prazos. Os dois cenários passaram juntos em três rodadas finais no Windows local. A causa remota do timeout de NAME-06 permanece em aberto.

Após a alteração dos gatilhos, test:schema passou em Linux e Windows (10/10 em cada ambiente). O contrato exige que Build e Interface sejam reutilizáveis e que a distribuição dependa dos dois. A mudança vale para revisões futuras e não altera a execução da tag já enviada.
