# Inicialização e serviço

Este contrato cobre primeiro acesso, leitura do perfil e conexão por ambiente.

[Implementação](../../../../apps/ui/src/Home.tsx) · [Histórias](../../../../apps/ui/src/ui/Window.stories.tsx) · [Revisão](../review/scenarios/startup.md) · [Padrão de recuperação](../patterns/recovery.md)

## Recuperação do início

[Composições → Recuperação do início](../../../../apps/ui/src/ui/Window.stories.tsx) · [Como verificar](../review/scenarios/startup.md#recuperação-do-início)

Diferencie a primeira consulta em andamento da indisponibilidade do ambiente.
Quando ela falhar, ofereça **Tentar de novo** e **Ver detalhes** no centro da
página inicial. Se o guia estiver aberto, deixe essas ações dentro dele e
mantenha a opção de pular. Ao reconectar, retire o aviso e retome a tela de
origem.

Use o indicador da janela se o Mirai não conseguir ler o perfil, consultar o
estado de primeiro uso ou gerar os arquivos de referência. Permita
repetir só a etapa que falhou. Preserve as configurações pessoais e omita
caminhos locais e mensagens técnicas do diagnóstico copiável.

## Recuperação do serviço

[Composições → Recuperação do serviço](../../../../apps/ui/src/ui/Window.stories.tsx) · [Como verificar](../review/scenarios/startup.md#recuperação-do-serviço)

Quando o ambiente da atividade aberta desconectar, use a mesma tela de
recuperação na conversa e no gerenciamento. **Reconectar ambiente** retoma
a leitura dos eventos e verifica a pasta antes de liberar a atividade.
Para outros ambientes, mantenha um aviso por ambiente na camada da janela. Preserve a altura do
rodapé e as atividades conectadas. No início sem atividade, apresente a
recuperação no centro da página.

**Verificar conexão** retoma a leitura dos eventos do ambiente afetado.
Continue do último ponto confirmado, valide cada página antes de avançar
e preserve os dados dos demais ambientes. A verificação não deve reenviar
mensagens nem repetir comandos. Remova o aviso desse ambiente quando a
conexão voltar.
