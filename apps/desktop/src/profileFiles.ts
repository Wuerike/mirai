import {randomUUID} from 'node:crypto'
import {readFile,rename,rm,writeFile} from 'node:fs/promises'

export async function readProfileFile(path:string){
 try{return await readFile(path,'utf8')}catch(e){
  if((e as NodeJS.ErrnoException).code==='ENOENT')return null
  throw e
 }
}
export async function replaceProfileFile(path:string,expected:string|null,text:string){
 const temp=path+'.'+randomUUID()+'.tmp'
 try{
  await writeFile(temp,text,{flag:'wx',mode:0o600})
  if(await readProfileFile(path)!==expected)throw Error('Profile revision changed')
  await rename(temp,path)
 }finally{await rm(temp,{force:true})}
}
