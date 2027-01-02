import {GroupContext,ModelContext,SurfaceContext} from './OpenDocument'
import {codeLinks} from './codeLinks'
import type {OpenLink} from './fileLinks'
import {useLocale} from '../settings/locale'
import {useProfile} from "../settings/profile"
import {preferenceCatalog,type PreferenceDefinition} from "../../../../packages/contracts/src/catalog"
import { readTabView, writeTabView } from '../tabs/tabViewState'
import { useWordWrap } from '../diff/Mode'
import { t } from '../settings/text'
import {commandRows} from '../settings/keyboard'
import {baseRules,commandId} from '../settings/keymap'
import {conditionKeys} from '../../../../packages/contracts/src/when'
import {defaultPreference} from '../settings/settingsReset'
import { useContext, useLayoutEffect, useEffect, useMemo, useImperativeHandle, useRef, type Ref } from 'react'
import { languageOf } from './languages'
import { monaco, prepareLanguage } from './monaco'

import { sourceSnippet } from './snippets'
import type { Cursor, EditorHandle, SelectionAnchor } from './editorTypes'

let fonts:Promise<unknown>|undefined
function fontsReady() {
  // Monaco measures the glyphs once, so the variable mono font must be in place before the first editor.
  fonts??=document.fonts.load('13px "JetBrains Mono Variable"').then(()=>monaco.editor.remeasureFonts()).catch(()=>{})
  return fonts
}

function replaceText(model:monaco.editor.ITextModel,value:string){
  if(model.getValue()===value)return
  const lineEnding=/\r?\n/.exec(value)?.[0]
  model.pushStackElement()
  if(lineEnding && model.getEOL()!==lineEnding)
    model.pushEOL(lineEnding==='\r\n' ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF)
  model.pushEditOperations([],[{range:model.getFullModelRange(),text:value}],()=>null)
  model.pushStackElement()
}

