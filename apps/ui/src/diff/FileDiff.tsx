import { readTabView, writeTabView } from '../tabs/tabViewState'
import { t } from '../settings/text'
import { useLocale } from '../settings/locale'
import { useEffect, useRef, useState } from 'react'
import type { DiffMode } from '../chat/diff'
import { languageOf } from '../files/languages'
import { monaco, prepareLanguage } from '../files/monaco'

export default function FileDiff({original,modified,path,previousPath,mode,wrap,tab}:{
  original:string;modified:string;path:string;previousPath?:string;mode:DiffMode;wrap:boolean;tab:string
}) {
  useLocale()
  const [failed,fail]=useState(false)
  const originalLabel=t('originalFile'),modifiedLabel=t('modifiedFile')
  const host=useRef<HTMLDivElement>(null)
  const editor=useRef<monaco.editor.IStandaloneDiffEditor>(undefined)
  const currentWrap=useRef(wrap)
  currentWrap.current=wrap
  const currentMode=useRef(mode)
  currentMode.current=mode
  useEffect(()=>{
    let disposed=false
    let before:monaco.editor.ITextModel|undefined,after:monaco.editor.ITextModel|undefined
    const languages=[languageOf(previousPath??path),languageOf(path)]
    void Promise.all([...new Set(languages)].map(id=>prepareLanguage(id))).then(ids=>{
      if(disposed || !host.current)return
      before=monaco.editor.createModel(original,ids[0])
      after=monaco.editor.createModel(modified,ids.at(-1))
      const instance=monaco.editor.createDiffEditor(host.current,{
        wordWrap:currentWrap.current?'on':'off',diffWordWrap:currentWrap.current?'on':'off',theme:'mirai',readOnly:true,originalEditable:false,automaticLayout:true,
        renderSideBySide:currentMode.current==='split',useInlineViewWhenSpaceIsLimited:false,
        ignoreTrimWhitespace:false, renderIndicators:true, renderMarginRevertIcon:false, renderGutterMenu:false,
        fontFamily:'"JetBrains Mono Variable", ui-monospace, monospace',fontSize:13,lineHeight:20,
        minimap:{enabled:false},scrollBeyondLastLine:false,scrollbar:{alwaysConsumeMouseWheel:false},
        stopRenderingLineAfter:-1,originalAriaLabel:t('originalFile'),modifiedAriaLabel:t('modifiedFile'),
      })
      editor.current=instance
      instance.setModel({original:before,modified:after})
      instance.getOriginalEditor().updateOptions({ariaLabel:t('originalFile')})
      instance.getModifiedEditor().updateOptions({ariaLabel:t('modifiedFile')})
      const saved=readTabView<monaco.editor.IDiffEditorViewState>(tab,'diff-editor')
      if(saved) {
        const subscription=instance.onDidUpdateDiff(()=>{subscription.dispose();instance.restoreViewState(saved)})
      }
    }).catch(()=>{if(!disposed)fail(true)})
    return ()=>{
      disposed=true
      const instance=editor.current
      editor.current=undefined
      if(instance)writeTabView(tab,'diff-editor',instance.saveViewState())
      instance?.dispose()
      before?.dispose()
      after?.dispose()
    }
  },[original,modified,path,previousPath,tab])
  useEffect(()=>{
    const instance=editor.current
    if(!instance)return
    instance.updateOptions({renderSideBySide:mode==='split',wordWrap:wrap?'on':'off',diffWordWrap:wrap?'on':'off'})
    instance.getOriginalEditor().updateOptions({ariaLabel:originalLabel})
    instance.getModifiedEditor().updateOptions({ariaLabel:modifiedLabel})
  },[mode,wrap,originalLabel,modifiedLabel])
  if(failed)throw Error('diff.editor')
  return <div className="file-diff-editor"  ref={host}/>
}
