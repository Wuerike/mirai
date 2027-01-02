# Ambientes de revisão

Use os [comandos de validação](../validation.md#revisão-manual-da-interface)
conforme o risco.

- **Storybook** — Compare a história em largura normal e a 320 px. Varie também o contêiner. Para texto e layout, confira português e inglês. Para controles compartilhados, inclua densidades distintas, zoom e cores forçadas.
- **Electron** — Use [sessão isolada](../../../apps/desktop/review/harness.mjs), perfil descartável, dados fictícios e área de transferência de teste. Exercite janelas, atalhos, composição de texto, arraste, persistência e integrações com Git, Monaco e xterm quando afetados.
- **Temas** — Inclua superfícies densas, formulários, conversa, Git, editor, diff e terminal. Em revisão completa da UI, percorra todas as [paletas oficiais](../../../apps/ui/src/settings/appearance.ts).

Diferencie o que a automação verificou do que foi observado visualmente.
Se só houve inspeção de código, registre a revisão visual como pendente.
