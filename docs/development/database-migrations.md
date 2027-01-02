# Migrações do banco de dados

O Mirai atualiza o SQLite do perfil na abertura do serviço. A versão persistida
fica em `PRAGMA user_version`. Vários releases podem usar o mesmo esquema e
compartilhar a mesma migração.

## Caminhos de atualização

| Release de origem | Esquema | Na primeira abertura com o esquema 5 |
| --- | --- | --- |
| v0.3.0, v0.3.1 e v0.4.0 | `1` | Faz backup e migra em sequência de `1` para `2`, `3` e `5`. |
| Instalação limpa | Banco vazio | Inicializa o banco no esquema `5`. |
| v0.5.1, v0.6.0, v0.7.0 | `2` | Faz backup e migra de `2` para `3` e `5`. |
| v0.8.0, v0.9.0, v0.10.0 | `3` | Faz backup e migra para `5`. |
| v0.11.0, v0.11.1, v0.12.0, v0.13.0 ou perfil já migrado | `5` | Abre o banco existente sem migração ou novo backup. |

### Perfil de desenvolvimento anterior à v0.6.0

Uma compilação intermediária gravou a versão `4` antes da consolidação da
v0.6.0 no esquema `2`. A abertura verifica a assinatura das definições SQL
desse perfil e o ambiente, cria `mirai.sqlite.schema-4-<uuid>.bak` e executa
a transformação de títulos e a remoção da tabela `navigation` em transação. Os eventos são preservados.
Outras estruturas com versão `4` continuam bloqueadas. Não altere a versão
manualmente.

Use a **v0.3.0 como piso de atualização direta**. A recomendação é reavaliar
esse piso na v1.0. Se o piso mudar, registre nas notas da versão a origem
mais antiga suportada e a versão intermediária necessária para perfis mais
antigos, depois de testar esse caminho.

## Arquivos relacionados

| Arquivo | Onde mexer |
| --- | --- |
| [`database.ts`](../../apps/service/src/storage/database.ts) | `Store` lê `user_version`, valida o ambiente, inicia a transação e grava a versão do esquema. |
| [`migrateProfile.ts`](../../apps/service/src/storage/migrateProfile.ts) | Cria o backup e executa as transformações de tabelas e dados nas etapas `1 → 2`, `2 → 3` e `3 → 5`. |
| [`server.ts`](../../apps/service/src/server.ts) e [`environments.ts`](../../apps/desktop/src/environments.ts) | O desktop escolhe a pasta do serviço e solicita o reinício de um serviço antigo quando necessário. O serviço abre o banco antes de publicar a conexão. |
| [`chats.ts`](../../apps/service/src/sessions/chats.ts), [`restore.ts`](../../apps/service/src/sessions/restore.ts) e [`tabs.ts`](../../apps/service/src/workspaces/tabs.ts) | Inicializam tabelas e colunas conforme cada área é carregada. Confira esses pontos ao alterar sessões, histórico ou abas. |
| [`defaults.ts`](../../apps/ui/src/sessions/defaults.ts) | Traduz os valores antigos da preferência de acesso guardada no `localStorage` do desktop. |
| [`profile-upgrade.ts`](../../apps/service/test/profile-upgrade.ts) | Exercita a migração, a abertura seguinte, o conteúdo do backup e a reversão da transação quando há falha. A suíte [`activity-sessions.ts`](../../apps/service/test/activity-sessions.ts) executa esse teste. |

A migração `1 → 2` mantém as conversas de sessões delegadas em sessões comuns.
Os modos restritos antigos e as permissões que dependiam do escopo de uma
delegação passam para **Pedir aprovação**. O script também ajusta as referências
das abas, os eventos do histórico e os registros de operações já executadas.
Confira esses três lugares sempre que mudar a forma de identificar uma sessão.

