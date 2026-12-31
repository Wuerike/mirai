# Revisão de configurações

Use os cenários afetados por mudanças em preferências, atalhos, restauração,
importação e exportação. Veja o [contrato da área](../../features/settings.md) e
as [condições de revisão](../environments.md#cenários-de-recuperação).

## Navegação e validação

Em [Preferências](../../../../../apps/ui/src/settings/Settings.stories.tsx),
corrija o tamanho de fonte, filtre e remova o filtro.

Em Configurações, execute `node --test apps/desktop/test/settings.mjs` após o build.
Role Atalhos e busque “editor” na lateral. Troque a consulta por “terminal” e
confira o topo e o foco. Em Editor e terminal, informe zero, saia do campo e
volte ao tamanho de fonte original. Confira se o alerta desaparece e a descrição
continua vinculada. Compare com o prazo de Arquivamento. Em Aparência e idioma,
altere a posição da atividade e confira se Cores permanece no lugar.

## Recuperação dos ajustes

`node --test apps/desktop/test/settings-recovery.mjs`

Compare tamanho de fonte inválido e falha de gravação. Troque de seção e volte ao
campo. Interrompa a confirmação e confira o valor salvo sem repetir a gravação.
Recuse a restauração de um campo e confira os demais valores após recuperar o
padrão. Insira um valor inválido no perfil de teste e confira o diagnóstico antes
de corrigir o arquivo.

## Recuperação da fonte

`node --test apps/desktop/test/preference-fields-recovery.mjs`

Experimente 7, 8, 64 e 65 px. Confira o retorno ao valor anterior pelo botão e por
Escape. Altere o valor no perfil de teste durante a edição e revise o campo.
Recuse a gravação e a restauração do padrão. Confira os valores ao reabrir as
preferências.

## Recuperação dos padrões de sessão

Inclua a história **Recuperação da exibição de ferramentas** para a preferência de chamadas.

`node --test apps/desktop/test/session-defaults-recovery.mjs`

Recuse a detecção e a atualização do catálogo. Retire o modelo salvo e depois o
nível de esforço das opções disponíveis. Confira as demais preferências e atualize
a lista. Recuse a gravação e a restauração. Em 500 × 620 px, interrompa a
confirmação ao ocultar as chamadas de ferramentas. Confira se o nome do campo, o
valor e as duas ações aparecem juntos, sem rolar o aviso. Use **Conferir** e
verifique se o Mirai lê o resultado sem repetir a gravação. Confira o perfil ao
reiniciar.

## Recuperação de atalhos

`node --test apps/desktop/test/shortcut-recovery.mjs`

Limpe a captura, informe uma condição inválida e repita uma atribuição. Compare o
aviso de duplicidade com o conflito entre comandos. Recuse uma gravação e a
restauração. Interrompa a confirmação e confira os arquivos antes e depois de
verificar o resultado. Reinicie e confira a combinação efetiva.

## Recuperação da aparência

`node --test apps/desktop/test/appearance-recovery.mjs`

Recuse as gravações de idioma, tema e cor. Confira o valor efetivo ao cancelar e
ao repetir. Interrompa a confirmação da posição das atividades. Verifique o perfil
sem gravar de novo. Recuse a aplicação de idioma e cores na janela e confira o
resultado após reiniciar. Simule uma falha do canvas e recarregue as prévias.
Informe no perfil um tema indisponível e confira se a confirmação do tema padrão
mantém a cor de destaque personalizada.

## Recuperação do prazo

`node --test apps/desktop/test/archive-days-recovery.mjs`

Informe zero, uma fração e um prazo que ultrapasse a data máxima. Troque de seção
e recupere o valor anterior com Escape. Confira o foco e o prazo gravado. Altere o
perfil durante a digitação e revise a escolha. Simule recusa e perda de
confirmação da gravação. Verifique o valor sem repetir a escrita. Restaure o
padrão, reinicie e confira o prazo. Teste também a correção de um prazo inválido
no perfil.

## Recuperação da configuração avançada

`node --test apps/desktop/test/advanced-recovery.mjs`

Recuse a abertura do arquivo pessoal e da referência padrão. Recupere a leitura e
confira se a referência permanece somente para leitura. Abra JSONC inválido e
corrija a sintaxe. Tente salvar uma preferência e um atalho inválidos. Interrompa
a gravação e depois a confirmação. Confira o texto ao trocar de seção, a consulta
sem nova escrita e o arquivo após reiniciar.

## Recuperação de edições simultâneas

`node --test apps/desktop/test/concurrent-settings-recovery.mjs`

Edite a mesma preferência em duas janelas e outra preferência em apenas uma delas.
Confira as versões apresentadas, a preservação da alteração independente e a
exigência de decidir cada item. Cancele o descarte. Recuse uma gravação e perca
uma confirmação. Verifique o resultado sem repetir a escrita e confira os arquivos
após reiniciar. Repita a revisão em Atalhos, Aparência, Arquivamento e Avançado.

## Recuperação da importação

`node --test apps/desktop/test/import-recovery.mjs`

Interrompa a leitura, depois abra um arquivo com sintaxe inválida. Confira se o
perfil permanece intacto. Compare uma prévia sem itens compatíveis com outra que
contém conflitos. Recuse a gravação e confirme que a seleção permanece. Interrompa
a confirmação de desfazer e verifique o resultado sem nova gravação. Importe
atalhos e confira os arquivos após reiniciar.

## Recuperação da exportação

`node --test apps/desktop/test/export-recovery.mjs`

Confira as omissões nas prévias de preferências e atalhos e tente exportar um
arquivo sem itens compatíveis. Cancele a escolha do destino, depois recuse a
gravação. Simule perda de confirmação e confira o resultado sem repetir a escrita.
Compare os arquivos exportados com a prévia e confirme que o perfil ativo
permaneceu intacto.

## Recuperação da restauração de atalhos

`node --test apps/desktop/test/shortcut-restore-recovery.mjs`

Atribua a outro comando a combinação original do primeiro. Restaure o padrão,
cancele com Escape e confira o foco e os dois comandos. Recuse a gravação após
confirmar. Interrompa a resposta de outra tentativa e verifique o resultado sem
gravar de novo. Reinicie e confira se o segundo comando manteve sua combinação
independente.

## Recuperação da edição de atalhos

`node --test apps/desktop/test/shortcut-pending-recovery.mjs`

Troque de comando durante a edição de uma combinação inválida e de uma ocupada.
Confira a volta ao campo com Escape. Recuse a gravação e confira qual comando
permanece em edição. Perca a resposta de uma gravação. Feche o diálogo, recolha o
grupo e verifique o resultado sem gravar novamente. Confira os atalhos após
reiniciar.
