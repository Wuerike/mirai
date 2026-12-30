import {isRecord,translate,type Locale,type TextKey} from '@mirai/contracts'
import type {BrowserWindow,Clipboard,Dialog} from 'electron'
import metadata from '../../../package.json' with {type:'json'}

type Failure={operation:'tabs.save'|'draft.put'|'draft.read'|'preferences.drain'|'window.prepareClose';cause:string}
const safe=new Set(['invalidDraft','noDraftToSave','theDraftRevisionChanged','theEditHasNotBeenSavedToThe',
  'theFileChangedOnDiskYourDraftWas','invalidTabSelection','tabRevisionChanged','invalidTabs','invalidTabType',
  'serviceDisconnected','environmentUnavailable','unknownActivity','activityUnavailable','invalidPath','pathOutsideTheSelectedArea',
  'EACCES','EBUSY','ETIMEDOUT','ENOSPC','ECONNRESET','ENOENT','ENOTDIR'])
const unavailable:Failure={operation:'window.prepareClose',cause:'unknown'}
const timedOut:Failure={operation:'window.prepareClose',cause:'ETIMEDOUT'}
const waiting=new WeakSet<BrowserWindow>()

function checked(value:unknown):Failure|null{
  if(value===null)return null
  if(!isRecord(value))return unavailable
  const {operation,cause}=value
  if(operation!=='tabs.save'&&operation!=='draft.put'&&operation!=='draft.read')return unavailable
  return {operation,cause:typeof cause==='string'&&safe.has(cause)?cause:'unknown'}
}

async function verify(window:BrowserWindow,drain:()=>Promise<void>):Promise<Failure|null>{
  // A timeout releases the user, never the close. Wait for the outstanding
  // check to settle before starting another, then check the latest edits.
  if(waiting.has(window))return timedOut
  const enabled=window.isEnabled()
  if(!enabled)return unavailable
  window.setEnabled(false)
  let timer:ReturnType<typeof setTimeout>|undefined
  async function flush(){
    waiting.add(window)
    try{
      const [renderer,preferences]=await Promise.allSettled([
        window.webContents.executeJavaScript('window.miraiPrepareClose()'),drain()
      ])
      const result=renderer.status==='fulfilled'?checked(renderer.value):unavailable
      if(result)return result
      if(preferences.status==='rejected')return {operation:'preferences.drain',cause:'unknown'} as const
      return null
    }catch{return unavailable}
    finally{waiting.delete(window)}
  }
  try{
    return await Promise.race([flush(),new Promise<Failure>(resolve=>{
      timer=setTimeout(()=>resolve(timedOut),15000)
    })])
  }finally{
    clearTimeout(timer)
    if(!window.isDestroyed())window.setEnabled(true)
  }
}

function guidance({operation,cause}:Failure):TextKey{
  if(operation==='tabs.save')return 'closeTabsHint'
  if(operation==='preferences.drain')return 'closePreferencesHint'
  if(operation==='window.prepareClose')return 'closeWindowHint'
  switch(cause){
    case 'ENOSPC':return 'closeStorageHint'
    case 'EACCES':return 'closeAccessHint'
    case 'invalidDraft':
    case 'noDraftToSave':
    case 'theDraftRevisionChanged':
    case 'theFileChangedOnDiskYourDraftWas':return 'closeConflictHint'
    case 'serviceDisconnected':
    case 'environmentUnavailable':
    case 'ETIMEDOUT':
    case 'ECONNRESET':return 'closeOfflineHint'
    default:return 'closeDraftHint'
  }
}

export async function confirmWindowClose(window:BrowserWindow,dialog:Pick<Dialog,'showMessageBox'|'showErrorBox'>,
  clipboard:Pick<Clipboard,'readText'|'writeText'>,locale:Locale,drain:()=>Promise<void>):Promise<boolean>{
  const t=(key:TextKey)=>translate(locale,key)
  const title=t('closeBlocked')
  const options={title,defaultId:0,cancelId:0,noLink:true}
  let attempts=0
  try{
    while(!window.isDestroyed()){
      const failure=await verify(window,drain)
      if(window.isDestroyed())return false
      if(!failure)return true
      attempts++
      const detail=t(guidance(failure))
      let feedback=''
      while(!window.isDestroyed()){
        const {response}=await dialog.showMessageBox(window,{...options,type:'warning',message:title,
          detail:feedback?feedback+'\n\n'+detail:detail,buttons:[t('closeReturn'),t('closeVerify'),t('tabDetails')]})
        if(response===1)break
        if(response!==2||window.isDestroyed())return false
        const preview=JSON.stringify({formatVersion:1,appVersion:metadata.version,platform:process.platform,locale,
          incident:'window.close.failed',intent:'closeWindow',...failure,outcome:'unknown',
          attempts,request:t('tabDiagnosticRequest')},null,2)
        const choice=await dialog.showMessageBox(window,{...options,type:'info',message:t('shortcutDiagnostic'),
          detail:preview,buttons:[t('cancel'),t('copyDiagnostics')]})
        feedback=''
        if(choice.response===1){
          try{
            await clipboard.writeText(preview)
            feedback=t(await clipboard.readText()===preview?'copied':'closeDiagnosticCopyFailed')
          }catch{feedback=t('closeDiagnosticCopyFailed')}
        }
      }
    }
  }catch{
    if(!window.isDestroyed())dialog.showErrorBox(title,t('closeWindowHint'))
  }
  return false
}
