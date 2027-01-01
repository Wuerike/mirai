import {foldBindings} from './foldBindings'
import {foldMarkdown} from '../files/markdownFolding'
import { Editor,getExtensionField,getSchemaTypeByName,type AnyConfig } from '@tiptap/core'
import { markdownExtensions } from '../files/MarkdownEditor'
import { platformKey,mac,type Binding } from './keymap'
import { t } from './text'
import {registerShortcutRows} from './keyboard'

export function markdownKey(key:string){
  return platformKey(key.replaceAll('-','+'))
}
export function collectMarkdownBindings(editor:Editor):Binding[]{
  const entries:Binding[]=[]
  const common:Record<string,string>={bold:t('bold'),italic:t('italic'),strike:t('strikethrough'),code:t('code'),heading:t('heading'),
    paragraph:t('text'),table:t('table'),blockquote:t('quote'),codeBlock:t('codeBlock'),taskList:t('tasks'),
    orderedList:t('numberedList'),bulletList:t('list'),hardBreak:t('lineBreak')}
  {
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
    return [...entries,...foldBindings('markdown',6)]
  }
}

const editors=new Set<Editor>()
function register(rows:Binding[]){
 registerShortcutRows('markdown',rows,(rule,row,target)=>{
  const editor=[...editors].find(item=>!item.isDestroyed&&item.view.dom.contains(target))
  if(!editor)return false
  if(row.command==='editor.unfoldAll')return foldMarkdown(editor,'expand')
  if(row.command==='editor.foldAll')return foldMarkdown(editor,0)
  if(row.command?.startsWith('editor.foldLevel'))return foldMarkdown(editor,Number(row.command.at(-1)))
  if(rule.command==='mirai.markdown.bold')return editor.commands.toggleBold()
  return editor.commands.keyboardShortcut(row.defaultKey.replaceAll('+','-').replace('Cmd-','Meta-'))
 })
}
export function markdownBindings(){
 const instance=new Editor({element:null,extensions:markdownExtensions({current:{target:{environmentId:''},path:''}})})
 try{return collectMarkdownBindings(instance)}finally{instance.destroy()}
}
export function installMarkdownBindings(){register(markdownBindings())}
export function registerMarkdownEditor(editor:Editor){
 editors.add(editor)
 register(collectMarkdownBindings(editor))
 editor.on('destroy',()=>editors.delete(editor))
}