A migração `2 → 3` registra a origem dos títulos de sessão e encerra a
sugestão automática para nomes explícitos ou decisões de nome já registradas.
Sessões com título padrão e sem decisão ficam elegíveis para novas sugestões
do agente. Eventos históricos são preservados e os de abertura recebem os
metadados de origem do título.

A migração `3 → 5` remove a tabela `navigation`. O Mirai restaura a atividade
pelos eventos `navigation.selected`. A versão `4` é reservada ao perfil de
desenvolvimento descrito acima.

Na atualização para o esquema `5`, o serviço também completa colunas
ausentes em perfis antigos, atribui identificadores aos arquivamentos que
ainda não os têm e recupera dos registros de operações os comandos de
reinício de sessão que faltam nos eventos `session.reset`.

Na mesma transação, se `chat_outputs` usa apenas `item_id` como chave,
o Mirai copia as saídas para a chave composta por sessão e item. Caso haja
colunas adicionais, preserva também os valores originais em
`chat_outputs_legacy`. As novas gravações usam apenas `chat_outputs`.

Ao atualizar, escolha **Reiniciar o serviço** se o Mirai detectar o processo
anterior. O serviço antigo recusa o banco já migrado para o esquema `5`.
Para testar a versão anterior, use uma cópia do backup pré-migração em um
perfil separado. O backup não contém alterações posteriores à migração.

## Backups e diagnóstico

O banco do desktop fica em `service/mirai.sqlite` dentro da pasta de dados do
Mirai. Na instalação padrão do Windows, o caminho é
`%APPDATA%\Mirai\service\mirai.sqlite`. No Windows, `npm start` usa um perfil
separado em `%APPDATA%\Mirai Development`. A opção `--user-data-dir` tem
precedência nos dois casos.

Antes de atualizar um esquema anterior, o serviço cria
`mirai.sqlite.schema-<versão-de-origem>-<id>.bak` na mesma pasta. O SQLite copia o estado
confirmado, incluindo alterações ainda no WAL. O arquivo usa o sufixo
`.pending` até a conclusão da cópia. O backup cobre o SQLite. Anexos e
worktrees vivem em seus próprios diretórios.

Se a transação de migração falhar, o SQLite desfaz as alterações e mantém a
versão anterior. Se o backup já tiver terminado, ele continua disponível.
Uma nova tentativa pode gerar outro `.bak`. Com o esquema já atualizado,
reabrir o Mirai segue direto, sem gerar mais cópias. Guarde o backup até
conferir as atividades e conversas que importam.

Quando aparecer **Serviço desconectado** logo após uma atualização, confira
qual perfil o desktop abriu e leia o esquema e a integridade do banco. No
PowerShell, use o Node do projeto para consultar o banco em modo somente
leitura.

```powershell
$db = Join-Path $env:APPDATA 'Mirai\service\mirai.sqlite'
$inspect = @'
const { DatabaseSync } = require('node:sqlite')
const db = new DatabaseSync(process.argv[1], { readOnly: true })
try {
  console.log(db.prepare('PRAGMA user_version').get())
  console.log(db.prepare('PRAGMA quick_check').get())
} finally {
  db.close()
}
'@
node -e $inspect $db
```

Num banco atualizado, espere `user_version: 5` e `quick_check: 'ok'`. Se o
esquema ainda for `1`, `2` ou `3`, confira qual serviço está rodando e se há espaço para
o backup na pasta do perfil.

Use o mesmo comando com o caminho de um `.bak` para conferir a cópia. Se
precisar testar a recuperação, coloque uma cópia do `.bak` com o nome
`mirai.sqlite` em `service/` dentro de um perfil descartável. Abra esse perfil
com a versão anterior para conferir o banco original, ou com a versão nova
para reproduzir a migração. Preserve o perfil real durante o diagnóstico.
Como o banco guarda caminhos absolutos, use atividades e repositórios
descartáveis quando o teste envolver operações no disco.

## Como adicionar a próxima migração

