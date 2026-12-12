import {getExtensionField,getSchemaTypeByName,Mark,type Editor,type AnyConfig} from '@tiptap/core'
import { bindings,asKeyboardEvent,eventKey } from '../settings/keyboard'
import { platformKey } from '../settings/keymap'

const id=(name:string,key:string)=>'markdown:'+name+'.'+platformKey(key.replaceAll('-','+'))
const proseKey=(value:string)=>value.split('+').map(k=>k==='Cmd'?'Meta':k.length===1?k.toLowerCase():['Left','Right','Down','Up'].includes(k)?'Arrow'+k:k).join('-')

/** Each extension retains its priority and selection predicates. Only its key map changes. */
export function configureMarkdownKeys(editor:Editor){
  const saved=bindings()
  if(!Object.keys(saved).some(key=>key.startsWith('markdown:')))return
  editor.extensionManager.extensions=editor.extensionManager.extensions.map(extension=>{
    const context={name:extension.name,editor,options:extension.options,storage:extension.storage,type:getSchemaTypeByName(extension.name,editor.schema)}
    const get=getExtensionField<AnyConfig['addKeyboardShortcuts']>(extension,'addKeyboardShortcuts',context)
    const exitable=extension.type==='mark'&&getExtensionField(extension,'exitable',context)
    const plugins=getExtensionField<AnyConfig['addProseMirrorPlugins']>(extension,'addProseMirrorPlugins',context)
    const pluginName=extension.name==='table'?'tableEditing':extension.name==='gapCursor'?'gapCursor':undefined
    if(!get&&!exitable&&!pluginName)return extension
    const copy=Object.create(extension)
    copy.config={...extension.config,exitable:false,addKeyboardShortcuts(){
      const rules=get?.()??{}
      if(exitable)rules.ArrowRight=()=>Mark.handleExit({editor,mark:extension as Mark})
      return Object.fromEntries(Object.entries(rules).flatMap(([key,command])=>{
        const override=saved[id(extension.name,key)]
        if(override==='')return []
        return [[override===undefined?key:proseKey(override),command]]
      }))
    }}
    if(plugins&&pluginName)copy.config.addProseMirrorPlugins=()=>plugins().map(plugin=>{
      const handle=plugin.props.handleKeyDown
      if(!handle)return plugin
      const prefix='markdown:'+pluginName+'.'
      const changed=Object.entries(saved).filter(([key])=>key.startsWith(prefix))
      plugin.props.handleKeyDown=(view,event)=>{
        const combo=eventKey(event),hit=changed.find(([,newKey])=>newKey===combo)
        if(hit)return handle.call(plugin,view,asKeyboardEvent(platformKey(hit[0].slice(prefix.length))))
        if(changed.some(([key])=>platformKey(key.slice(prefix.length))===combo))return false
        return handle.call(plugin,view,event)
      }
      return plugin
    })
    return copy
  })
}
