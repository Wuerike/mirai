import {guide} from './sessions/baseGuidance'
import {conflictCommand} from './git/baseConflict'
import {integrationCommand,exclusive,pendingOperation} from './git/baseIntegration'
import {preview as previewBase} from './git/basePreview'
import {baseTarget,checkBase} from './worktrees/checkBase'
import { appError } from "@mirai/contracts"
import { SERVICE_API_REVISION, isProviderName, type Command, type Data } from '@mirai/contracts'
import type { Store } from './storage/database'

import type { ProviderRegistry } from './providers/provider'
import { Chats } from './sessions/chats'
import {environmentCatalog} from './sessions/catalog'
import {resolveFileLink} from './files/links'
import { activityFiles, areaOf, readyCheckout, resolveInside } from './files/files'
import { checkoutDiff } from './worktrees/diff'
import { runningBuild } from './build'
import { manageFiles, revealDirectory } from './files/manage'
import { watchFiles } from './files/watch'
import { checkoutGit } from './git/actions'
import { pullRequest } from './git/github'
import { terminal } from './environment/terminal'
import { launchEditor } from './environment/editor'

import { catalog, cloneBranches, cloneRoot, fetchBranches, openPulls, projectDetails, pullBranch, removeProject, saveProject } from './projects/catalog'


import { workspaceTabs } from './workspaces/tabs'
import { activityFolder, prepareWorkspaceRoot, verifyDirectoryWrite, workspaceRoot } from './workspaces/folder'

import { createWorkspace, renameWorkspace, listWorkspaces } from './workspaces/create'

import { selectActivity, readNavigation } from './sessions/restore'

import { addProjects, reorderProjects, retryPreparation, listWorkspaceProjects } from './worktrees/prepare'


import { fileDraft, listDrafts } from './files/drafts'
import { queryData } from './files/query'
import { holdFile } from './files/use'
import { cleanupPolicy,setPolicy } from './lifecycle/scheduler'
import { removeTrees,preview } from './lifecycle/remove'
import { generateMemory, decideMemory, memoryState } from './lifecycle/memory'
import { archiveState, archived, archiveWorkspace, finishArchive, restoreWorkspace } from './lifecycle/archive'
import { deleteWorkspace } from './lifecycle/delete'
import { archivePreview } from './lifecycle/archivePreview'
import { attachment } from './sessions/attachments'

import {Subscriptions,type UsageSources} from './providers/subscriptions'
import {providerEnvironment,providerSetupFor} from './providers/setup'
const accountUsage=new WeakMap<Store,Subscriptions>()
export function subscriptionsFor(store:Store,sources?:UsageSources){
  let usage=accountUsage.get(store)
  if(!usage){usage=new Subscriptions(sources);accountUsage.set(store,usage)}
  return usage
}

const sessions = new WeakMap<Store, Chats>()
export function chatsFor(store: Store, providers?:ProviderRegistry) {
  let chats = sessions.get(store)
  if (!chats) { chats = new Chats(store,providers); sessions.set(store, chats) }
  return chats
}

