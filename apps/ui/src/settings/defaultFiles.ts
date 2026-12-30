import {defaults} from '../../../../packages/contracts/src/catalog'
import {appBindings,baseRules,commandId,defaultCondition,platformKey,type Binding} from './keymap'

async function generate(){
  const [code,markdown,menu]=await Promise.all([
    import('./monacoBindings'),import('./markdownBindings'),window.mirai?.menuBindings?.()??[],
  ])
  const rows:Binding[]=[
    ...appBindings(),...code.monacoBindings(),...markdown.markdownBindings(),
    ...menu.map(item=>({id:'native.'+item.role,command:item.role,label:item.label,scope:'native' as const,defaultKey:item.accelerator?platformKey(item.accelerator):'',native:item.registered})),
  ]
  const keys=baseRules(rows).map(rule=>{
    const row=rows.find(binding=>commandId(binding.id)===rule.command&&binding.defaultKey===rule.key&&defaultCondition(binding)===rule.when)
    return {...rule,scope:row?.scope,registered:row?.native}
  })
  const settings={...defaults,'mirai.colors':{},'mirai.locale':window.mirai?.defaultLocale??'en'}
  const files={settings:JSON.stringify(settings,null,2)+'\n',keys:JSON.stringify(keys,null,2)+'\n'}
  await window.mirai?.writeDefaultFiles?.(files.settings,files.keys)
  return files
}

let pending:ReturnType<typeof generate>|undefined
let cached:Awaited<ReturnType<typeof generate>>|undefined
export async function defaultFiles(refresh=false){
  if(pending)return pending
  if(cached&&!refresh)return cached
  cached=undefined
  pending=generate()
  try{
    cached=await pending
    return cached
  }finally{pending=undefined}
}
