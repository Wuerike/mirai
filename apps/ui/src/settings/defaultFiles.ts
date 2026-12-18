import {defaults} from '../../../../packages/contracts/src/catalog'
import {appBindings,commandId,platformKey} from './keymap'

async function generate(){
  const [code,markdown,menu]=await Promise.all([
    import('./monacoBindings'),import('./markdownBindings'),window.mirai?.menuBindings?.()??[],
  ])
  const keys=[
    ...appBindings().map(row=>({key:row.defaultKey,command:commandId(row.id),scope:row.scope})),
    ...code.monacoBindings().map(row=>({key:row.defaultKey,command:row.command,scope:row.scope,when:row.when})),
    ...markdown.markdownBindings().map(row=>({key:row.defaultKey,command:commandId(row.id),scope:row.scope,when:'mirai.markdownFocus'})),
    ...menu.map(item=>({key:item.accelerator?platformKey(item.accelerator):'',command:'mirai.native.'+item.role,scope:'native',registered:item.registered})),
  ].filter(row=>row.key)
  const settings={...defaults,'mirai.colors':{},'mirai.locale':window.mirai?.initialLocale??'en'}
  const files={settings:JSON.stringify(settings,null,2)+'\n',keys:JSON.stringify(keys,null,2)+'\n'}
  await window.mirai?.writeDefaultFiles?.(files.settings,files.keys)
  return files
}

let pending:ReturnType<typeof generate>|undefined
export function defaultFiles(){
  pending??=generate().catch(error=>{pending=undefined;throw error})
  return pending
}