Compare o esquema final com o da última versão publicada. Se forem iguais,
mantenha o mesmo `user_version`. Inclua apenas as transformações necessárias
para atualizar os perfis publicados.

1. **Identifique os esquemas de origem.** Confira o `user_version` dos
   releases suportados e faça uma cópia de teste criada pela versão antiga.
   Se a próxima versão de esquema for `3`, mantenha `1 → 2` e adicione
   `2 → 3` em uma função identificável. Amplie a abertura do `Store` para
   executar as etapas em ordem, inclusive no salto direto de `1` para `3`.
2. **Liste os dados a preservar.** Confira tabelas, índices, gatilhos e
   chaves estrangeiras. Se mudar o protocolo, revise também os JSON gravados
   em eventos, registros de operações e abas. Preserve os campos de conteúdo
   livre, como texto de mensagens e argumentos de ferramentas.
3. **Prepare o backup e a transação.** Faça o backup antes da primeira
   transformação e identifique o esquema de origem no nome do arquivo.
   Transforme o banco dentro da transação. Valide chaves estrangeiras e
   grave o novo `user_version` na mesma transação após a transformação.
4. **Atualize a inicialização limpa.** Confira que um perfil recém-criado e
   um perfil atualizado chegam a um esquema que funciona com o código novo.
5. **Cubra o salto direto e a reabertura.** Teste o esquema anterior e o mais
   antigo suportado, com sessões ativas e encerradas, conversas, abas e
   referências de agentes. Force uma falha para conferir a reversão. Abra o
   banco novamente e confira que etapas e backups concluídos não se repetem.
6. **Teste a entrada normal do desktop.** Use um perfil descartável com
   dados criados pelo release de origem. Atualize usando a mesma pasta.
   Confira a conexão, abra uma conversa existente, crie uma sessão e retome
   uma encerrada. Se o serviço anterior ainda estiver ativo, confira também
   a troca de serviço.

O comando `npm run test:schema` compara o esquema de um perfil novo com
`apps/service/test/fixtures/schema-vN.sql` e confere se os snapshots
anteriores foram preservados. Se um novo módulo criar tabelas, índices ou
gatilhos, atualize a preparação do perfil e o inventário em
[cenários de schema](../../apps/service/test/schema-scenarios.ts).

Na [distribuição](validation.md#distribuição-pelo-github-actions), o
[seletor de base](../../scripts/schema-base.mjs) usa a revisão anterior
do push quando disponível. Para uma tag nova ou execução manual, procura
a tag de versão mais próxima na linha do primeiro pai a partir de `HEAD^`.
Se não encontrar uma tag, usa `HEAD^`. O build falha se não conseguir
resolver a revisão escolhida.

Localmente, o [teste de schema](../../apps/service/test/schema.ts) usa
`origin/main` por padrão. Defina `MIRAI_SCHEMA_BASE` para comparar com
outra revisão anterior à mudança. Execute o teste antes de enviar a tag,
pois a distribuição é a etapa que aciona o build no GitHub.

Para registrar uma nova versão depois de implementar e testar a migração,
gere o snapshot pelo código de inicialização e confira o diff:

```sh
npm run test:schema
node --import ./apps/service/test/fixtures/no-agent-sdks.mjs dist/schema-tests.mjs --write-snapshot
npm run test:schema
```

O primeiro comando compila o teste e verifica a referência existente. Em uma
nova versão, pode falhar até a referência ser gerada.

Execute a regressão do serviço na raiz do repositório.

```sh
npm run test:activity-sessions
```

Para iniciar uma build local com um perfil descartável no Windows, use o
seguinte comando no PowerShell. Reutilize a mesma pasta entre as duas
versões que está comparando.

```powershell
$profile = Join-Path $env:TEMP 'mirai-teste-migracao'
$env:MIRAI_WORKSPACE_ROOT = Join-Path $profile 'atividades'
npm start -- "--user-data-dir=$profile"
```
