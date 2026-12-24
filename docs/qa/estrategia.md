> Registro histórico da suíte anterior à remoção dos testes de interface. Para a validação atual, consulte a [execução local](execucao-local.md) e a [CI](ci.md).

# Estratégia de regressão

| Risco | Primeira camada | Prova adicional |
| --- | --- | --- |
| Comandos, revisão, sessão, prefixos e caminhos | Serviço com SQLite, arquivos e Git temporários | Reabrir o aplicativo, conferir seleção e conteúdo |
| Contrato visual, foco e acessibilidade | História com interação, geometria e axe | Atalho nativo, lateral flutuante, idioma e tema no Electron |
| Queda do transporte e desligamento | Socket local e processo de serviço | Reinício com terminais ativos e dados persistidos |
| Agentes e modelos | Protocolos locais com SDKs bloqueados | Seleção no compositor e, fora do CI, ensaio autorizado com provedor |
| Atualização | Controlador, cache, agenda, erros e manifesto de ensaio | Transições instaladas e matriz de evidências |
| Latência | Pintura de glifos e eco real do PTY | Três lotes de 30, controles negativos e referência SQL |

Manter as regras de negócio puras no serviço ou nos contratos. Os exemplos de identidade de operação e conflito de edição não precisam de outra inicialização do Electron. A integração da seleção com o editor real, o PTY e a restauração de foco precisam dela. Não se eliminaram jornadas com base em semelhança de nome ou custo.

A entrada experience importa os módulos na ordem registrada. Um teste novo deve ter nome exclusivo, indicar o requisito quando existir e funcionar isoladamente. Aguardar o estado relevante, por exemplo a seleção confirmada no serviço, em vez da mera presença da aba. Para um erro assíncrono, validar a classe ou o código e verificar também o estado final. Um teste de ação concorrente precisa observar o número de efeitos. Para revisar redundância, comparar os efeitos detectados por cada caminho.

O inventário de atualizações distingue a instalação manual no Mac e a transição automática alternativa. pack-native exige pacotes e evidência autenticada dos clientes. test:installed e test:pack-agents são programas de prova, sem inscrições node:test próprias. A fixture usage-codex simula o transporte. Os ensaios de provedores reais não pertencem ao fluxo padrão.

## Próximas verificações

1. Comparar ao menos três rodadas Windows equivalentes, registrando p95 por grupo, fila, preparação, minutos cobrados e causa de cada falha. Recalibrar os pesos sem somar filhos aos pais.
2. Acrescentar um perfil de DPI fracionário, alto contraste do sistema e uma jornada de leitor de tela. A escala fixa e o axe não cobrem esses ambientes.
3. Explorar queda durante escrita em arquivo grande, desconexão e retomada com pedidos de agentes pendentes e interrupção real de instalação em VM descartável. Evitar chaves ou perfis reais.
4. Separar mais helpers do módulo compartilhado quando houver consumidores claros. Rever seletores internos do Monaco e árvore de acessibilidade a cada troca de versão.
