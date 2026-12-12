import { Editor,getExtensionField,getSchemaTypeByName,type AnyConfig } from '@tiptap/core'
import { markdownExtensions } from '../files/MarkdownEditor'
import { platformKey,mac,type Binding } from './keymap'
import { t } from './text'

export function markdownKey(key:string){
  return platformKey(key.replaceAll('-','+'))
}
export function markdownBindings():Binding[]{
  const editor=new Editor({element:null,extensions:markdownExtensions({current:{target:{environmentId:''},path:''}})})
  const entries:Binding[]=[]
  const common:Record<string,string>={bold:t('Negrito'),italic:t('Itálico'),strike:t('Tachado'),code:t('Código'),heading:t('Título'),
    paragraph:t('Texto'),table:t('Tabela'),blockquote:t('Citação'),codeBlock:t('Bloco de código'),taskList:t('Tarefas'),
    orderedList:t('Lista numerada'),bulletList:t('Lista'),hardBreak:t('Quebra de linha')}
  try{
    for(const ext of editor.extensionManager.extensions){
      const context={editor,name:ext.name,options:ext.options,storage:ext.storage,type:getSchemaTypeByName(ext.name,editor.schema)}
      const get=getExtensionField<AnyConfig['addKeyboardShortcuts']>(ext,'addKeyboardShortcuts',context)
      const keys=new Set(Object.keys(get?.()??{}))
      if(ext.type==='mark'&&getExtensionField(ext,'exitable',context))keys.add('ArrowRight')
      for(const key of keys){
        if(key.endsWith('-Tab')||key==='Tab'){if(ext.name==='codeBlock'&&!ext.options.enableTabIndentation)continue}
        const defaultKey=markdownKey(key),command=ext.name+'.'+defaultKey
        if(entries.some(b=>b.command===command))continue
        entries.push({id:'markdown:'+command,command,scope:'markdown',defaultKey,when:ext.name,label:common[ext.name]??ext.name})
      }
    }
    const plugin=(name:string,keys:string[])=>keys.forEach(key=>{entries.push({id:'markdown:'+name+'.'+key,scope:'markdown',defaultKey:platformKey(key),when:name,command:name,label:name})})
    const arrows=['Up','Down','Left','Right']
    plugin('tableEditing',[...arrows,...arrows.map(k=>'Shift+'+k),'Backspace','Delete','Mod+Backspace','Mod+Delete'])
    plugin('gapCursor',arrows)
    if(mac())plugin('ProseMirror',['Ctrl+B','Ctrl+F','Ctrl+P','Ctrl+N','Ctrl+H','Ctrl+D'])
    return entries
  }finally{editor.destroy()}
}
