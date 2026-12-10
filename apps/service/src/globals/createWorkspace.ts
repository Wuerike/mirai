import { accessModes, command, type Command, type Data, type Target } from '@mirai/contracts'
import { catalog } from '../projects/catalog'
import { groups, applyGroup } from '../projects/groups'
import type { Chats, ChatSession } from '../sessions/delegate'
import { createWorkspace, listWorkspaces, workspaceSelection } from '../workspaces/create'

export const globalTools = [
  { type:'function',name:'mirai_catalog',description:'List registered projects, groups and existing workspaces with their selections in this environment.',
    inputSchema:{type:'object',properties:{},additionalProperties:false} },
  { type:'function',name:'mirai_create_workspace',description:'Create an activity with registered projects and base references from mirai_catalog. Include objective and relevant context only when the person requested work.',
    inputSchema:{type:'object',required:['title','selection'],additionalProperties:false,properties:{
      accessMode:{type:'string',enum:[...accessModes]},title:{type:'string'},provider:{type:'string',enum:['codex','claude']},objective:{type:'string'},context:{type:'string'},selection:{type:'array',items:{
        type:'object',required:['projectId','reference'],properties:{projectId:{type:'string'},reference:{type:'string'}},additionalProperties:false}},
    }} },
]

export async function globalTool(chats: Chats, origin: ChatSession, name: string, args: Data, callId: string) {
  const target = chats.target(origin)
  if (name === 'mirai_catalog') {
    const store = chats.store
    return JSON.stringify({...catalog(store),groups:groups(store).map(g=>({...g,...applyGroup(store,command('group.apply',target,{groupId:g.id}))})),
      workspaces:listWorkspaces(store).workspaces.map(w=>({...w,selection:workspaceSelection(store,command('workspace.selection',{environmentId:target.environmentId,workspaceId:String(w.id)})).selection}))})
  }
  if (name !== 'mirai_create_workspace' || !callId) throw Error('Ferramenta global desconhecida')
  return JSON.stringify(await createFromGlobal(chats,command('global.create',target,args,callId)))
}

export async function createFromGlobal(chats: Chats, request: Command) {
  if (chats.session(request.target).role !== 'global') throw Error('Selecione uma conversa global')
  for (const key of ['objective','context'])
    if (request.payload[key] !== undefined && typeof request.payload[key] !== 'string') throw Error('Instrução inválida')
  const result = await createWorkspace(chats,request)
  await chats.deliveries.flush(true,result.target.sessionId)
  return result
}

// Called inside the same transaction that creates the primary and marks the workspace ready.
export function recordGlobalCreation(chats: Chats, request: Command, target: Target) {
  chats.store.append(request,'global.created',{destination:target,title:request.payload.title})
  const objective = String(request.payload.objective ?? '').trim()
  if (!objective) return
  const projects = chats.store.sql.prepare(`SELECT p.name,i.reference FROM inclusions i JOIN projects p ON p.id=i.project_id
    WHERE i.workspace_id=? ORDER BY i.rowid`).all(target.workspaceId!)
  const text = [objective,request.payload.context, ...projects.map(p=>p.name+' · '+p.reference)].filter(Boolean).join('\n')
  chats.deliveries.queueInitial(request,target,text)
}
