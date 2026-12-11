import { useCallback, useState } from 'react'

/** The message of a failure as people read it, without the "Error: " the IPC bridge adds. */
export function errorText(err:unknown) {
  return (err instanceof Error ? err.message : String(err)).replace(/^(?:Error: )+/,'')
}

/** Runs one asynchronous action at a time and keeps its failure as text. */
export function useAction() {
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const run=useCallback(async <T,>(action:()=>Promise<T>):Promise<T|undefined>=>{
    setBusy(true);setError('')
    try { return await action() }
    catch(err) { setError(errorText(err)); return undefined }
    finally { setBusy(false) }
  },[])
  return {busy,error,setError,run}
}
