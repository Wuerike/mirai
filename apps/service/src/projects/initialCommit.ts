import {appError,type Command} from '@mirai/contracts'
import {execFile,spawn} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {promisify} from 'node:util'
import {nativeTools} from '../environment/native'
import {cloneBranches,readGit} from './catalog'

const exec=promisify(execFile)

async function emptyTree(path:string){
  // An empty stdin creates the empty tree in the repository's object format.
  // The user's index may already contain files, even before the first commit.
  const process=exec(nativeTools().git,['-C',path,'mktree'],{windowsHide:true,timeout:30_000})
  process.child.stdin?.end()
  return (await process).stdout.trim()
}

export async function initialCommit(request:Command){
  const {path,initialSelection}=request.payload
  async function selected(){
    const repo=await cloneBranches(path)
    if(repo.path!==path||!('initialSelection' in repo)||repo.initialSelection!==initialSelection)
      throw appError('invalidProject')
    return repo
  }
  const repo=await selected()
  const git=(...args:string[])=>readGit(repo.path,...args)
  try{
    await git('var','GIT_AUTHOR_IDENT')
    await git('var','GIT_COMMITTER_IDENT')
  }catch{throw appError('initialCommitIdentity')}

  const commit=await emptyTree(repo.path).then(tree=>git('commit-tree',tree,'-m','init mirai'))
    .catch(()=>{throw appError('initialCommitFailed')})
  // Prepare locks the missing branch and its associated HEAD. Check the selection
  // under that lock: HEAD may have switched while we were creating the objects.
  const update=spawn(nativeTools().git,['-C',repo.path,'update-ref','--no-deref','--stdin','-z'],
    {stdio:['pipe','pipe','ignore'],windowsHide:true,timeout:30_000})
  const finished=once(update,'close').then(([code])=>code===0,()=>false)
  const replies=createInterface({input:update.stdout})
  update.stdin.on('error',()=>update.kill())
  update.stdin.write(`start\0create refs/heads/${repo.current}\0${commit}\0prepare\0`)
  let confirmed=false
  for await(const reply of replies){
    if(reply==='prepare: ok'){
      try{await selected()}
      catch(error){
        update.stdin.end('abort\0')
        await finished
        throw error
      }
      update.stdin.end('commit\0')
    }
    if(reply==='commit: ok')confirmed=true
  }
  if(!await finished||!confirmed)throw appError('initialCommitFailed')
  return {commit}
}
