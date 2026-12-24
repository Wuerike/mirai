// Commands and focus contexts from the Mirai keyboard inventory, independent of the settings catalog.
export const appCommands = [
  ['wrap.toggle','Alternar quebra visual','Editor de texto e diffs','Alt+Z'],
  ['app.resetLayout','Restaurar layout','Janela da atividade','Mod+Alt+0'],
  ['app.toggleNavigation','Alternar barra lateral esquerda','Janela da atividade','Mod+B'],
  ['app.toggleExplorer','Alternar barra lateral direita','Janela da atividade','Mod+Alt+B'],
  ['item.rename','Renomear item em foco','Atividade, sessão ou terminal','F2'],
  ['activity.menu','Abrir menu contextual','Atividade','Shift+F10'],
  ['activity.menu.2','Abrir menu contextual','Atividade','ContextMenu'],
  ['app.newSession','Nova sessão','Janela da atividade','Mod+N 1'],
  ['app.newTerminal','Novo terminal','Janela da atividade','Mod+N 2'],
  ['app.newFile','Novo arquivo','Janela da atividade','Mod+N 3'],
  ['app.close','Fechar aba','Janela da atividade','Mod+W'],
  ['app.reopen','Reabrir aba fechada','Janela da atividade','Mod+Shift+T'],
  ['app.tabNext','Próxima aba','Janela da atividade','Ctrl+Tab'],
  ['app.tabPrevious','Aba anterior','Janela da atividade','Ctrl+Shift+Tab'],
  ['app.tabNextNeighbor','Próxima aba','Janela da atividade',process.platform==='darwin'?'Cmd+Alt+Right':'Ctrl+PageDown'],
  ['app.tabPreviousNeighbor','Aba anterior','Janela da atividade',process.platform==='darwin'?'Cmd+Alt+Left':'Ctrl+PageUp'],
  ...Array.from({length:8},(_,index)=>[`app.tabPosition.${index+1}`,`Selecionar aba ${index+1}`,'Janela da atividade',`Mod+${index+1}`]),
  ['app.tabLast','Última aba','Janela da atividade','Mod+9'],
  ['tabs.prev','Aba anterior','Abas da atividade','Left'],
  ['tabs.next','Próxima aba','Abas da atividade','Right'],
  ['tabs.first','Primeira aba','Abas da atividade','Home'],
  ['tabs.last','Última aba','Abas da atividade','End'],
  ['tabs.remove','Fechar esta aba','Abas da atividade','Delete'],
  ['file.save','Salvar arquivo','Visualização de arquivo','Mod+S'],
  ['file.sendSelection','Enviar seleção para sessão','Visualização de arquivo','Mod+Shift+J'],
  ['file.mode','Alternar modo de exibição','Visualização de arquivo','Mod+Shift+V'],
  ['sql.submit','Executar consulta','Consulta SQL','Mod+Enter'],
  ['panel.find','Buscar arquivos','Painel de arquivos','Mod+F'],
  ['search.close','Fechar busca','Busca de arquivos','Escape'],
  ['panelTabs.prev','Guia anterior','Guias do explorador','Left'],
  ['panelTabs.next','Próxima guia','Guias do explorador','Right'],
  ['root.up','Anterior','Raiz de arquivos','Up'],
  ['root.down','Próximo','Raiz de arquivos','Down'],
  ['root.left','Recolher ou subir','Raiz de arquivos','Left'],
  ['root.right','Expandir ou entrar','Raiz de arquivos','Right'],
  ['root.menu','Abrir menu contextual','Raiz de arquivos','Shift+F10'],
  ['root.menu.2','Abrir menu contextual','Raiz de arquivos','ContextMenu'],
  ['tree.up','Anterior','Árvore de arquivos','Up'],
  ['tree.down','Próximo','Árvore de arquivos','Down'],
  ['tree.left','Recolher ou subir','Árvore de arquivos','Left'],
  ['tree.right','Expandir ou entrar','Árvore de arquivos','Right'],
  ['tree.menu','Abrir menu contextual','Árvore de arquivos','Shift+F10'],
  ['tree.menu.2','Abrir menu contextual','Árvore de arquivos','ContextMenu'],
  ['tree.undo','Desfazer operação','Árvore de arquivos','Mod+Z'],
  ['tree.redo','Refazer operação','Árvore de arquivos','Mod+Shift+Z'],
  ['tree.redo.2','Refazer operação','Árvore de arquivos','Mod+Y'],
  ['tree.copy','Copiar','Árvore de arquivos','Mod+C'],
  ['tree.cut','Recortar','Árvore de arquivos','Mod+X'],
  ['tree.paste','Colar','Árvore de arquivos','Mod+V'],
  ['tree.all','Selecionar tudo','Árvore de arquivos','Mod+A'],
  ['tree.rename','Renomear entrada','Árvore de arquivos','F2'],
  ['tree.delete','Excluir seleção','Árvore de arquivos','Delete'],
  ['tree.cancel','Cancelar recorte','Árvore de arquivos','Escape'],
  ['tree.first','Primeira entrada','Árvore de arquivos','Home'],
  ['tree.last','Última entrada','Árvore de arquivos','End'],
  ['tree.open','Abrir entrada','Árvore de arquivos','Enter'],
  ['name.save','Confirmar nome','Nome da entrada','Enter'],
  ['name.cancel','Cancelar edição','Nome da entrada','Escape'],
  ['commit.submit','Criar commit','Mensagem do commit','Mod+Enter'],
  ['composer.send','Enviar mensagem','Mensagem do chat','Enter'],
  ['composer.newline','Quebra de linha','Mensagem do chat','Shift+Enter'],
  ['suggest.up','Opção anterior','Sugestões do chat','Up'],
  ['suggest.down','Próxima opção','Sugestões do chat','Down'],
  ['suggest.choose','Escolher opção','Sugestões do chat','Enter'],
  ['suggest.choose.2','Escolher opção','Sugestões do chat','Tab'],
  ['suggest.close','Fechar sugestões','Sugestões do chat','Escape'],
  ['queue.save','Salvar mensagem','Mensagem na fila','Enter'],
  ['queue.newline','Quebra de linha','Mensagem na fila','Shift+Enter'],
  ['queue.cancel','Cancelar edição','Mensagem na fila','Escape'],
  ['question.1','Escolher opção 1','Pergunta pendente','1'],
  ['question.2','Escolher opção 2','Pergunta pendente','2'],
  ['question.3','Escolher opção 3','Pergunta pendente','3'],
  ['question.4','Escolher opção 4','Pergunta pendente','4'],
  ['question.5','Escolher opção 5','Pergunta pendente','5'],
  ['question.6','Escolher opção 6','Pergunta pendente','6'],
  ['question.7','Escolher opção 7','Pergunta pendente','7'],
  ['question.8','Escolher opção 8','Pergunta pendente','8'],
  ['question.9','Escolher opção 9','Pergunta pendente','9'],
  ['review.submit','Executar comando revisado','Revisão do terminal','Enter'],
  ['review.newline','Quebra de linha','Revisão do terminal','Shift+Enter'],
  ['rename.confirm','Confirmar nome','Nome de sessão ou terminal','Enter'],
  ['rename.cancel','Cancelar edição','Nome de sessão ou terminal','Escape'],
  ['catalog.choose','Adicionar primeiro projeto','Busca de projeto','Enter'],
  ['branch.choose','Confirmar branch','Escolha de branch','Enter'],
  ['branch.close','Fechar sugestões','Escolha de branch','Escape'],
  ['menu.up','Opção anterior','Menu aberto','Up'],
  ['menu.down','Próxima opção','Menu aberto','Down'],
  ['menu.first','Primeira opção','Menu aberto','Home'],
  ['menu.last','Última opção','Menu aberto','End'],
  ['menu.close','Fechar menu','Menu aberto','Escape'],
  ['menu.choose','Acionar opção','Menu aberto','Enter'],
  ['menu.choose.2','Acionar opção','Menu aberto','Space'],
  ['resize.left','Mover separador à esquerda','Separador lateral','Left'],
  ['resize.right','Mover separador à direita','Separador lateral','Right'],
  ['resize.first','Limite esquerdo','Separador lateral','Home'],
  ['resize.last','Limite direito','Separador lateral','End'],
  ['dialog.close','Fechar diálogo','Diálogo','Escape'],
  ['drawer.close','Fechar gaveta','Gaveta lateral','Escape'],
  ['slash.up','Opção anterior','Menu de blocos Markdown','Up'],
  ['slash.down','Próxima opção','Menu de blocos Markdown','Down'],
  ['slash.choose','Escolher opção','Menu de blocos Markdown','Enter'],
  ['slash.choose.2','Escolher opção','Menu de blocos Markdown','Tab'],
  ['slash.close','Fechar sugestões','Menu de blocos Markdown','Escape'],
  ['terminal.input','Entrada do shell','Terminal interativo','—','Entrada de texto e comandos do shell'],
]

