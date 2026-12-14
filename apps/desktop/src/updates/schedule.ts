import { type CheckResult, systemClock } from './check.ts'

const interval = 6 * 60 * 60 * 1000

export function schedule({ packaged, run, clock = systemClock }: {
  packaged:boolean
  run:() => Promise<CheckResult>
  clock?:typeof systemClock
}) {
  const opened = clock.now()
  let next = opened
  let cancel: (() => void) | undefined
  let stopped = false
  let pending: Promise<CheckResult> | undefined

  function check() {
    pending ??= run().finally(() => { pending = undefined })
    return pending
  }

  function resume() {
    if (!packaged || stopped) return
    cancel?.()
    const now = clock.now()
    if (now >= next) {
      next = opened + (Math.floor((now - opened) / interval) + 1) * interval
      void check()
    }
    cancel = clock.after(resume, next - now)
  }

  resume()
  return { check, resume, stop() { stopped = true; cancel?.() } }
}
