import {appError,type Command} from '@mirai/contracts'
import {execFile} from 'node:child_process'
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
  await selected()
  // The empty old value requires a missing branch, even across service processes.
  await git('update-ref','--no-deref','refs/heads/'+repo.current,commit,'')
    .catch(()=>{throw appError('initialCommitFailed')})
  return {commit}
}
