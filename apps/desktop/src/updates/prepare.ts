import type { UpdateSnapshot } from '@mirai/contracts'
import type { Gateway } from '../gateway.ts'

type Window = {
  isEnabled:() => boolean
  setEnabled:(on:boolean) => void
  isDestroyed:() => boolean
  webContents:{getURL:() => string;executeJavaScript:(code:string) => Promise<unknown>}
}
type Helper = { authorize:() => Promise<void>; cancel:() => Promise<void> }
type Preparation = {
  origin:string
  windows:() => Window[]
  reserve:Gateway['reserveUpdate']
  launch:(servicePid:number) => Promise<Helper>
  quit:() => void
}

export async function prepareInstall(options:Preparation):Promise<UpdateSnapshot['prepareError']> {
  const windows = [...options.windows()]
  const enabled = windows.filter(window => !window.isDestroyed() && window.isEnabled())
  function unchanged() {
    const current = options.windows()
    return windows.length > 0 && current.length === windows.length && windows.every(window =>
      current.includes(window) && !window.isDestroyed() && window.webContents.getURL() === options.origin)
  }
  let stage:UpdateSnapshot['prepareError'] = 'save'
  let reservation:Awaited<ReturnType<Preparation['reserve']>>|undefined
  let helper:Helper|undefined
  try {
    if (!unchanged()) return 'save'
    for (const window of enabled) window.setEnabled(false)
    const saved = await Promise.allSettled(windows.map(window =>
      window.webContents.executeJavaScript('window.miraiFlushEdits(true)')))
    if (saved.some(result => result.status === 'rejected') || !unchanged()) throw Error('Window unavailable')
    stage = 'service'
    reservation = await options.reserve()
    stage = 'helper'
    helper = await options.launch(reservation.pid)
    stage = 'save'
    if (!unchanged()) throw Error('Window changed')
    stage = 'service'
    await reservation.commit()
    stage = 'helper'
    await helper.authorize()
    options.quit()
    return undefined
  } catch {
    try { await helper?.cancel() } catch { /* Without authorization the helper must exit. */ }
    try { await reservation?.cancel() } finally {
      for (const window of enabled) if (!window.isDestroyed()) window.setEnabled(true)
    }
    return stage
  }
}
