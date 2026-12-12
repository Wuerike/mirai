import { ApplicationError, formatMessage } from '@mirai/contracts'
import { locale } from '../settings/locale'
import { useCallback, useState } from 'react'

/** The message of a failure as people read it, without the "Error: " the IPC bridge adds. */
export function errorText(err:unknown) {
  if (err instanceof ApplicationError) return formatMessage(err.issue, locale())
  return (err instanceof Error ? err.message : String(err)).replace(/^(?:Error: )+/,'')
}

/** Runs one asynchronous action at a time and keeps its failure as text. */
export function useAction() {
  const [busy,setBusy]=useState(false)
  const [failure,setError]=useState<unknown>('')
  const run=useCallback(async <T,>(action:()=>Promise<T>):Promise<T|undefined>=>{
    setBusy(true);setError('')
    try { return await action() }
    catch(err) { setError(err); return undefined }
    finally { setBusy(false) }
  },[])
  return {busy,error:errorText(failure),setError,run}
}
