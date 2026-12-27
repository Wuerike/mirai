import { useCallback, useEffect, useRef, useState } from 'react'
import type { Data } from '@mirai/contracts'
import { errorText } from '../../ui/useAction'

export function useSnapshot<T extends Data>(load: () => Promise<T>, revision?: number) {
  const [value, setValue] = useState<T>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const generation = useRef(0)
  const refresh = useCallback(async () => {
    const id = ++generation.current
    setBusy(true)
    setError('')
    try {
      const result = await load()
      if (id === generation.current) setValue(result)
    } catch (cause) {
      if (id === generation.current) setError(errorText(cause))
    } finally {
      if (id === generation.current) setBusy(false)
    }
  }, [load])
  useEffect(() => {
    const timer = setTimeout(() => {void refresh()}, revision ? 150 : 0)
    return () => {clearTimeout(timer);generation.current++}
  }, [refresh, revision])
  return {value, busy, error, refresh}
}
