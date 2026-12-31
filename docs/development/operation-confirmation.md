# Confirmação de operações

Use estes critérios para decidir se uma operação produziu efeito. A [interface de recuperação](ui/patterns/recovery.md) apresenta a decisão. A [revisão de falhas](ui/review/scenarios/recovery.md#recibos-e-operações-inconclusivas) cobre os limites de retenção.

Consulte o mesmo identificador na origem da operação. Uma leitura bem-sucedida
é uma etapa do diagnóstico. Ela só confirma a escrita se trouxer evidência
do efeito esperado. Fechar uma verificação inconclusiva deve ser uma decisão
explícita. Para nova ação, gere outro identificador.

| Domínio | Evidência e duração | Se faltar confirmação |
|---|---|---|
| Sincronização do projeto | `project.details` com `syncOperationId` correspondente ao projeto e ao diretório. O serviço conserva até 128 registros e protege operações em curso. | Confira a referência e as mudanças locais antes de decidir sobre outro pull. |
| Índice, commit e remoto | `git.status` com o identificador, checkout e intenção originais. Até 256 registros por serviço. O índice atual ou o commit precisam coincidir com o recibo. | Releia o índice, o histórico ou o remoto. Uma árvore idêntica por si só não confirma um envio nem prova que um descarte deixou de ocorrer. |
| Terminal | Aceite explícito da entrada na sessão viva. Até 512 entradas e um recibo separado para o comando revisado. | Confira a saída. Se outra janela consumiu a revisão, permita copiar a edição antes de fechar. |
| Atualização | `mirai:updates:status` na mesma janela. Até 128 registros, com os pendentes protegidos. | Confira a versão, o download ou o navegador. Uma oferta igual não comprova abertura de notas. |

Reiniciar o serviço ou destruir a janela pode eliminar a evidência em memória.
Na conversa e na criação de sessão, consulte a operação original e o histórico
do recurso antes de habilitar um novo envio. Nunca inclua o conteúdo original
na cópia de diagnóstico.
