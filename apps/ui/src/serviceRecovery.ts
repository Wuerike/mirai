import {ApplicationError, appError, isMessage, parseEvent, type DesktopApi, type Event, type TextKey} from '@mirai/contracts'
import type {ActionReport} from './tabs/tabRecovery'

const hints=new Map<string,TextKey>()
function group(hint:TextKey,...causes:string[]){
  for(const cause of causes)hints.set(cause,hint)
}
group('serviceCheckHint','serviceDisconnected','environmentUnavailable','connectionClosed','ECONNRESET','ETIMEDOUT','timedOutLocatingTheService','serviceExitedDuringStartup')
group('serviceOwnershipHint','databaseBelongsToAnotherEnvironment','targetBelongsToAnotherEnvironment','theServiceRespondedForADifferentEnvironment','incompatibleResponseTarget')
group('serviceUpgradeHint','incompatibleDatabaseVersion','incompatibleServiceVersion','thisServiceVersionRequiresANewerMirai','invalidCommandOrIncompatibleVersion','unknownCommand','unknownOperation')
group('serviceRestartHint','reopenMiraiToRestartTheServiceAndApply','theServiceChangedSinceConfirmationReopenMiraiAnd','theServiceHasNotAppliedTheUpdateYet')
group('serviceIdentityHint','serviceIdentificationUnavailable','invalidServiceProcess')
group('serviceHistoryHint','invalidCursor','invalidEvent','invalidEventPage','invalidEventSequenceOrEnvironment','invalidResponse','responseIncompatibleWithTheOperation')
group('serviceSubscriptionHint','unknownWindow','invalidSubscription','invalidAccess','invalidIpcOrigin')
group('serviceWaitHint','operationInProgress','operationKeyAlreadyUsedForADifferentRequest','resultAlreadyRecorded')
export function serviceHint(cause:string):TextKey{return hints.get(cause)??'serviceCheckHint'}

export function serviceFailure(error:unknown,previous?:ActionReport):ActionReport{
  const code=error instanceof ApplicationError?error.issue.code:error instanceof Error&&'code' in error?error.code:undefined
  const cause=typeof code==='string'&&hints.has(code)?code:'unknown'
  const operation='desktop.subscribe'
  return {operation,cause,intent:'service',outcome:'unavailable',
    attempts:[...previous?.attempts.slice(-9)??[],{operation,result:'failed'}]}
}

export type EnvironmentView={id:string;connected?:boolean;busy?:boolean;failure?:ActionReport;events:Event[];historyThrough?:number}

// Each subscription owns its cursor and cancellation flag, including callbacks
// already queued by the isolated preload when an environment is reconnected.
export function observeEnvironment(api:Pick<DesktopApi,'subscribe'>,id:string,after:number,
  publish:(events:Event[],failure?:unknown,history?:boolean)=>void){
  let active=true
  let stop:(()=>void)|undefined
  const timeout=setTimeout(()=>{if(active)publish([],appError('timedOutLocatingTheService'))},15000)
  function cancel(){
    clearTimeout(timeout)
    active=false
    stop?.()
    stop=undefined
  }
  try{
    stop=api.subscribe(id,after,update=>{
      if(!active)return
      clearTimeout(timeout)
      try{
        if(update?.environmentId!==id)throw appError('invalidEventSequenceOrEnvironment')
        if(typeof update.connected!=='boolean')throw appError('invalidResponse')
        if(!update.connected){
          publish([],isMessage(update.issue)?appError(update.issue.code):appError('serviceDisconnected'))
          return
        }
        if(!Array.isArray(update.events))throw appError('invalidEventPage')
        const events=update.events.map(parseEvent)
        let next=after
        for(const event of events){
          if(event.target.environmentId!==id||event.sequence<=next)throw appError('invalidEventSequenceOrEnvironment')
          next=event.sequence
        }
        after=next
        publish(events,undefined,update.history)
      }catch(error){
        cancel()
        publish([],error)
      }
    })
    if(!active)cancel()
  }catch(error){
    cancel()
    publish([],error??appError('invalidSubscription'))
  }
  return cancel
}
