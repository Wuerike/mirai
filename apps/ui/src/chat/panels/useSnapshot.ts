import { useCallback, useEffect, useRef, useState } from 'react'
import { appError,type Data } from '@mirai/contracts'
import { classify } from '../../tabs/tabRecovery'
import { errorText } from '../../ui/useAction'

export function useSnapshot<T extends Data>(load: () => Promise<T>, revision?: number, retain?:(cause:string)=>boolean) {
  const [value, setValue] = useState<T>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [failure,setFailure]=useState<string>()
  const generation = useRef(0)
  const refresh = useCallback(async () => {
    const id = ++generation.current
    setBusy(true)
    setError('')
    try {
      const result = await load()
      if (id === generation.current) {setValue(result);setFailure(undefined)}
    } catch (cause) {
      if (id === generation.current) {
        const code=classify(cause)
        if(retain&&!retain(code))setValue(undefined)
        setError(errorText(cause))
        setFailure(code)
      }
    } finally {
      if (id === generation.current) setBusy(false)
    }
  }, [load,retain])
  useEffect(() => {
    const timer = setTimeout(() => {void refresh()}, revision ? 150 : 0)
    return () => {clearTimeout(timer);generation.current++}
  }, [refresh, revision])
  async function inspect(check:(result:T)=>void){
    const id=generation.current
    const result=await load()
    if(generation.current!==id)throw appError('agentNativeCommandContextChanged')
    check(result)
    setValue(result)
    setFailure(undefined)
    return result
  }
  return {value, busy, error, cause:failure, refresh,inspect}
}
