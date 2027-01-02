# Revisão visual

Compare uma história e um uso real nos [ambientes adequados](environments.md).
Ao auditar uma família, siga a [API pública](../../../apps/ui/src/ui/index.ts),
aliases e wrappers. Cruze a busca com rótulos, ícones, papéis acessíveis e
controles nativos para encontrar alternativas locais.

## Seis focos conforme o risco

1. **Reutilização** — Procure [atalhos por CSS](../ui/architecture/components.md#contratos-visuais). Confira o estilo computado antes e depois da interação.
2. **Geometria** — Compare alvo, desenho, alinhamento e densidade. Abra menus nas bordas e redimensione o contêiner.
3. **Hierarquia** — Varie idioma e comprimento do texto. Verifique cortes e [redundâncias](../ui/patterns/anti-patterns.md).
4. **Interação** — Teste [teclado e ponteiro](interaction.md), espera, bloqueio e retorno de foco.
5. **Temas e acessibilidade** — Compare [contraste e sinais além da cor](accessibility.md). Mantenha foco e seleção em itens distintos.
6. **Coerência** — Compare ações equivalentes entre áreas, inclusive consumidores indiretos. Identifique a razão de cada diferença.

## Marca e integração com o sistema

Compare a [marca interna](../ui/foundations/icons-and-brand.md) com o ícone
da janela ou do Dock. Varie tema e destaque e reabra o app. Só a marca interna
deve acompanhar o destaque. No Windows, após o build, execute
`node --test apps/desktop/test/window-icon.mjs`. Confira também atalhos
fixados e personalizados, perfis separados e a reabertura após atualização.
