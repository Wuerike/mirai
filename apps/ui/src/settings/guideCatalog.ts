import {folderIssue,guideProjects} from '../projects/guideFolders'
import {invoke} from '../projects/request'
import type {ActionReport} from '../tabs/tabRecovery'

export async function readGuideProjects(environmentId:string,expected?:readonly string[]){
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    const reply=await Promise.race([invoke(environmentId,'catalog.list'),new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Object.assign(Error(),{code:'ETIMEDOUT'})),15000)
    })])
    return guideProjects(reply.projects,environmentId,expected)
  }finally{clearTimeout(timer)}
}

export function guideCatalogFailure(error:unknown,previous?:ActionReport):ActionReport{
  return folderIssue('catalog.list',error,previous)
}
