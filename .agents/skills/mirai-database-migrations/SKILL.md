---
name: mirai-database-migrations
description: Use ao alterar ou revisar o esquema SQLite do perfil do Mirai, o PRAGMA user_version ou a conversão de dados persistidos entre versões. Use também para diagnosticar falhas de migração. Não se aplica a leituras e gravações comuns que preservam o formato existente.
---

Consulte o [guia de migrações](../../../docs/development/database-migrations.md)
para identificar os esquemas de origem, os caminhos de atualização e os dados
que precisam ser preservados. Use perfis descartáveis ou cópias de teste.

Para implementar uma migração, siga o [procedimento do guia](../../../docs/development/database-migrations.md#como-adicionar-a-próxima-migração).
Preserve os snapshots publicados. Execute os [testes aplicáveis](../../../docs/development/validation.md#na-máquina-de-desenvolvimento)
e confira os cenários de atualização do guia, incluindo falha e reabertura.

Em revisões ou diagnósticos, verifique as garantias de backup, transação e
preservação de dados sem modificar o perfil original. Informe as versões
avaliadas, os resultados e os cenários pendentes.
