---
name: ui-review
description: Revisar a interface do Mirai no Storybook e no Electron, por alteração, fluxo, tela, componente, categoria, tema ou release.
---

# Revisão de UI do Mirai

Consulte [instruções da UI](../../../apps/ui/AGENTS.md), [contratos](../../../apps/ui/src/ui/README.md)
e [método](../../../docs/design-system-ia.md#review). Leia o pedido e o diff.
Informe o modo e os estados escolhidos antes da inspeção.

| Modo | Alcance |
|---|---|
| quick | Mudança recente e interação vizinha. Uma passagem e uma rechecagem. |
| feature | Fluxo da entrada à conclusão, cancelamento, vazio e erro. |
| screen | Tela completa com janela e painéis estreitos e largos, PT e EN. |
| component | História e consumidores em pelo menos duas regiões. |
| category | Todas as implementações equivalentes, inclusive controles locais. |
| theme | Superfícies, foco, estados, Git, editor, diff e terminal na paleta escolhida. |
| full | Inventário completo, nove temas e os seis focos do método. Registre o que faltar. |

1. Localize o padrão por finalidade e compare com uma tela equivalente.
   Procure também elementos nativos. Confira tipos, tokens e seletores.
2. Rode o catálogo e abra o exemplo. Use o harness de apps/desktop/test
   com perfil temporário para janela, atalhos, arraste, menus e persistência.
   Leitura de código sozinha deixa a revisão visual pendente.
3. Confira hierarquia, geometria, cortes, legibilidade, movimento reduzido,
   nomes acessíveis, Tab, setas e Escape. Compare fechamento no chat, abas,
   editor, explorador e ajustes. Teste retorno entre terminal, editor e painéis.
   Em tela estreita, repita com texto longo. Meça caixas e estilos se necessário.
4. Em full, percorra reutilização, geometria, idioma, interação desktop,
   acessibilidade e coerência. Selecione zoom e idiomas conforme o risco.
   Teste os nove temas de appearance.ts no aplicativo. Compare o mesmo estado
   antes e depois das correções. Não versione capturas temporárias.
5. Registre tela, estado, passos, resultado, contrato e lacunas. Separe
   defeito reproduzível, identidade em aberto e sugestão opcional. Em uma
   implementação corrija a causa compartilhada, reveja e atualize o exemplo.
   Em auditoria somente de leitura relate. Registre decisões duráveis nos
   contratos e pendências no plano da sessão.
