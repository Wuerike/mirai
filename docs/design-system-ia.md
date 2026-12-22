# Como definir e evoluir um Design System com IA

Este guia é a fonte de verdade do processo. Use-o para criar uma biblioteca
ou evoluir uma interface existente. Cada produto mantém suas decisões visuais,
APIs e exemplos aprovados junto à implementação. Os exemplos em CSS, React e
TypeScript ilustram o método e podem ser adaptados à tecnologia do projeto.

## 1. Definir a linguagem visual com a equipe

Comece pelas tarefas do usuário. Registre quais fluxos precisam funcionar,
em quais dispositivos, idiomas e temas, e quais restrições devem ser preservadas.
Combine com a equipe quem aprova as escolhas visuais e como a mudança será entregue.

| Etapa | Trabalho do agente | Resultado para a equipe |
|---|---|---|
| Inventário técnico | Localize estilos, componentes, consumidores e testes. Agrupe controles equivalentes pela função. | Lista do que reutilizar, adaptar, substituir ou investigar. |
| Inventário visual | Abra fluxos reais, inclusive com erros, carregamento, conteúdo extremo e pouco espaço. Compare regiões equivalentes. | Evidências das diferenças, com hipóteses sobre quais são intencionais. |
| Referências | Escolha uma referência por problema e explique qual decisão ela ajuda a tomar. | Critérios observáveis para hierarquia, densidade, tipografia, cor e interação. |
| Proposta | Aplique as alternativas em composições reais com necessidades distintas. Apresente as mesmas tarefas e estados para comparar. | Direção aprovada pela equipe, dúvidas pendentes e exemplos de referência. |
| Aplicação | Construa os elementos compartilhados, publique exemplos e integre os fluxos previstos. | Consumidores verificados, exceções justificadas e estilos obsoletos removidos. |

O inventário deve revelar o que preservar, refinar e redesenhar. Mesmo uma
convenção aplicada uniformemente pode prejudicar a leitura ou ocupar espaço
demais. Para cada escolha, registre o efeito desejado e uma tela real que
demonstre o resultado. Use o catálogo para consultar a decisão nas próximas
sessões.

Por exemplo, se uma barra precisa comportar mais ações, compare uma versão
compacta com a atual na menor largura suportada. Confira se os rótulos continuam
legíveis e se o foco permanece visível. Registre em quais regiões a densidade
foi aprovada antes de estendê-la a outros controles.

### Referências conceituais