export async function dispatch(store: Store, request: Command, owner:object=store, desktop=false): Promise<Data> {
  store.checkTarget(request)
  switch (request.action) {
    case 'providers.models':
      if(!desktop)throw appError('invalidAccess')
      return environmentCatalog(chatsFor(store),request)
    case 'providers.status':
    case 'providers.detect':
    case 'providers.login':
    case 'providers.loginRead':
    case 'providers.loginWrite':
    case 'providers.loginClose':
      if(!desktop)throw appError('invalidAccess')
      return providerSetupFor(store).request(request,owner)
    case 'usage.read': {
      const provider=request.payload.provider
      if(!isProviderName(provider))throw appError('unknownProvider')
      return {subscription:await subscriptionsFor(store).read(provider,providerEnvironment(store,request.target))}
    }
    case 'cleanup.policy': return cleanupPolicy(store)
    case 'cleanup.setPolicy': return setPolicy(store,request)
    case 'worktree.remove':
    case 'cleanup.confirm': return removeTrees(store,request)
    case 'cleanup.preview': return preview(store,request.target)
    case 'draft.read': return fileDraft(store,request)
    case 'draft.list': return listDrafts(store,request)
    case 'draft.put':
    case 'draft.save':
    case 'draft.saveUntitled':
      if(request.target.workspaceId && archived(store,request.target.workspaceId))throw appError('activityArchived')
      return fileDraft(store,request)
    case 'files.hold':
    case 'files.release': return holdFile(store,request,owner)
    case 'editor.open': {
      // A file of the activity or of a project opens with its folder, so VS Code shows the rest of the tree beside it.
      if (request.payload.path === undefined) return launchEditor(readyCheckout(store, request.target).path)
      const area = await areaOf(store, request.target)
      return launchEditor(area.base, undefined, undefined, (await resolveInside(area, request.payload.path)).full)
    }
    case 'terminal.languages':
    case 'terminal.submitReview':
    case 'terminal.create':
    case 'terminal.rename':
    case 'terminal.list':
    case 'terminal.open':
    case 'terminal.write':
    case 'terminal.resize':
    case 'terminal.read':
    case 'terminal.cancelRead':
    case 'terminal.close': return terminal(store, request, owner)
    case 'worktree.diff': return checkoutDiff(store, request.target, request.payload.file, request.payload.staged)
    case 'files.resolveLink': return resolveFileLink(store,request)
    case 'data.query': return queryData(store,request)
    case 'files.list':
    case 'files.read':
    case 'files.readBinary':
    case 'files.create':
    case 'files.save': return activityFiles(store, request)
    case 'files.mkdir':
    case 'files.rename':
    case 'files.move':
    case 'files.duplicate':
    case 'files.copy':
    case 'files.trash':
    case 'files.reveal': return manageFiles(store, request)
    case 'files.revealPath':
      if(!desktop)throw appError('invalidAccess')
      return {path:await revealDirectory(store,request.target,request.payload.path)}
    case 'files.watch': return watchFiles(store, request)
    case 'base.guide': return guide(chatsFor(store),request)
    case 'base.read': case 'base.resolve': return conflictCommand(store,request)
    case 'base.preserve': case 'base.start': case 'base.pending': case 'base.resume': case 'base.finish': case 'base.abort': return integrationCommand(store,request)
    case 'base.preview': {const {path,reference}=baseTarget(store,request.target);return {...await previewBase(path,reference)}}
    case 'base.check': {const {path,reference}=baseTarget(store,request.target);return {...await checkBase(path,reference,request.payload.remote)}}
    case 'git.status': return checkoutGit(store,request)
    case 'git.stage':
    case 'git.unstage':
    case 'git.discard':
    case 'git.commit':
    case 'git.pull':
    case 'git.push': {
      const {path}=readyCheckout(store,request.target)
      return exclusive(path,async()=>{
        if(await pendingOperation(path))throw appError('baseInProgress')
        return checkoutGit(store,request)
      })
    }
    case 'github.pr': return pullRequest(store, request)
    case 'worktree.retry':
    case 'worktree.useLocal': return retryPreparation(store,request)
    case 'workspace.projects': return listWorkspaceProjects(store,request)
    case 'workspace.reorderProjects': return reorderProjects(store,request)
    case 'workspace.addProjects': return addProjects(store,request)
    case 'memory.read': return memoryState(store,request.target.workspaceId ?? '')
    case 'memory.generate': return generateMemory(chatsFor(store),request)
    case 'memory.approve':
    case 'memory.dismiss': {
      const result=decideMemory(store,request)
      await finishArchive(chatsFor(store),request.target.workspaceId!)
      return result
    }
    case 'archive.state': return archiveState(store,request.target.workspaceId ?? '') ?? {}
    case 'archive.preview': return archivePreview(store,request.target)
    case 'workspace.delete': return deleteWorkspace(store,request)
    case 'workspace.restore': return restoreWorkspace(store,request)
    case 'workspace.archive': return archiveWorkspace(chatsFor(store),request)
    case 'tabs.read':
    case 'tabs.save': return workspaceTabs(store, request)
    case 'workspace.rename': return renameWorkspace(store,request)
    case 'workspace.create': return createWorkspace(chatsFor(store),request)
    case 'workspace.list': return listWorkspaces(store)
    case 'workspace.verifyAccess': {
      if(!request.target.workspaceId) return {path:prepareWorkspaceRoot(),writable:true}
      const path=request.target.worktreeId ? readyCheckout(store,request.target).path :
        store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(request.target.workspaceId)?.path
      if(typeof path!=='string') throw appError('activityUnavailable')
      verifyDirectoryWrite(path)
      return {path,writable:true}
    }
    case 'workspace.preview': {
      if (typeof request.payload.title !== 'string') throw appError('invalidTitle')
      return {path: activityFolder(workspaceRoot(),request.payload.title)}
    }
    case 'catalog.list': return catalog(store)
    case 'project.branches': return cloneBranches(request.payload.path)
    case 'project.details': return projectDetails(request.payload.path,request.payload.reference)
    case 'project.pulls': return openPulls(request.payload.path)
    case 'project.fetch': return fetchBranches(request.payload.path,request.payload.reference)
    case 'project.pull': return pullBranch(request.payload.path,request.payload.reference)
    case 'project.editor': return launchEditor((await cloneRoot(request.payload.path)).path)
    case 'project.save': return saveProject(store, request)
    case 'project.remove': return removeProject(store, request)
    case 'navigation.select': return selectActivity(chatsFor(store).store,request)
    case 'navigation.read': return readNavigation(chatsFor(store).store)
    case 'handoff.confirm': case 'handoff.cancel': case 'handoff.check': return chatsFor(store).handoff(request)
    case 'handoff.preview': return chatsFor(store).preview(request)
    case 'handoff.prepare': return chatsFor(store).prepareHandoff(request)
    case 'session.selectProvider': return chatsFor(store).selectProvider(request)
    case 'session.create': return chatsFor(store).createSession(request)
    case 'session.decideTitle':
    case 'session.rename':
    case 'session.end':
    case 'session.resume': return chatsFor(store).changeSession(request)
    case 'chat.allowHistory': return chatsFor(store).allowHistory(request)
    case 'chat.reconnect': return chatsFor(store).reconnect(request.target)
    case 'chat.output': return chatsFor(store).output(request)
    case 'chat.attachment': chatsFor(store).session(request.target); return attachment(store, request)
    case 'chat.stop': return chatsFor(store).stop(request)
    case 'chat.respond': return chatsFor(store).respond(request)
    case 'chat.models': return chatsFor(store).models(request)
    case 'chat.configure': case 'chat.setEffort': return chatsFor(store).configure(request)
    case 'chat.commands': return chatsFor(store).commands(request)
    case 'chat.codexComposer': return chatsFor(store).codexComposer(request)
    case 'chat.setModel': return chatsFor(store).setModel(request)
    case 'session.setAccessMode': return chatsFor(store).setAccessMode(request)
    case 'chat.queue.remove':
    case 'chat.queue.edit':
    case 'chat.queue.resume':
    case 'chat.queue.sendNow': return chatsFor(store).queue(request)
    case 'chat.send': return chatsFor(store).send(request)
    case 'system.info':
      return { pid: process.pid, environmentId: store.environmentId, apiRevision: SERVICE_API_REVISION, build: runningBuild }
    case 'events.read':
      return { events: store.events(Number(request.payload.after ?? 0)) }
    default:
      throw appError('unknownCommand', request.action)
  }
}
