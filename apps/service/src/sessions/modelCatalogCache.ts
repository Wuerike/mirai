import type {ChatProvider} from '../providers/provider'
import {modelCatalogRefreshMs,type ChatModel} from '@mirai/contracts'
import {modelCatalogLimit,readModelCatalog,writeModelCatalog,type StoredModelCatalog} from '../providers/modelCatalogPersistence'

export type CatalogContext={key:string;revision:string;persistent:boolean;current:()=>boolean}
type Entry={catalog:StoredModelCatalog;revision?:string;persistent:boolean}
type RefreshOptions={force?:boolean;background?:boolean}
type CatalogProbe=(signal:AbortSignal)=>Promise<readonly ChatModel[]>
type EffortObservation=StoredModelCatalog['efforts'][number]
type EffortProbe=(signal:AbortSignal,model:string)=>Promise<Pick<EffortObservation,'levels'|'defaultEffort'>>

export function catalogFresh(confirmedAt:number|undefined,now=Date.now()) {
  return confirmedAt!==undefined&&now>=confirmedAt&&now-confirmedAt<modelCatalogRefreshMs
}

export class ModelCatalogCache {
  private readonly entries=new Map<string,Entry>()
  private readonly listings=new Map<string,Promise<StoredModelCatalog|undefined>>()
  private readonly effortRequests=new Map<string,Promise<EffortObservation|undefined>>()
  private readonly lifetime=new AbortController()
  private readonly loaded:Promise<void>
  private saving=Promise.resolve()
  private dirty=false
  private backgroundTail=Promise.resolve()
  private readonly queued=new Map<string,Promise<StoredModelCatalog|undefined>>()

  private idle?:{scope:CatalogContext;app:ChatProvider;timer:NodeJS.Timeout}
  private closing=new Set<Promise<void>>()

  // Only one idle, isolated probe per service. A borrower owns it exclusively:
  // concurrent model switches must never change each other's effort options.
  takeProbe(scope:CatalogContext){
    const idle=this.idle
    if(!idle||!scope.current()||!idle.scope.current()||idle.scope.key!==scope.key||idle.scope.revision!==scope.revision)return
    clearTimeout(idle.timer)
    this.idle=undefined
    return idle.app
  }

  keepProbe(scope:CatalogContext,app:ChatProvider){
    if(!app.reusableCatalogProbe||!scope.current()||this.signal.aborted)return false
    this.discardProbe()
    const timer=setTimeout(()=>this.discardProbe(),20_000).unref()
    this.idle={scope,app,timer}
    return true
  }

  private discardProbe(){
    if(!this.idle)return
    const {timer,app}=this.idle
    this.idle=undefined
    clearTimeout(timer)
    const closing=Promise.resolve().then(()=>app.close()).catch(()=>{}).finally(()=>this.closing.delete(closing))
    this.closing.add(closing)
  }

  constructor(private readonly directory:string,private readonly now=Date.now){
    this.loaded=readModelCatalog(directory).then(entries=>{
      for(const catalog of entries)this.entries.set(catalog.scope,{catalog,persistent:true})
    })
  }

  get signal(){return this.lifetime.signal}

  listing(scope:CatalogContext){return this.listings.get(JSON.stringify([scope.key,scope.revision]))}
  effortRequest(scope:CatalogContext,model:string){return this.effortRequests.get(JSON.stringify([scope.key,scope.revision,model]))}

  async snapshot(scope:CatalogContext){
    await this.loaded
    if(!scope.current()||this.lifetime.signal.aborted)return undefined
    const entry=this.entries.get(scope.key)
    if(!entry)return undefined
    if(entry.revision===undefined ? !scope.persistent : entry.revision!==scope.revision)return undefined
    entry.revision=scope.revision
    this.entries.delete(scope.key)
    this.entries.set(scope.key,entry)
    return entry.catalog
  }

  async refresh(scope:CatalogContext,probe:CatalogProbe,{force,background}:RefreshOptions={}):Promise<StoredModelCatalog|undefined> {
    const before=await this.snapshot(scope)
    if(!scope.current()||this.lifetime.signal.aborted)return undefined
    const jobKey=JSON.stringify([scope.key,scope.revision])
    const active=this.listings.get(jobKey)
    if(active)return active
    if(!force&&catalogFresh(before?.confirmedAt,this.now()))return before
    if(background){
      const waiting=this.queued.get(jobKey)
      if(waiting)return waiting
      const job=this.backgroundTail.then(()=>this.refresh(scope,probe,{force})).finally(()=>this.queued.delete(jobKey))
      this.queued.set(jobKey,job)
      this.backgroundTail=job.then(()=>{},()=>{})
      return job
    }
    const job=this.observe(scope,probe).finally(()=>this.listings.delete(jobKey))
    this.listings.set(jobKey,job)
    return job
  }

  async refreshEffort(scope:CatalogContext,model:string,probe:EffortProbe,force=false){
    const before=await this.snapshot(scope)
    if(!before?.models.some(row=>row.value===model))return undefined
    const key=JSON.stringify([scope.key,scope.revision,model])
    const active=this.effortRequests.get(key)
    if(active)return active
    const known=before.efforts.find(row=>row.model===model)
    if(!force&&catalogFresh(known?.confirmedAt,this.now()))return known
    const job=this.observeEffort(scope,model,probe).finally(()=>this.effortRequests.delete(key))
    this.effortRequests.set(key,job)
    return job
  }

  private async observeEffort(scope:CatalogContext,model:string,probe:EffortProbe){
    const observed=await probe(this.lifetime.signal,model)
    const latest=await this.snapshot(scope)
    if(!latest?.models.some(row=>row.value===model))return undefined
    const effort={model,confirmedAt:this.now(),...observed}
    this.update(scope,{...latest,efforts:[...latest.efforts.filter(row=>row.model!==model),effort]})
    return effort
  }

  private async observe(scope:CatalogContext,probe:CatalogProbe){
    const models=await probe(this.lifetime.signal)
    const previous=await this.snapshot(scope)
    if(!scope.current()||this.lifetime.signal.aborted)return undefined
    const confirmedAt=this.now()
    const efforts=new Map(previous?.efforts.map(entry=>[entry.model,entry]))
    for(const row of models)if(row.efforts!==undefined)efforts.set(row.value,{
      model:row.value,confirmedAt,levels:[...row.efforts],defaultEffort:row.defaultEffort,
    })
    const catalog={scope:scope.key,confirmedAt,
      models:models.map(({value,displayName,description,legacy})=>({value,displayName,description,...legacy?{legacy}:{}})),
      efforts:models.flatMap(row=>{const effort=efforts.get(row.value);return effort?[effort]:[]}),
    }
    this.update(scope,catalog)
    return catalog
  }

  private update(scope:CatalogContext,catalog:StoredModelCatalog){
    this.entries.delete(scope.key)
    this.entries.set(scope.key,{catalog,revision:scope.revision,persistent:scope.persistent})
    if(this.entries.size>modelCatalogLimit){
      const oldest=this.entries.keys().next().value
      if(oldest!==undefined)this.entries.delete(oldest)
    }
    if(scope.persistent&&!this.dirty){
      this.dirty=true
      this.saving=this.saving.then(async()=>{
        this.dirty=false
        const records=[...this.entries.values()].filter(entry=>entry.persistent).map(entry=>entry.catalog)
        await writeModelCatalog(this.directory,records)
      }).catch(()=>{})
    }
  }

  async close(){
    this.lifetime.abort()
    this.discardProbe()
    await Promise.allSettled([...this.closing,...this.listings.values(),...this.effortRequests.values()])
    await this.backgroundTail
    await this.saving
  }
}
