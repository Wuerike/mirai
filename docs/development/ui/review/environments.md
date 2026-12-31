# Ambientes de revisão

Abra os ambientes pelos
[comandos de validação](../../validation.md#revisão-manual-da-interface).
Escolha o [alcance](../../ui-review.md#escolha-do-alcance) antes de executar os
cenários.

## Storybook e Electron

- No Storybook, compare as histórias afetadas com os contratos em largura
  normal e em 320 px. Use o Electron para janelas, atalhos nativos, arraste,
  persistência e integrações com Git, Monaco e xterm.
  Para inspeção programática, use o [ambiente isolado](../../../../apps/desktop/review/harness.mjs).
- Para telas ou mudanças de texto ou largura, compare português e inglês.
  Para mudanças compartilhadas, varie região
  e densidade e inclua alto contraste. Compare ações equivalentes, como
  fechar no chat, abas, editor, explorador e ajustes. Para escala, escolha
  100%, 125%, 150% ou 200% pelo risco.
- Para temas, percorra chat, área densa, formulário, Git, editor, diff e
  terminal. Em `full`, cubra todas as paletas de [Aparência](../../../../apps/ui/src/settings/appearance.ts).
- No desktop, considere cliques central e direito, IME, arraste, atalhos,
  janela inativa e transições de foco entre editor, terminal e painéis.
  Para desempenho, inclua árvores, editores e conversas longas.

## Cenários de recuperação

No Storybook, abra a história indicada no contrato da área. Os títulos
dos cenários de recuperação seguem o grupo **Composições**, salvo
indicação em contrário.
Confira o aviso e suas ações em PT e EN, em largura normal e a 320 px
com cores forçadas. Aplique as variações adicionais descritas no cenário.
Para uma mudança compartilhada, inclua a [camada de recuperação](scenarios/recovery.md).

Para testes do Electron, compile a alteração e use sessão gráfica isolada,
perfil descartável, dados fictícios e área de transferência de teste.
Execute os comandos na raiz. Os exemplos com chaves usam Bash.
Um comando sob o título identifica o teste automatizado. Leia suas
asserções antes de reproduzir os passos. Refaça manualmente o que a
automação não observa, o que mudou e o que apresentar divergência.
Registre separadamente a execução automatizada e a inspeção visual.
