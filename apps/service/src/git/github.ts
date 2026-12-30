import {appError,ApplicationError,githubRepository,isRecord} from "@mirai/contracts"
import { runTool } from '../environment/process'
import type { Command } from '@mirai/contracts'
import { nativeTools } from '../environment/native'
import { readyCheckout } from '../files/files'
import { webUrl } from '../projects/catalog'
import type { Store } from '../storage/database'
import {git,originVersion} from './actions'

async function gh(cwd: string, args: string[]) {
  try {
    const {stdout} = await runTool(nativeTools().gh, args, { cwd, timeout: 30_000, maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, GH_PROMPT_DISABLED: '1' } })
    return stdout
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw appError('installTheGithubCliGhToSeePull')
    const stderr = (error as {stderr?:string}).stderr ?? ''
    if((error as {code?:number}).code===4||/gh auth login|not logged (?:in|into)|bad credentials|HTTP 401/i.test(stderr))throw appError('githubSignIn')
    if(/rate limit|HTTP 429/i.test(stderr))throw appError('githubRateLimit')
    if(/HTTP (403|404)|repository not found|resource not accessible|could not resolve to a repository/i.test(stderr))throw appError('projectPullsDenied')
    if(args[0]==='pr'&&/no pull requests? found/i.test(stderr))return null
    throw appError('pullsUnavailable','')
  }
}

interface RawCheck { __typename?: string; name?: string; context?: string; status?: string; conclusion?: string; state?: string
  detailsUrl?: string; targetUrl?: string; startedAt?: string; completedAt?: string }
function time(value:unknown){
  if(value==null||value==='')return undefined
  if(typeof value!=='string')throw appError('invalidResponse')
  const stamp=Date.parse(value)
  if(!Number.isFinite(stamp))throw appError('invalidResponse')
  return stamp
}

function safeLink(value:unknown){
  if(typeof value!=='string')return null
  try{
    const link=new URL(value)
    if(link.protocol==='https:'&&!link.username&&!link.password)return link.href
  }catch{/* A check without a usable web address still has a result. */}
  return null
}

async function location(path:string){
  const remotes=await git(path,['remote'])
  if(!remotes.trim().split(/\s+/).includes('origin'))throw appError('githubOriginMissing')
  const remote=webUrl((await git(path,['remote','get-url','origin'])).trim())
  if(!remote||!githubRepository(remote.url))throw appError('theOriginRemoteIsNotOnGithub')
  const [url,branch]=await Promise.all([git(path,['config','--get-all','remote.origin.url']),git(path,['branch','--show-current'])])
  return {repository:remote.url.slice('https://github.com/'.length),originVersion:originVersion(url.split('\n')[0]),branch:branch.trim()||null}
}

function parse(raw:string|null):unknown{
  try{return JSON.parse(raw??'')}catch{throw appError('invalidResponse')}
}

function checkList(value:unknown){
  if(!Array.isArray(value))throw appError('invalidResponse')
  return value.map((c:RawCheck)=>{
    const name=c?.name??c?.context
    if(typeof name!=='string'||!name.trim()||typeof (c.status??c.state)!=='string'||
      c.conclusion!=null&&typeof c.conclusion!=='string')throw appError('invalidResponse')
    return {name,status:c.status||null,conclusion:c.conclusion||c.state||null,url:safeLink(c.detailsUrl??c.targetUrl),
      startedAt:time(c.startedAt),completedAt:time(c.completedAt)}
  })
}

async function discussion(path:string,route:string,kind:'comment'|'review'){
  const raw=await gh(path,['api','--paginate','--slurp',route])
  const pages=parse(raw)
  if(!Array.isArray(pages))throw appError('invalidResponse')
  const rows=pages.every(Array.isArray)?pages.flat():pages
  return rows.map((c:unknown)=>{
    if(!isRecord(c)||c.body!=null&&typeof c.body!=='string'||c.user!=null&&(!isRecord(c.user)||typeof c.user.login!=='string')||
       c.state!=null&&typeof c.state!=='string')throw appError('invalidResponse')
    return {kind,body:c.body??'',author:String(c.user?.login??'—'),bot:c.user?.type==='Bot',url:safeLink(c.html_url),
      ...kind==='review'?{state:c.state,at:time(c.submitted_at)}:{at:time(c.created_at)}}
  })
}

export async function pullRequest(store:Store,{target,payload}:Command){
  const {path}=readyCheckout(store,target)
  const current=await location(path)
  const {repository:repo,branch}=current
  const inspect=payload.inspectChecks===true
  const context=inspect?current:{branch}
  const empty={...context,pr:null,checks:[],comments:[]}
  if(!branch)return empty
  const verify=async()=>{
    const latest=await location(path)
    if(latest.originVersion!==current.originVersion||latest.repository!==repo||latest.branch!==branch)throw appError('treeItemChanged')
  }
  const raw=await gh(path,['pr','view','-R',repo,'--json','number,title,state,isDraft,url,updatedAt,statusCheckRollup,headRefName','--',branch])
  if(raw===null){await verify();return empty}
  const pr=parse(raw)
  if(!isRecord(pr)||typeof pr.number!=='number'||!Number.isSafeInteger(pr.number)||pr.number<1||
    typeof pr.title!=='string'||!pr.title.trim()||typeof pr.isDraft!=='boolean'||typeof pr.state!=='string'||
    !['OPEN','MERGED','CLOSED'].includes(pr.state)||typeof pr.updatedAt!=='string'||!time(pr.updatedAt)||
    typeof pr.url!=='string'||pr.url.toLowerCase()!=='https://github.com/'+repo.toLowerCase()+'/pull/'+pr.number||
    inspect&&pr.headRefName!==branch)throw appError('invalidResponse')
  const results=await Promise.allSettled([
    Promise.resolve().then(()=>checkList(pr.statusCheckRollup)),
    discussion(path,'repos/'+repo+'/issues/'+pr.number+'/comments','comment'),
    discussion(path,'repos/'+repo+'/pulls/'+pr.number+'/reviews','review'),
  ])
  await verify()
  const missing:string[]=[]
  let issue:ApplicationError["issue"]|undefined
  for(const [i,result] of results.entries()){
    if(result.status!=='rejected')continue
    const error=result.reason instanceof ApplicationError?result.reason:appError('invalidResponse')
    if(!inspect||['githubSignIn','projectPullsDenied','installTheGithubCliGhToSeePull'].includes(error.issue.code))throw error
    issue??=error.issue
    missing.push(['checks','comments','reviews'][i])
  }
  const [checks,comments,reviews]=results
  return {...context,pr:{number:pr.number,title:pr.title,state:pr.state,draft:pr.isDraft,url:pr.url,updatedAt:time(pr.updatedAt)},
    checks:checks.status==='fulfilled'?checks.value:[],...issue?{missing,issue}:{},
    comments:[...comments.status==='fulfilled'?comments.value:[],...reviews.status==='fulfilled'?reviews.value:[]]
      .sort((a,b)=>(a.at??0)-(b.at??0))}
}
