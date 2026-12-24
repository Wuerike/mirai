> Registro histórico da suíte anterior à remoção dos testes de interface. Para a validação atual, consulte a [execução local](execucao-local.md) e a [CI](ci.md).

# Catálogo da interface

O [inventário](ui.json) cruza as 17 histórias do índice gerado pelo Storybook
com dois ambientes. Cada registro descreve o contrato observado, o risco que
resta e a decisão sobre o teste original. As etapas compartilham estado e são
executadas na mesma história. A duração individual vem da segunda execução
paralela local, inclui navegação e axe e exclui criação e fechamento do Chrome.

## Como reproduzir

Na raiz, com Node 24, dependências instaladas e Google Chrome disponível, use
`npm run build:storybook` e `npm run test:ui`. Para investigar menus e abas,
execute `npm run test:ui -- menus trabalho`. A seleção corresponde ao sufixo
do identificador após `--`. Um nome desconhecido falha. Refaça o build quando
mudar uma história ou seu código. O executor valida a presença e unicidade de
cada história interativa mesmo na execução filtrada.

O job `catalog` de [Interface](../../.github/workflows/ui.yml) executa todas.
Cada variante usa um contexto temporário próprio, carrega as histórias em
série e limpa localStorage e sessionStorage antes de iniciar cada uma. Os
contextos executam em paralelo. Uma falha interrompe a variante, preserva a
outra e produz código de saída diferente de zero. Veja o erro e a causa no
terminal. `dist/qa/ui.json` contém os casos iniciados, ambiente, duração e
resultado. Cada invocação substitui o relatório anterior.

## Achados e evidências

- **Alta**. A seta direita inerte em EffortOptions passava porque o teste
  conferia apenas o foco do rádio marcado. Na cópia descartável do bundle
  de ModelCatalogPanel, removemos a alternativa ArrowRight na expressão que
  calcula o passo. O caso original isolado passou nos dois ambientes. O
  executor corrigido falhou em ambos com `medium` em vez de `high`.
  A versão sem mutação também verifica a volta ao início e o caminho inverso.
  Esse ensaio mede um defeito específico. O produto original não apresentou a falha.
- **Média**. Escolhas e Divisores só recebiam axe. Agora teclado, bloqueio,
  retenção dos valores e deslocamento nas duas orientações também são exercitados.
  Variantes exige os oito controles ocupados. Preferências verifica erro e remoção
  da linha filtrada. Conversa confirma limpeza do rascunho e do alerta após sucesso.
  São 16 histórias interativas contra 14 antes. Tokens continua com axe. Nenhuma
  história foi removida ou consolidada.
- **Média**. O catálogo encontrado em dist tinha só 15 histórias e falhou
  ao medir o menu. Não foi possível atribuir a causa com esse artefato antigo.
  ContextMenu reposiciona no evento resize. Agora a medição aguarda as mesmas
  quatro margens de 8 px em 200 × 132, e as fontes são aguardadas antes de axe.
  A correção de 3ed2804 em Trabalho foi mantida porque exige o acionador de
  excesso e a aba ativa maior e integralmente dentro da faixa, após o layout.
  As duas histórias passaram em três repetições filtradas, 12 casos no total.

## Medições e limites

Em Linux, Node 24.21.0 e Chrome 133.0.6943.141, em cópia temporária com
`npm ci --offline --ignore-scripts`, o build do Storybook 10.6.11 passou.
O teste original após reconstrução passou nos 34 casos em 48,38 s.
Uma tentativa com um novo contexto por história levou 60,52 s. A solução
com dois contextos passou nos 34 casos em 25,00 s e 28,05 s. Os tempos
excluem build, têm concorrência variável com outras tarefas locais e não
estimam o tempo do GitHub. Biome no executor não encontrou erros e manteve
dois avisos sobre innerText para rótulos renderizados em Catálogo.

Revisão ui-review no modo category sobre as interações automatizadas, com
Chrome sem janela, escala padrão, 320 × 800 em inglês escuro e 1200 × 800
em português claro. As histórias usam componentes reais com dados e callbacks
locais. Axe cobre regras WCAG 2.0 e 2.1 A e AA no contêiner e em estados
adicionais explícitos. Não houve revisão humana de pixels, tecnologia
assistiva, alto contraste, cruzamento completo de idiomas e larguras ou
validação de IPC nesse executor. Manter testes Electron para persistência,
foco nativo e integração com serviço. Os temporizadores das histórias de
confirmação e envio ainda simulam latência e podem influenciar máquinas
saturadas.
