> Registro histórico da suíte anterior à remoção dos testes de interface. Para a validação atual, consulte a [execução local](execucao-local.md) e a [CI](ci.md).

# Auditoria da suíte do Mirai

Base `3ed2804`, revisão de 24 de dezembro de 2026. Consulte o [índice do inventário](inventario.json), a [estratégia](estrategia.md), a [execução local](execucao-local.md), o [CI](ci.md) e os [resultados](resultados.md).

## Diagnóstico

A suíte já observava comportamento de ponta a ponta com Electron, React, IPC, serviço, SQLite, Git e PTY. Os agentes roteirizados tornam as respostas locais e repetíveis. Os pontos mais frágeis eram a sincronização entre camadas, a dependência de configuração da máquina e cenários distintos que executavam a mesma ação. Várias verificações só consultavam o estado otimista do renderer ou um sinal intermediário.

| Gravidade | Evidência | Intervenção |
| --- | --- | --- |
| Alta | A [release anterior](https://github.com/Wuerike/mirai/actions/runs/51657403692) teve 56 registros de falha entre 610 testes. A [última](https://github.com/Wuerike/mirai/actions/runs/51666777849) ainda falhou em duas jornadas entre 615. | Observar a confirmação de fechamento e reabertura de VIDA-01 no serviço e o foco dos painéis antes de redimensionar. |
| Alta | Mutantes com perda de conteúdo da mensagem, escrita obsoleta e perda de idempotência sobreviveram à suíte original. | Conferir a mensagem persistida e testar conflito, repetição e reabertura do rascunho. |
| Alta | Duas operações Git do serviço falharam sem identidade global. O ensaio autenticado de leitura podia repetir texto revelado antes. | Configurar identidade temporária e exigir uma leitura do turno com valor inédito. |
| Alta | Editor, barra lateral e provedores simulados ficavam fora do Build. | Passaram a bloquear a integração, junto com os testes de distribuição. |
| Média | A seleção do layout podia ser lida com o foco atualizado e a aba anterior. A rolagem podia ser medida antes de o diff terminar de restaurar a vista. | Conferir a chave persistida, decorações do diff, posição estável e efetiva passagem pela outra aba. |
| Média | O calendário de atualização não tinha prova de recuperação após rejeição compartilhada. O benchmark SQL só comparava escopos do Oniguruma. | Adicionar CHECK-05 negativo e verificar ambos os motores nas 130 linhas. |
| Média | Regras de teclado e opções de esforço aceitavam resultados incompletos. | Distinguir contexto, prefixo e tecla isolada. Conferir a sequência e a volta da seleção. |
| Média | Um arquivo de quase 11 mil linhas, execução serial e pouca evidência agregada dificultavam diagnóstico. | Separar módulos, medir cenários e validar quatro relatórios. |

## Revisão de 3ed2804

O serviço passou a escutar onExit antes de pedir a saída do PTY e espera os terminais de todas as atividades antes de fechar o banco em finally. A proteção contra encerramento repetido é adequada. Continua possível uma parada falhar pelo prazo se um PTY não sair. O ensaio de encerramento real permanece relevante. A retomada da prévia HTML pertence ao sandbox do produto e não foi alterada nesta revisão.

A normalização por realpath no Windows e a escala fixa estabilizam a comparação com o runner. Ainda falta qualificar DPI fracionário. A espera pelo evento mirai-keys após gravar as regras é mais precisa do que atrasar o relógio. A presença do elemento, sozinha, não comprova que terminou a transferência inicial de foco. O catálogo já tinha melhorias de sincronização. Os novos controles observam fontes e resultados da navegação.

## Alcance e interpretação

Os relatórios [desktop](experience.md), [serviço](servico.md) e [catálogo](ui.md) detalham evidências e limitações. O inventário cruza inscrições, código, parâmetros e resultados disponíveis. O contrato aparece no nome ou campo contrato. A coluna de critérios registra observações do código e pode mostrar somente a linha inicial de uma expressão multilinha. A linha de destino aponta para o corpo completo. A classificação por caso combina análise estática, observação de execução e revisão dirigida. Não houve inspeção humana exaustiva de cada assertion nem injeção de defeitos em cada teste.

Os números de falha de execuções diferentes não medem a taxa de intermitência. Pais e filhos podem registrar a mesma causa. Não se atribuem todas as variações ao último commit. Não houve alteração de versão, produto ou requisito de publicação.

### Falsos positivos confirmados durante a regressão

O popover de atalhos já podia estar aberto enquanto o React ainda não havia montado seus botões. A condição every em uma lista vazia devolvia verdadeiro. Exigir conteúdo revelou duas leituras vazias em três execuções. O teste aguarda foco, verifica a última opção habilitada após End, exige geometria positiva e os mesmos rótulos dentro da janela depois de redimensionar e confirma Escape. As três repetições seguintes passaram, junto com o caso vizinho de tema.

No diff o Monaco só restaura o estado anterior ao atualizar as diferenças. Um evento de roda anterior a essa atualização podia acabar sobrescrito. A espera pela linha de inserção e pela rolagem estabilizada preserva a comparação exata. No cadastro de atividade o botão de criação também existe enquanto a conexão está indisponível. A fixture agora espera o botão habilitado. Não foi possível provar que esse era o único motivo da falha observada no formulário.
