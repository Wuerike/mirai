import {appError,type AccessMode,type DesktopApi} from '@mirai/contracts'
import {defaults,invalidSetting,type Settings} from '../../../../packages/contracts/src/catalog'
import {editConfig,readConfig} from '../../../../packages/contracts/src/jsonc'
import {classify,type ActionReport} from '../tabs/tabRecovery'

const field='mirai.sessions.accessMode'
type Api=Pick<DesktopApi,'savePreferenceFile'|'openPreferences'>
export type AccessCheck={settings?:string;issue?:ActionReport}

function savedMode(text:string){
  const values=readConfig(text) as Settings
  if(invalidSetting(values))throw appError('invalidResponse')
  return values[field]??defaults[field]
}

// A permission change needs a fresh authorization when the profile changed.
// In particular, a failed read must never turn into a second write.
export async function saveGuideAccess(api:Api,base:string,mode:AccessMode,previous?:ActionReport):Promise<AccessCheck>{
  const attempts:ActionReport['attempts']=[...previous?.attempts.slice(-7)??[]]
  let cause=previous?.cause??'unknown'
  function issue(outcome:ActionReport['outcome']):ActionReport{
    return {intent:'guideAccess',operation:'preferences:save',cause,outcome,attempts}
  }
  async function verify():Promise<AccessCheck>{
    try{
      if(!api.openPreferences)throw appError('serviceDisconnected')
      const {settings}=await api.openPreferences('{}','[]',false)
      const saved=savedMode(settings)
      attempts.push({operation:'preferences:open',result:'ok'})
      if(saved===mode)return {settings}
      return {settings,issue:issue(settings===base?'unchanged':'changed')}
    }catch(error){
      attempts.push({operation:'preferences:open',result:'failed'})
      cause=classify(error)
      return {issue:issue('unknown')}
    }
  }
  if(previous){
    const checked=await verify()
    if(previous.outcome!=='unchanged'||checked.issue?.outcome!=='unchanged')return checked
  }
  try{
    if(!api.savePreferenceFile)throw appError('serviceDisconnected')
    const text=editConfig(base,[field],mode)
    const result=await api.savePreferenceFile('settings',base,text)
    if(!result.conflicts.length&&savedMode(result.text)===mode)return {settings:result.text}
    cause=result.conflicts.length?'preferenceConflict':'invalidResponse'
  }catch(error){cause=classify(error)}
  attempts.push({operation:'preferences:save',result:'failed'})
  return verify()
}