/** Monaco on one file: line numbers, find, folding, multi-cursor and the grammar of the file's language. */
export default function CodeEditor({readOnly=false,openFile,path,value,onChange,onCursor,onSubmit,onSendSelection,onStartupFailure,onGrammarFailure,compact,handle,tab,view="code"}:{
  openFile?:OpenLink
  onStartupFailure?:()=>void
  onGrammarFailure?:(retry:()=>Promise<void>)=>void
  readOnly?:boolean
  path:string;value:string;onChange:(text:string)=>void;onCursor?:(cursor:Cursor)=>void
  /** Ctrl+Enter, such as running a query. */
  onSubmit?:()=>void
  onSendSelection?:(point?:SelectionAnchor)=>void
  /** A short field: no minimap, gutter or sticky scroll. */
  compact?:boolean
  tab?:string
  view?:string
  handle?:Ref<EditorHandle>
}) {
  const documentModel=useContext(ModelContext)
  const buffer=view==='code'?documentModel:null
  const surfaces=useContext(SurfaceContext)
  const group=useContext(GroupContext)
  const {values}=useProfile()
  const {wrap:toggle,onKeyDownCapture}=useWordWrap(tab,"wrap:"+view)
  const wrap=toggle!==(values["editor.wordWrap"]==="on")
  const font=useMemo(()=>({fontFamily:String(values["editor.fontFamily"]),fontSize:Number(values["editor.fontSize"]),fontLigatures:!!values["editor.fontLigatures"],minimap:{enabled:!compact&&!!values["editor.minimap.enabled"]}}),[values,compact])
  const options=useRef(font);options.current=font
  useEffect(()=>{editor.current?.updateOptions(font)},[font])
  const latestWrap=useRef(wrap)
  latestWrap.current=wrap
  const host=useRef<HTMLDivElement>(null)
  const editor=useRef<monaco.editor.IStandaloneCodeEditor>(undefined)
  const emitted=useRef(value)
  const replacing=useRef(false)
  const callbacks=useRef({openFile,onChange,onCursor,onSubmit,onSendSelection,onStartupFailure,onGrammarFailure})
  callbacks.current={openFile,onChange,onCursor,onSubmit,onSendSelection,onStartupFailure,onGrammarFailure}
  const canSend=useRef<monaco.editor.IContextKey<boolean>>(undefined)
  useEffect(()=>{canSend.current?.set(!!onSendSelection)},[onSendSelection])
  const initial=useRef(value)
  const short=useRef(compact)
  const language=useLocale()
  const languageRef=useRef(language);languageRef.current=language
  useEffect(()=>{
    if(language)editor.current?.updateOptions({ariaLabel:t('textEditor')+' · '+path})
  },[path,language])
  const focusPending=useRef(false)
  useImperativeHandle(handle,()=>({reveal(line:number,column?:number){
    const instance=editor.current
    const model=instance?.getModel()
    if(!instance||!model)return
    const lineNumber=Math.min(Math.max(1,line),model.getLineCount())
    const end=model.getLineMaxColumn(lineNumber)
    const start=Math.min(end,column??1)
    instance.setSelection({startLineNumber:lineNumber,endLineNumber:lineNumber,startColumn:start,endColumn:column?Math.min(end,start+1):end})
    instance.revealLineInCenter(lineNumber)
    instance.focus()
  },focus(){if(editor.current)editor.current.focus();else focusPending.current=true},
  copyViewState(nextTab){if(editor.current)writeTabView(nextTab,view,editor.current.saveViewState())}}),[view])

  useLayoutEffect(()=>{
    let disposed=false
    const cleanup:Array<()=>void>=[]
    const text=initial.current
    const language=languageOf(path,text.slice(0,Math.max(0,text.indexOf('\n'))))
    let unmountedModel:monaco.editor.ITextModel|undefined
    async function prepare(){
      const grammar=prepareLanguage(language).catch(()=>{
        if(disposed)return 'plaintext'
        if(buffer)buffer.grammarFailed=true
        callbacks.current.onGrammarFailure?.(async()=>{
          const id=await prepareLanguage(language)
          if(disposed)return
          const model=editor.current?.getModel()
          if(model)monaco.editor.setModelLanguage(model,id)
          if(buffer)buffer.grammarFailed=false
        })
        return 'plaintext'
      })
      const [id]=await Promise.all([grammar,fontsReady()])
      return id
    }
    async function attach(){
      const existing=buffer?.model
      const id=existing?.getLanguageId()??await prepare()
      if(disposed || !host.current) return
      const model=existing??monaco.editor.createModel(emitted.current,id)
      if(!existing)unmountedModel=model
      else {
        replaceText(model,emitted.current)
        if(buffer?.grammarFailed){
          buffer.grammarFailed=false
          void prepare().then(next=>{if(!disposed)monaco.editor.setModelLanguage(model,next)})
        }
      }
      const cached=buffer&&group?surfaces?.get(group):undefined
      const node=cached?.node??document.createElement('div')
      node.className='code-editor-surface'
      host.current.appendChild(node)
      const instance=cached?.instance??monaco.editor.create(node,{
        readOnly,wordWrap:latestWrap.current?'on':'off',model,ariaLabel:t('textEditor')+' · '+path,theme:'mirai',automaticLayout:true,fontFamily:'"JetBrains Mono Variable", ui-monospace, monospace',
        fontSize:13,lineHeight:20,fontLigatures:false,minimap:{enabled:true,renderCharacters:false,maxColumn:80,showSlider:'mouseover'},
        scrollBeyondLastLine:false,smoothScrolling:true,cursorSmoothCaretAnimation:'on',cursorBlinking:'smooth',
        renderLineHighlight:'all',renderWhitespace:'selection',padding:{top:6},stickyScroll:{enabled:true},
        bracketPairColorization:{enabled:true},guides:{bracketPairs:'active',indentation:true},
        scrollbar:{verticalScrollbarSize:12,horizontalScrollbarSize:12,useShadows:false},
        overviewRulerBorder:false,fixedOverflowWidgets:true,unicodeHighlight:{ambiguousCharacters:false},
        ...(short.current ? {minimap:{enabled:false},stickyScroll:{enabled:false},lineNumbers:'off',glyphMargin:false,folding:false,
          lineDecorationsWidth:12,renderLineHighlight:'none',overviewRulerLanes:0,padding:{top:8,bottom:8}} as const : {}),
      })
      editor.current=instance
      if(cached&&group){
        surfaces?.delete(group)
        instance.updateOptions({readOnly,wordWrap:latestWrap.current?'on':'off',ariaLabel:t('textEditor')+' · '+path})
        instance.setModel(model)
        instance.layout()
      }
      if(buffer)buffer.model=model
      unmountedModel=undefined
      if(callbacks.current.openFile){
        const unlink=codeLinks(instance,model,path,(next,background)=>callbacks.current.openFile?.(next,background))
        if(unlink)cleanup.push(unlink)
      }
      if(callbacks.current.onSubmit) instance.addAction({id:'mirai.submit',label:t('runQuery'),
        keybindings:[monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],run:()=>callbacks.current.onSubmit?.()})
      if(callbacks.current.onCursor){
        canSend.current=instance.createContextKey('miraiCanSendSelection',!!callbacks.current.onSendSelection)
        let contextPoint:SelectionAnchor|undefined
        const menu=instance.onContextMenu(({event})=>{
          const {clientX:x,clientY:y}=event.browserEvent
          contextPoint=x || y ? {x,y} : undefined
        })
        const action=instance.addAction({
          id:'mirai.sendSelection',label:t('sendSelection'),precondition:'miraiCanSendSelection && editorHasSelection',
          contextMenuGroupId:'navigation',contextMenuOrder:1,
          run:()=>callbacks.current.onSendSelection?.(contextPoint)
        })
        cleanup.push(()=>{menu.dispose();action.dispose();canSend.current?.reset();canSend.current=undefined})
      }
      instance.updateOptions(options.current)
      if(path==="settings.json"||path==="keybindings.json"){
        const provider=monaco.languages.registerCompletionItemProvider(id,{provideCompletionItems:(active,pos)=>{
          if(active!==model)return {suggestions:[]}
          const word=active.getWordUntilPosition(pos)
          const range=new monaco.Range(pos.lineNumber,word.startColumn,pos.lineNumber,word.endColumn)
          const line=active.getLineContent(pos.lineNumber).slice(0,pos.column-1)
          const en=languageRef.current==='en'
          const rows=commandRows()
          const keyFile=path==='keybindings.json'
          const properties=keyFile?[
            ['key',en?'Key combination or sequence':'Combinação ou sequência de teclas','string'],['command',en?'Command identifier':'Identificador do comando','string'],['when',en?'Activation condition':'Condição de ativação','string'],['args',en?'Command arguments':'Argumentos do comando','JSON']
          ]:Object.entries(preferenceCatalog).map(([key,raw])=>{
            const definition:PreferenceDefinition=raw, fallback=defaultPreference(key)
            const detail=definition.options?.join(' | ')??(fallback===null?'null':typeof fallback)
            return [key,definition.description[languageRef.current]+' · '+(en?'Default: ':'Padrão: ')+JSON.stringify(fallback),detail]
          })
          const property=line.match(/"([^"\\]+)"\s*:\s*[^,}]*$/)?.[1]
          const definition=property?preferenceCatalog[property as keyof typeof preferenceCatalog] as PreferenceDefinition|undefined:undefined
          const values=keyFile&&property==='command'?[...new Set(rows.map(row=>commandId(row.id)))]:keyFile&&property==='when'?[...new Set(baseRules(rows).flatMap(rule=>conditionKeys(rule.when)??[]))]:definition?.options??(definition&&typeof definition.defaultValue==='boolean'?['true','false']:undefined)
          return {suggestions:values?values.map(label=>({label,kind:monaco.languages.CompletionItemKind.Value,insertText:definition&&typeof definition.defaultValue==='boolean'?label:JSON.stringify(label),range})):properties.map(([label,documentation,detail])=>({label,documentation,detail,kind:monaco.languages.CompletionItemKind.Property,insertText:JSON.stringify(label),range}))}
        }})
        cleanup.push(()=>provider.dispose())
      }
      const saved=tab && readTabView<monaco.editor.ICodeEditorViewState>(tab,view)
      if(saved)instance.restoreViewState(saved)
      const report=()=>{
        const position=instance.getPosition(), options=model.getOptions()
        const ranges=instance.getSelections() ?? []
        const selected=ranges.reduce((sum,s)=>sum+model.getValueLengthInRange(s),0)
        if(position) callbacks.current.onCursor?.({line:position.lineNumber,column:position.column,selected,
          anchor:()=>{
            const box=instance.getDomNode()?.getBoundingClientRect()
            const caret=instance.getScrolledVisiblePosition(position)
            if(!box || !caret)return
            const top=box.top+caret.top
            return {x:box.left+caret.left,top,y:top+caret.height,backward:ranges[0].getDirection()===monaco.SelectionDirection.RTL}
          },
          snippet:selected && ranges.length===1 ? ()=>sourceSnippet(model.getValueInRange(ranges[0]),ranges[0].startLineNumber) : undefined,
          indent:options.insertSpaces ? t('indentationSpaces', options.indentSize) : t('tabSize', options.tabSize),
          eol:model.getEOL()==='\r\n' ? 'CRLF' : 'LF',language:model.getLanguageId()})
      }
      const changes=instance.onDidChangeModelContent(()=>{
        const next=model.getValue()
        if(replacing.current || next===emitted.current) return
        emitted.current=next
        callbacks.current.onChange(next)
      })
      const listeners=[changes,instance.onDidChangeCursorSelection(report),model.onDidChangeOptions(report),model.onDidChangeLanguage(report)]
      cleanup.push(()=>{for(const listener of listeners)listener.dispose()})
      instance.render(true)
      report()
      if(focusPending.current){focusPending.current=false;instance.focus()}
    }
    void attach().catch(error=>{
      unmountedModel?.dispose()
      if(disposed)return
      if(callbacks.current.onStartupFailure)callbacks.current.onStartupFailure()
      else throw error
    })
    return ()=>{
      disposed=true
      const instance=editor.current
      editor.current=undefined
      if(!instance)return
      if(tab)writeTabView(tab,view,instance.saveViewState())
      for(const release of cleanup)release()
      const node=instance.getContainerDomNode()
      if(buffer&&surfaces&&group){
        instance.setModel(null)
        node.remove()
        surfaces.get(group)?.instance.dispose()
        surfaces.set(group,{node,instance})
      }else{
        instance.getModel()?.dispose()
        instance.dispose()
        node.remove()
      }
    }
  },[path,tab,view,readOnly,buffer,surfaces,group])

  useEffect(()=>{
    // Text that changed outside Monaco, such as the rendered Markdown view, replaces the model's while keeping undo.
    if(value===emitted.current) return
    emitted.current=value
    const model=editor.current?.getModel()
    if(!model)return
    replacing.current=true
    try {
      replaceText(model,value)
    } finally { replacing.current=false }
  },[value])

  useEffect(()=>{editor.current?.updateOptions({wordWrap:wrap?'on':'off'})},[wrap])
  // biome-ignore lint/a11y/noStaticElementInteractions: Monaco owns focus in its editable descendant.
  return <div className="code-editor" data-wrap={wrap} onKeyDownCapture={onKeyDownCapture} ref={host}/>
}
