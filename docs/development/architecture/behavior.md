# Comportamento e efeitos

Identifique quem autoriza a operação, qual recurso pode mudar e como observar
o resultado. Confirme o efeito na camada que o executa.

- Vincule respostas e permissões ao recurso, à intenção e à versão de origem.
  Se o alvo mudou, revalide antes de escrever. Uma resposta tardia não pode
  substituir uma edição mais recente.
- Diferencie recusa de resposta perdida. Nunca repita uma escrita só porque
  faltou resposta. Consulte a operação original e confronte o recibo com o
  estado atual. Uma leitura bem-sucedida ou a ausência de recibo pode deixar
  o resultado em aberto.
- Enquanto houver dúvida, preserve o trabalho e ofereça [verificação ou recuperação](../ui/patterns/recovery.md).
  Mantenha conteúdo pessoal fora do diagnóstico.

Ao testar, compare sucesso, cancelamento e falha. Troque de recurso ou edite
durante a espera. Simule perda de resposta e confira quantas vezes o efeito
ocorreu. Para dados persistidos, reabra o perfil de teste.

Veja a proteção contra [sobrescrita de arquivos](../../../apps/service/src/files/drafts.ts)
e a confirmação de [operações do Git](../../../apps/service/src/git/actions.ts).
