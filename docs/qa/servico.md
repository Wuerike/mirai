# Serviço e contratos

Base `3ed2804`. O [inventário](servico.json) reúne 589 registros do Node em Linux, incluindo subtestes e parâmetros que geram testes, e cinco ensaios autenticados opcionais. O nome qualificado e a origem identificam cada inscrição. As linhas apontam para a versão após os ajustes. Em `packages/contracts` não há entrada autônoma de testes. Por exemplo, a resolução de atalhos é exercitada por `file-editor.ts`, enquanto mensagens, identidade e comandos passam também pelas suítes de atividade e agentes.

A conferência cruzou as chamadas TypeScript a `test` e `t.test` com cada resultado TAP, inclusive os quatro provedores nos testes com nome dinâmico. As listas de dados internas de `for…of` aparecem no cenário correspondente quando identificadas. Expressões dinâmicas e outras iterações internas não foram desdobradas em medições independentes. As contagens de assertions são estáticas, incluem chamadas em subtestes e não incluem funções externas. As dependências diretas são indícios do corpo do teste e não cobrem toda a cadeia de chamadas.

A classificação é uma triagem assistida pelo código e pela execução. A prioridade essencial considera risco de perda de dados, estado incorreto, permissões ou interrupção da jornada. A categoria útil inclui projeções, apresentação e contratos auxiliares. Uma assertion de referência ilustra o critério de cada teste mantido. Não houve validação manual exaustiva da precisão de cada oráculo nem prova de equivalência entre camadas. Nenhum caso foi descartado.

## Evidências locais

Clone Linux em WSL com Node 24.21.0, dependências do lock instaladas em cache com `npm ci --offline --ignore-scripts`, `npm run build:node` e bundles esbuild. Cada suíte rodou com HOME temporário, configuração de sistema do Git isolada e bloqueio de SDKs. Os tempos TAP excluem instalação, build e empacotamento de cada teste. Houve sobreposição de processos e carga variável. Os valores de suítes inalteradas vêm de uma única execução. Não se pode inferir ganho de CI pela diferença entre duas amostras locais.

| Comando npm | Base | Após mudanças |
| --- | --- | --- |
| `test:schema` | 10 passaram em 30,07 s | sem alteração |
| `test:activity-sessions` | 312 passaram em 79,94 s | 312 passaram em 76,45 s |
| `test:agents` | 112 passaram em 156,97 s, 1 condicional Windows com WSL | sem alteração |
| `test:right-sidebar` | 87 passaram, 2 falharam em 22,88 s | 89 passaram em 21,92 s |
| `test:file-editor` | 64 passaram em 5,38 s | 65 passaram em 4,27 s |

Os oito casos alterados de editor e barra lateral passaram em três rodadas dirigidas consecutivas. A amostra de 24 execuções não estabelece uma taxa de intermitência. TypeScript passou sem erros e o Biome nos quatro arquivos apontou 152 avisos e 56 informações, sem erros.

O primeiro ensaio do schema fora do npm falhou em seis casos por falta de `npm_execpath`. A entrada usa o próprio npm para validar projetos de prova. O primeiro ensaio de atividades falhou nos dois casos de instalação porque a conta de serviço não conseguia atravessar o diretório pai privado de TMPDIR. A referência válida usou o diretório temporário padrão com as pastas exclusivas da fixture. A duração individual do inventário inclui os subtestes no tempo do pai. Não some esses tempos.

O maior custo de agentes foi PERM-07, com 30,91 s incluindo as variantes de provedor. A recuperação de eventos perdidos PACK-052 levou 7,22 s na barra lateral. Preservamos as integrações de protocolo, sistema de arquivos e relógio. A autenticação real, as permissões de uma instalação Windows e o provedor remoto estão fora do alcance desta rodada.

## Falhas observadas e decisões

* **Alta**. Os dois commits via serviço dependiam da identidade Git pessoal. Sem ela, o teste negativo falhava antes do hook e o positivo não criava o commit. A fixture fornece uma configuração isolada aos subprocessos e restaura o ambiente ao sair.
* **Alta**. A revisão de rascunho podia ser ignorada sem falha da suíte. O novo teste envia duas escritas concorrentes, exige o erro específico, repete a operação vencedora com a mesma chave e confere o SQLite reaberto e o arquivo original.
* **Média**. A espera de 100 ms não distinguia um observador ainda vivo de uma notificação atrasada. O teste de expiração compara gerações. Os demais acompanham o cursor e a pasta modificada com diagnóstico ao exceder o prazo.
* **Média**. Um atalho parcial podia expor uma ação enquanto indicava que aguardava a próxima tecla. VSC-06 AC-05 agora exige os dois sinais corretos.
* **Média**. A leitura externa do ensaio autenticado podia passar com uma resposta memorizada. Agora o conteúdo muda fora da conversa e o histórico precisa confirmar a leitura no mesmo turno. Validamos o bundle e a recusa de uso sem argumentos. Não usamos contas ou credenciais.
* **Diagnóstico**. ACPX-06 aguarda duas respostas finais da conversa antes de comparar os textos. Uma configuração incorreta produz a diferença de valores em lugar de apenas expirar.

## Experimentos de efetividade

Cada alteração artificial foi aplicada a uma cópia separada do bundle de testes no clone descartável. A coluna do editor informa quantas inscrições falharam na suíte completa de 64 ou 65 casos. Para atividade foi selecionado o caso indicado. Oito defeitos dirigidos foram detectados, cinco deles já cobertos na base. Esse resultado não mede cobertura global.

| Alteração artificial | Base | Após |
| --- | --- | --- |
| Ignorar revisão divergente em draft.put | 0 | 1 |
| Descartar a proteção contra repetição de operação em draft.put | 0 | 1 |
| Retornar texto de disco apesar de rascunho | 5 | 6 |
| Trocar texto enviado a files.replace | 2 | 2 |
| Expor a regra durante o prefixo de teclado | 0 | 1 |
| Inverter a posição na leitura da fila de mensagens | SESS-04 falha | teste mantido |
| Criar outra chave para a mesma mensagem após reconexão | PACK-015 falha | teste mantido |
| Persistir o modelo padrão no lugar da escolha | ACPX-06 expira em 17,88 s | falha com model-a high em vez de model-b high em 3,94 s |

Os dois últimos casos de fila e repetição são de mensagens entre sessões. Não medem a ordem de entrada de PTY. Nenhum defeito artificial foi mantido no produto e nenhuma regressão do produto foi comprovada neste recorte.
