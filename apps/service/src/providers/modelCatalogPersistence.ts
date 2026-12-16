import {randomUUID} from 'node:crypto'
import {open,rename,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {effortLevels} from '@mirai/contracts'
import {z} from 'zod'

const filename='model-catalog.json'
const version=1
export const modelCatalogLimit=64
const maxBytes=8*1024*1024

const timestamp=z.number().int().nonnegative()
const storedCatalog=z.object({
  scope:z.string().min(1).max(128),
  confirmedAt:timestamp,
  models:z.array(z.object({value:z.string(),displayName:z.string(),description:z.string(),legacy:z.boolean().optional()})),
  efforts:z.array(z.object({model:z.string(),confirmedAt:timestamp,
    levels:z.array(z.enum(effortLevels)),defaultEffort:z.enum(effortLevels).optional()})),
})
const envelope=z.object({version:z.literal(version),entries:z.array(z.unknown()).max(modelCatalogLimit)})

export type StoredModelCatalog=z.infer<typeof storedCatalog>

export async function readModelCatalog(directory:string):Promise<StoredModelCatalog[]> {
  try{
    const file=await open(join(directory,filename),'r')
    try{
      const info=await file.stat()
      if(!info.isFile()||info.size>maxBytes)return []
      const contents=await file.readFile()
      if(contents.length>maxBytes)return []
      const decoded=envelope.safeParse(JSON.parse(contents.toString('utf8')))
      if(!decoded.success)return []
      return decoded.data.entries.flatMap(item=>{
        const parsed=storedCatalog.safeParse(item)
        return parsed.success?[parsed.data]:[]
      })
    }finally{await file.close()}
  }catch{return []}
}

/** Entries are ordered from least to most recently used by the service. */
export async function writeModelCatalog(directory:string,entries:readonly StoredModelCatalog[]):Promise<void> {
  const contents=JSON.stringify({version,entries:entries.slice(-modelCatalogLimit).map(entry=>storedCatalog.parse(entry))})
  if(Buffer.byteLength(contents)>maxBytes)return
  const temporary=join(directory,`${filename}.${randomUUID()}.tmp`)
  try{
    await writeFile(temporary,contents,{mode:0o600,flag:'wx'})
    await rename(temporary,join(directory,filename))
  }finally{await unlink(temporary).catch(()=>{})}
}
