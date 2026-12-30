import {appError,command,isRecord,resourceMention,type Command,type Target,type Data,type CodexSkill,type MentionResource} from '@mirai/contracts'
import {checkedSearch} from '../explorer/searchRecovery'
import {checkedTerminals} from '../worktrees/terminalRecovery'
import {checkedProjects} from '../workspaces/managedProjects'
import {detailCall} from '../projects/projectDetails'
import {classify} from '../tabs/tabRecovery'
import {t} from '../settings/text'
import {workspacePath} from './mentions'

export type Suggestion={key:string;label:string;description?:string;argumentHint?:string;insert:string;group?:'file'|MentionResource}
export type MenuOperation='files.list'|'workspace.projects'|'terminal.list'|'chat.commands'|'chat.codexComposer'
type Result={items:Suggestion[];truncated?:boolean;cause?:string;partial?:boolean}
export type Source=Result&{key:string;operation:MenuOperation;pending:boolean;recover:()=>void;attempts:number;project?:string}

export function resourceItem(kind:MentionResource,id:string,label:string):Suggestion {
  return {key:kind+':'+id,label,group:kind,insert:resourceMention(kind,id,label)+' ',
    description:kind==='terminal'?t('mentionTerminalHistory'):undefined}
}

export function checkedSkills(result:Data){
  if(result.context!==undefined&&(!isRecord(result.context)||result.context.provider!=='codex'))throw appError('agentNativeCommandContextChanged')
  const {skills,errors}=result
  if(!Array.isArray(skills)||errors!==undefined&&(!Number.isSafeInteger(errors)||typeof errors!=='number'||errors<0))
    throw appError('invalidResponse')
  const paths=new Set<string>()
  for(const skill of skills){
    if(!isRecord(skill)||typeof skill.name!=='string'||!skill.name.trim()||typeof skill.description!=='string'||
      typeof skill.scope!=='string'||typeof skill.path!=='string'||!skill.path.trim()||paths.has(skill.path)||
      skill.plugin!==undefined&&typeof skill.plugin!=='string')throw appError('invalidResponse')
    paths.add(skill.path)
  }
  return {skills:skills as CodexSkill[],errors:typeof errors==='number'?errors:undefined}
}

export function fileSuggestions(result:Data,project?:{path:string|null;name:string},cwd?:string):Result{
  const {files,truncated,inaccessible}=checkedSearch(result)
  const root=result.path
  if(typeof root!=='string'||!root.trim()||/[\r\n\0]/.test(root)||project&&project.path!==root)throw appError('invalidResponse')
  const items:Suggestion[]=[]
  let partial=!!inaccessible
  for(const file of files){
    const path=project?workspacePath(root.replace(/[/\\]+$/,'')+'/'+file,cwd??''):file
    if(/["\r\n\t\u2060]/.test(path)||/^(terminal|project|session)\[/.test(path)){
      partial=true
      continue
    }
    items.push({group:'file',key:'file:'+path,label:path,description:project?.name,
      insert:'@'+(path.includes(' ')?'"'+path+'"':path)+' '})
  }
  return {items,truncated,partial,...partial&&{cause:'treeSearchUnavailable'}}
}

// Every opened menu owns its reads. Retrying one source cannot replace suggestions from another.
export function menuSources(target:Target,cwd:string|undefined,send:(request:Command)=>Promise<Data>,publish:(value:Source[])=>void){
  const sources=new Map<string,Source>()
  let active=true
  const {environmentId,workspaceId}=target
  const own={environmentId,...workspaceId&&{workspaceId}}
  function source(key:string,operation:MenuOperation,read:()=>Promise<Result>,project?:string){
    async function recover(){
      const previous=sources.get(key)
      if(!active||previous?.pending)return
      const current:Source={key,operation,items:[],recover,pending:true,project,attempts:(previous?.attempts??0)+1}
      sources.set(key,current)
      publish([...sources.values()])
      let result:Result
      try{result=await read()}catch(error){result={items:[],cause:classify(error)}}
      if(!active||sources.get(key)!==current)return
      sources.set(key,{...current,...result,pending:false})
      publish([...sources.values()])
    }
    void recover()
  }
  function files(project?:{worktreeId:string;projectId:string;name:string;path:string|null}){
    const area=project?{...own,projectId:project.projectId,worktreeId:project.worktreeId}:own
    source('files:'+ (project?.worktreeId??''),'files.list',async()=>{
      const data=await detailCall(send,command('files.list',area,{recursive:true,suggestions:true}))
      return fileSuggestions(data,project,cwd)
    },project?.name)
  }
  return {
    mentions(){
      files()
      if(!workspaceId)return
      source('projects','workspace.projects',async()=>{
        const data=await detailCall(send,command('workspace.projects',own,{suggestions:true}))
        const projects=checkedProjects(data.projects).filter(p=>p.state==='Pronta')
        const items=projects.map(p=>resourceItem('project',p.projectId,p.name))
        if(active)for(const project of projects)files(project)
        return {items}
      })
      source('terminals','terminal.list',async()=>{
        const data=await detailCall(send,command('terminal.list',own,{suggestions:true}))
        const items=checkedTerminals(data,own).map(item=>resourceItem('terminal',item.id,/^\d+$/.test(item.name)?t('terminalNumber',item.name):item.name))
        return {items}
      })
    },
    commands(read:(retry:boolean)=>Promise<Result>){
      source('commands','chat.commands',()=>read((sources.get('commands')?.attempts??1)>1))
    },
    dispose(){active=false}
  }
}