// The editors are mounted from the production file view. Neither probe reads the settings catalog.
export function monacoCommands(){
  const editor=window.monaco.editor.getEditors()[0]
  return editor._standaloneKeybindingService.getKeybindings().flatMap(rule=>{
    const key=rule.resolvedKeybinding?.getUserSettingsLabel()
    if(!rule.isDefault || !key || !rule.command)return []
    const when=rule.when?.serialize() ?? ''
    return [[['monaco',rule.command,key,when].join(':'),editor.getAction(rule.command)?.label??rule.command,'Editor de código',key,when]]
  })
}

export function markdownCommands(){
  const editor=document.querySelector('.md-document').editor
  const keys=[]
  for(const ext of editor.extensionManager.extensions){
    const context={editor,name:ext.name,storage:ext.storage,options:ext.options,type:editor.schema.nodes[ext.name]??editor.schema.marks[ext.name]}
    // Extended nodes inherit rules (notably the configured code block).
    function field(node,name){
      if(!node)return undefined
      const entry=node.config[name],parent=field(node.parent,name)
      if(entry===undefined)return parent
      return typeof entry==='function'?entry.bind({...context,parent}):entry
    }
    const combos=Object.keys(field(ext,'addKeyboardShortcuts')?.()??{})
    if(ext.type==='mark'&&field(ext,'exitable'))combos.push('ArrowRight')
    for(const combo of combos){
      if(ext.name==='codeBlock' && !ext.options.enableTabIndentation && combo.endsWith('Tab'))continue
      keys.push([ext.name,combo.replaceAll('-','+')])
    }
  }
  // These ProseMirror plugins contribute directly to the view, outside extension key maps.
  const plugins=editor.state.plugins
  for(const [extension,match,combos] of [
    ['gapCursor',p=>p.props.createSelectionBetween && p.props.handleDOMEvents?.beforeinput,['Up','Down','Left','Right']],
    ['tableEditing',p=>p.key.startsWith('selectingCells'),['Up','Down','Left','Right','Shift+Up','Shift+Down','Shift+Left','Shift+Right','Backspace','Delete','Mod+Backspace','Mod+Delete']],
  ]){
    if(!plugins.some(p=>match(p)&&p.props.handleKeyDown))throw Error('Missing ProseMirror plugin '+extension)
    for(const combo of combos)keys.push([extension,combo])
  }
  if(/Mac/.test(navigator.platform)){
    for(const key of ['B','F','P','N','H','D'])keys.push(['ProseMirror','Ctrl+'+key])
  }
  return keys
}