- **Brad Frost — [Atomic Design](https://atomicdesign.bradfrost.com/)**. Como decompor interfaces em componentes reutilizáveis e organizar o desenvolvimento ao redor deles.
- **Alla Kholmatova — [Design Systems](https://www.smashingmagazine.com/design-systems-book/)**. Como criar e manter uma linguagem visual coerente em um produto.
- **Adam Wathan e Steve Schoger — [Refactoring UI](https://www.refactoringui.com/)**. Hierarquia visual, proporções, espaçamentos e decisões práticas de design para desenvolvedores.
- **Nathan Curtis — [EightShapes](https://eightshapes.com/)**. Arquitetura, documentação e manutenção de Design Systems.

## 2. Arquitetura

| Camada | Responsabilidade |
|---|---|
| Tokens | Definir valores estruturais, papéis semânticos e pontos de personalização. |
| Primitivas de layout | Organizar alinhamento, espaço, fluxo e densidade. |
| Componentes | Encapsular controles, variantes e interações. |
| Padrões de composição | Resolver combinações recorrentes e modelos de tela do produto. |
| Catálogo e instruções | Mostrar exemplos executáveis e orientar a descoberta pelo agente. |
| Revisão contínua | Identificar inconsistências, corrigir a origem e aperfeiçoar os exemplos. |

Mantenha a lógica de negócio na funcionalidade. A biblioteca organiza as
ações de um diálogo e a tela decide o que acontece ao confirmar.

### Tokens de design

Parta das medidas observadas no inventário. Agrupe valores por finalidade
e valide a escala em composições reais antes de publicar os tokens.

#### Propriedades a padronizar

- Tamanhos dos ícones.
- Alturas dos controles.
- Espessuras de bordas.
- Raios de arredondamento.
- Sombras.
- Tipografia.
- Alturas de linha.
- Cores de interação.
- Duração de animações.
- Distância entre menus e seus elementos de origem.
- Margem mínima em relação às bordas da janela.
- Camadas de sobreposição.

#### Independência entre componentes

Botões, menus e barras de ferramentas podem usar inicialmente o mesmo valor
de 8px. Cada finalidade deve poder evoluir de forma independente. O exemplo
amplia o mapa semântico para permitir que a equipe compacte os menus sem
alterar os botões ou as barras.

```css
:root {
  --space-4: 8px;
  --spacing-control-content: var(--space-4);
  --spacing-menu-inset: var(--space-4);
  --spacing-toolbar-items: var(--space-4);

  --button-content-gap: var(--spacing-control-content);
  --menu-padding: var(--spacing-menu-inset);
  --toolbar-gap: var(--spacing-toolbar-items);
}
```

#### Contrato dos tokens

A escala será validada no inventário. Os tokens seguem três níveis e usam nomes
em minúsculas separados por hífen.

| Nível | Exemplo | Quem pode definir e consumir |
|---|---|---|
| Primitivo | `--space-4` | A fundação define a escala. O mapa semântico a consome. |
| Semântico | `--spacing-control-content` | O sistema nomeia a finalidade. Layouts e telas consomem apenas os papéis públicos permitidos no contexto. |
| Componente | `--button-content-gap` | O próprio botão controla o espaço interno. A tela escolhe a variante. |

Aplicar a mesma separação às cores, por exemplo, de uma cor da paleta para a
ação primária e daí para o fundo do botão. Temas alteram o mapa semântico no
ponto de entrada autorizado. Não redefinir variáveis internas em seletores de
uma tela. Criar um token só quando faltar uma finalidade distinta, registrando
usos, valor por tema e responsável pela definição. Para descontinuar, indicar
substituto, bloquear novos usos, migrar consumidores e remover após verificar
que nenhum uso permanece.

Na revisão, confira se o papel do token combina com o contexto. Um espaço
de seção dentro de um botão pode ser inadequado mesmo pertencendo à escala.
Separe valores estruturais, papéis alterados pelos temas e personalizações
do perfil. Centralize a aplicação das cores dinâmicas e valide os nomes atuais
antes de criar substitutos.

### Primitivas de layout

O inventário deve localizar regras repetidas de layout, como a combinação abaixo.

```css
display: flex;
align-items: center;
justify-content: center;
gap: 8px;
```

Quando o alinhamento se repetir em várias telas, centralizar a regra na
primitiva correspondente. Investigar a origem de desalinhamentos antes de
aplicar margens negativas ou deslocamentos locais com posicionamento relativo.

As primitivas abaixo são candidatas a centralizar decisões recorrentes de
alinhamento, distribuição e espaçamento.

| Componente | Responsabilidade |
|---|---|
| `Stack` | Distribuição vertical |
| `Inline` | Distribuição horizontal |
| `Center` | Centralização |
| `Box` | Superfície com espaçamento interno |
| `Cluster` | Grupo de elementos com quebra de linha |
| `Divider` | Separação visual |
| `Toolbar` | Distribuição de ferramentas |
| `FormRow` | Alinhamento de campos e rótulos |
| `ScrollArea` | Região de rolagem |

No exemplo proposto, `Toolbar` controla a altura, o alinhamento e a distância entre as ações.

```tsx
<Toolbar>
  <IconButton icon="search" label="Pesquisar" />
  <IconButton icon="filter" label="Filtrar" />
  <IconButton icon="settings" label="Configurações" />
</Toolbar>
```

#### Centralização óptica

Um ícone pode estar matematicamente centralizado e ainda parecer deslocado
devido ao peso visual do desenho.

O sistema compartilhado de ícones deve definir os seguintes elementos.

- Caixa externa do ícone.
- Área ocupada pelo desenho.
- Espessura dos traços.
- Alinhamento com a linha de texto.
- Correções ópticas específicas de determinados ícones, quando necessárias.

### Densidade por região

O contêiner define a densidade herdada pelos controles. A tela escolhe o
padrão de região aprovado. Documente os casos que exigem exceções locais.

## 3. Componentes e composição

<a id="contratos"></a>

### Contratos de uso e encapsulamento

Cada componente público terá um contrato curto junto aos exemplos do catálogo.
Registrar finalidade, alternativas, usos inadequados, combinações permitidas,
propriedades públicas, eventos, estados, teclado, nome acessível, foco, temas,
densidade, textos extremos e comportamento em espaço reduzido. Indique o exemplo
que demonstra a regra e como conferir o resultado.

| Parte do contrato | Exemplo para `IconButton` |
|---|---|
| Finalidade | Ação com ícone reconhecível. Usar `Button` quando o texto for necessário para entender a ação. |
| API pública | Ícone, nome acessível obrigatório, variante, tamanhos permitidos, estado, eventos e atributos de acessibilidade compatíveis |
| Geometria | Caixa quadrada e ícone centralizado nos dois eixos. Correções ópticas documentadas no ícone. |
| Interação | Teclado, foco visível, tooltip quando necessário, nenhuma ativação indevida durante bloqueio ou carregamento |
| Catálogo | Exemplos normal, sob o ponteiro, pressionado, com foco, desabilitado e em carregamento, nas densidades válidas |
| Limites | A barra posiciona o botão. O botão define altura, padding, raio, cor, traço e tamanho do ícone. |

O TypeScript deve expressar combinações válidas e exigir propriedades
essenciais. Evitar repassar indiscriminadamente todas as propriedades recebidas
ao elemento nativo. Restringir `style`, `className`, substituição do elemento
raiz e personalização de partes internas conforme o contrato. Para
posicionamento externo, preferir o contêiner ou opções públicas limitadas.
Preservar eventos, referências e atributos de acessibilidade necessários.

Garanta o nome acessível e confira a interação na composição real.
Diferencie ações comuns, envio de formulário e controles com estado
pressionado. Preserve a ancoragem, os atalhos e o retorno do foco em gatilhos
de menu. Considere um caso de tipo inválido se ele prevenir um erro recorrente.

### Padrões de composição

Dois diálogos podem usar os mesmos botões e ainda divergir na ordem das ações,
nas margens e no alinhamento. Por isso, o sistema também define **como os
componentes trabalham juntos**. Para uma confirmação comum, a tela informa
título, mensagem, ação e consequência. O padrão organiza a interface.

### Semântica de controles sobrepostos

A finalidade do controle determina sua semântica e seu comportamento de teclado.

| Componente | Finalidade |
|---|---|
| `DropdownMenu` | Escolher uma ação |
| `ContextMenu` | Executar ações sobre um objeto |
| `Select` | Selecionar um valor |
| `Combobox` | Pesquisar e selecionar um valor |
| `Popover` | Exibir conteúdo interativo complementar |
| `Tooltip` | Exibir uma explicação curta |
| `CommandPalette` | Pesquisar e executar comandos |

O [W3C](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/) documenta padrões
de interação, foco, teclado e acessibilidade para botões que abrem menus.

## 4. Catálogo executável

Organize exemplos pesquisáveis por finalidade. Mostre as variantes válidas
lado a lado e inclua estados de erro, foco, carregamento e bloqueio quando
aplicáveis. Ligue cada contrato à implementação e a um uso real.

### Revisão de variantes no catálogo

Para reduzir o espaçamento horizontal dos botões pequenos, comparar a variante
antes e depois da alteração no catálogo. Conferir também os consumidores reais
e as demais variantes. O usuário deve poder aprovar a mudança a partir dessas
comparações, sem precisar editar CSS ou React.

### Consulta por agentes

O agente deve conseguir localizar um padrão, consultar as propriedades
públicas, criar exemplos e apresentar as alterações para revisão visual.
Se o catálogo oferecer integração por skills ou MCP, avalie se ela facilita
essas tarefas. Mantenha os exemplos acessíveis diretamente no repositório
ou no catálogo mesmo sem essa integração.

Use os idiomas suportados, textos curtos e longos e as densidades aplicáveis
nos exemplos relevantes. Inclua composições inteiras ao lado de controles
isolados.

<a id="checks"></a>

## 5. Verificações leves e custo de desenvolvimento

A principal proteção vem das APIs compartilhadas. Reserve automação para
falhas objetivas que custam pouco detectar ou que afetam fluxos importantes.
Aplique julgamento visual na revisão dedicada. Uma regra nova precisa trazer
benefício suficiente para justificar seu custo em várias execuções por sessão.

### Quando verificar

| Momento | Trabalho proporcional à alteração |
|---|---|
| Durante a edição | Use os diagnósticos de tipos e lint e exercite o caso afetado. Evite reconstruir o aplicativo a cada ajuste de CSS. |
| Ao concluir uma tarefa de UI | Confira a composição renderizada e os estados afetados. Execute um teste funcional direcionado se a mudança atingir comportamento relevante. |
| Ao alterar a biblioteca | Confira consumidores representativos fora da tela de origem. Escolha exemplos com densidades, temas ou larguras que exponham o risco. |
| Na integração | Preserve a CI existente e avalie apenas regras adicionais rápidas, objetivas e confiáveis. |
| Antes da release | Percorra os fluxos críticos na plataforma de destino, os temas suportados e as áreas do inventário. Distribua cenários adicionais conforme o risco. |

### Custo da automação

Defina um orçamento de tempo adicional por execução. Compare a primeira
execução e as repetições com e sem a regra. Se o custo exceder o orçamento,
simplifique a regra, reduza seu alcance ou execute-a sob demanda.

- Expresse variantes, tamanhos e propriedades obrigatórias pelos tipos.
- Considere regras simples para importação de partes internas ou criação de
  botões nativos onde o componente público atende à necessidade. Confira
  usos válidos, inválidos e controles especializados antes de bloquear.
- Deixe a adequação semântica dos tokens, a composição, a duplicação visual
  e a interação entre seletores para a revisão. Meça geometria sob demanda.
- Adicione um teste específico quando houver uma falha de impacto relevante
  ou recorrência que o contrato do componente não consiga evitar.

Use capturas temporárias quando ajudarem a observar um defeito, discutir uma
alternativa ou comparar regiões equivalentes. Se o ícone parecer deslocado,
inspecione as caixas do botão e do desenho. Se os centros coincidirem, avalie
o peso óptico do símbolo antes de mudar o espaçamento da barra inteira.

## 6. Desenvolvimento com IA e evolução da biblioteca

### O que o agente consulta antes de implementar

Seguir a primeira opção que atenda à necessidade, nesta ordem.

1. Reutilizar um padrão completo, como `SettingsRow`.
2. Reutilizar um componente na configuração padrão.
3. Selecionar uma variante existente.
4. Compor componentes oficiais respeitando os contratos.
5. Propor uma extensão compatível de um componente existente.
6. Criar um componente para uma responsabilidade nova e demonstrada.
7. Registrar uma exceção com motivo, escopo e condição de revisão.

### Instruções permanentes e manutenção dos contratos

Nas instruções gerais do projeto, indique onde encontrar o Design System.
Nas instruções da interface, explique como consultar exemplos, importar a API
pública, preservar interações e escolher o alcance da revisão. Inclua apenas
comandos disponíveis. Mantenha o contrato junto da implementação e do exemplo
executável para evitar versões divergentes da mesma especificação.

Ao acrescentar uma variante, demonstre uma necessidade real, compare com
as alternativas e identifique outros consumidores afetados. Atualize o
exemplo e confira esses consumidores. Para retirar uma API, indique o
substituto, atualize os usos e remova os estilos e exemplos obsoletos.

Quando um desvio reaparecer, procure primeiro a causa compartilhada. Um
botão desalinhado em várias barras pode indicar uma falha da primitiva de
layout. Um agente que recria a mesma composição pode precisar de um exemplo
mais fácil de encontrar. Reserve novas regras de lint para padrões objetivos
que continuem causando problemas após esses ajustes.

<a id="review"></a>

## 7. Revisão contínua com a skill `ui-review`

A skill proposta faz uma segunda leitura da UI após a implementação.
Reconstrua a intenção a partir do pedido funcional, do catálogo e de telas
equivalentes. Quando possível, use uma sessão com contexto limpo. Uma revisão
pode deixar passar problemas. Revisões posteriores podem retomar áreas antigas
mesmo que elas estejam fora das últimas alterações.

### Escolha do alcance

Os nomes abaixo descrevem modalidades propostas para a skill. A rotina de
uma alteração pequena usa uma passagem curta. Reserve a revisão ampla para
a modernização, uma release ou uma auditoria solicitada.

| Modo | Pergunta que orienta a revisão |
|---|---|
| `quick` | A alteração recente se integra à região e preserva as interações afetadas? |
| `feature` | O fluxo completo funciona desde a entrada até a conclusão, incluindo erros? |
| `screen` | A tela inteira mantém hierarquia, densidade e legibilidade em diferentes larguras? |
| `component` | A alteração compartilhada funciona nos demais consumidores? |
| `category` | Controles equivalentes, inclusive implementações locais, seguem o mesmo padrão pelo produto? |
| `theme` | O tema preserva os papéis de cor em todas as superfícies? |
| `full` | Quais inconsistências atravessam áreas e quais fluxos ainda precisam de revisão? |

### Roteiro de uma execução

1. Delimite telas e estados. Consulte o pedido, as mudanças relevantes, os
   exemplos e os achados pendentes. Para uma auditoria, use o inventário
   completo da categoria ou área escolhida.
2. Abra a interface renderizada. Compare uma região com outra equivalente
   e com o catálogo. Use o ambiente real para testar integrações
   da plataforma. Se só for possível ler código, registre a revisão visual pendente.
3. Exercite as interações afetadas. Investigue no DOM dimensões, foco ou
   regras herdadas quando houver dúvida. Use uma captura se ela ajudar a
   explicar o achado.
4. Separe quebra objetiva de contrato, decisão visual em aberto e sugestão
   opcional. Indique local, estado, resultado observado, referência esperada
   e como reproduzir. Registre também o que não foi possível verificar.
5. Em uma tarefa de implementação, corrija problemas claros dentro do escopo
   e reveja os cenários afetados. Em uma avaliação sem autorização para
   editar, relate os achados. Leve escolhas de identidade visual ao usuário.

**Limite sugerido** — Para uma alteração cotidiana, faça uma passagem e uma
rechecagem das correções. Em auditorias amplas, delimite os focos antes de
começar e encerre a rodada quando os tiver percorrido. Registre o que sobrou
para outra sessão. Se duas avaliações discordarem por preferência estética,
consulte a decisão aprovada antes de alternar entre soluções.

### Passagens de uma auditoria ampla

| Foco | O que observar |
|---|---|
| 1. Reutilização | Padrões ignorados, variantes duplicadas, estilos locais e inconsistências entre consumidores. |
| 2. Geometria e densidade | Alturas, alinhamento óptico, espaçamento entre grupos, colunas de atalhos, menus nas bordas e colisões. |
| 3. Hierarquia e idioma | Tipografia, prioridade das ações, truncamento, mensagens e quebra de linha nos idiomas suportados. |
| 4. Interação por plataforma | Toque, mouse, teclado, foco, atalhos, seleção, arraste, estados de janela e redimensionamento. |
| 5. Temas e acessibilidade | Cores semânticas, contraste, nomes acessíveis, ordem de leitura, movimento e legibilidade. |
| 6. Coerência entre áreas | Ações equivalentes em fluxos distintos. Diferenças intencionais devem ter uma razão clara. |

Por exemplo, em uma revisão de botões de ícone, localize tanto os usos de
`IconButton` quanto ações independentes que ainda desenham ícones. Compare
o fechamento de abas, painéis e buscas. Confira nome, atalho, foco e tamanho
do alvo antes de decidir se duas medidas distintas são um defeito.

### Cenários para selecionar conforme o risco

- **Desktop** — Teste clique direito e central, arraste de abas e arquivos,
  regiões arrastáveis da janela, ações reveladas pelo ponteiro, janela ativa
  ou inativa e retorno do foco entre as regiões da interface.
- **Espaço** — Reduza painéis, maximize a janela e experimente textos longos.
  Diferencie zoom do aplicativo de escala do sistema. Escolha entre 100%,
  125%, 150% e 200% conforme o problema investigado.
- **Acessibilidade** — Use WCAG 2.2 AA como referência. Observe contraste,
  informação além da cor, áreas de interação, navegação por teclado, foco,
  nomes, leitura por tecnologia assistiva e redução de movimento. Informe os
  aspectos que ficaram sem avaliação.
- **Desempenho** — Observe abertura de árvores e listas extensas, digitação,
  troca de tema e redimensionamento de painéis. Se houver lentidão ou uma
  mudança estrutural relevante, investigue renderizações, quantidade de nós
  no DOM e impacto no tamanho do pacote.

### Aprendizado entre sessões

Ao concluir uma rodada, deixe um resumo curto dos achados importantes,
correções e limitações. Registre decisões duráveis no contrato correspondente.
Se uma falha recorrente depende de julgamento, refine o exemplo ou o roteiro
da skill. Observe, em revisões periódicas, quais pedidos ainda exigem direção
visual extra, onde surgem variantes desnecessárias e quais correções voltam
a ser pedidas. Use esses sinais para orientar a próxima revisão, sem criar
uma pontuação obrigatória de autonomia por agente.