// Monaco, Tiptap and the native menu use different spellings for the same accelerator.
export function inventoryKey(chord){
  const mod=process.platform==='darwin'?'cmd':'ctrl'
  const aliases={mod,cmdorctrl:mod,commandorcontrol:mod,command:'cmd',control:'ctrl',option:'alt',meta:'cmd',esc:'escape'}
  return chord.toLowerCase().split(' ').map(part=>{
    const keys=part.split('+').map(k=>aliases[k]??k.replace(/^arrow/,''))
    const order=['ctrl','alt','shift','cmd']
    const modifiers=keys.slice(0,-1).sort((a,b)=>order.indexOf(a)-order.indexOf(b) || a.localeCompare(b))
    return [...modifiers,keys.at(-1)].join('+')
  }).join(' ')
}

export function inventoryId(id){
  if(!id.startsWith('markdown:'))return id
  const split=id.indexOf('.')+1
  return id.slice(0,split)+inventoryKey(id.slice(split))
}

export function expectedShortcuts({markdown,monaco,native}){
  const expected=new Map()
  function add(id,label,scope,key,when=''){
    expected.set(inventoryId(id),[label,scope,inventoryKey(key||'—'),when])
  }
  for(const row of appCommands)add(...row)
  for(const row of monaco)add(...row)
  const labels={bold:'Negrito',italic:'Itálico',strike:'Tachado',code:'Código',heading:'Título',paragraph:'Texto',
    table:'Tabela',blockquote:'Citação',codeBlock:'Bloco de código',taskList:'Tarefas',orderedList:'Lista numerada',bulletList:'Lista',hardBreak:'Quebra de linha'}
  for(const [extension,chord] of markdown)add('markdown:'+extension+'.'+chord,labels[extension]??extension,'Documento Markdown',chord,extension)
  for(const item of native)add('native.'+item.role,item.label,'Menu da janela',item.accelerator,item.registered===false?'Navegação nativa':'')
  return expected
}
