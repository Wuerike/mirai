import { translate, type Locale, type TextKey, type UpdateAction, type UpdateSnapshot } from '@mirai/contracts'

type Button = { action:UpdateAction|'close'; label:string; disabled?:boolean }
type View = {
  installed:string; title:string; notice?:string; file?:string; buttons:Button[]
  progress?:string; percent?:number; hint?:string; warning?:string; error?:string
  verified?:boolean
}

const failureKeys = {
  integrity:'updateIntegrity', network:'updateNetwork', timeout:'updateTimeout', disk:'updateDisk', space:'updateSpace',
} as const
const preparationKeys = { save:'updateSaveError', service:'updateServiceError', helper:'updateHelperError' } as const
const resultKeys = {
  failed:'updateInstallError', denied:'updateDenied', interrupted:'updateInterrupted', mismatch:'updateMismatch',
  unavailable:'updateUnavailable', 'restart-required':'updateRestartRequired', timeout:'updateLaunchTimeout',
} as const

const checkFailureKeys = { certificate:'updateCheckCertificate', 'rate-limit':'updateCheckRateLimit',
  network:'updateCheckError', response:'updateCheckResponse' } as const

function availableAt(time:number,language:Locale){
  const date=new Date(time)
  return date.toDateString()===new Date().toDateString()?date.toLocaleTimeString(language,{timeStyle:'short'}):
    date.toLocaleString(language,{dateStyle:'short',timeStyle:'short'})
}
export function updateCheckError({checkFailure,retryAt}:Pick<UpdateSnapshot,'checkFailure'|'retryAt'>, language:Locale) {
  if (retryAt && retryAt>Date.now()) return translate(language,'updateRateLimit',availableAt(retryAt,language))
  return translate(language,checkFailureKeys[checkFailure ?? 'network'])
}

export function updateView(state:UpdateSnapshot, language:Locale):View {
  const t = (key:TextKey,...args:unknown[]) => translate(language,key,...args)
  const { offer, actions, downloadState, attempt, blockers, prepareError } = state
  const buttons:Button[] = []
  const view:View = { installed:t('updateInstalled',state.installed), title:t('updateTitle'), buttons }
  const close = (key:TextKey) => buttons.push({action:'close',label:t(key)})
  const retry = () => {
    if (actions.includes('retry')) buttons.push({action:'retry',label:t('tryAgain'),disabled:state.checkState==='checking'||!!state.retryAt&&state.retryAt>Date.now()})
  }
  if (attempt && attempt.result !== 'success') {
    view.title = t('updateIncomplete',attempt.version)
    view.error = t(resultKeys[attempt.result])
    if (offer && !state.deferred) view.notice = view.title
    retry()
    return view
  }
  if (!offer) return view

  const { version,size,platform,arch } = offer
  const mb = (bytes:number) => (bytes/1e6).toLocaleString(language,{maximumFractionDigits:1})
  const system = platform==='win32' ? 'Windows' : platform==='darwin' ? 'macOS' : 'Linux'
  const extension = platform==='win32' ? 'exe' : platform==='darwin' ? 'pkg' : 'deb'
  if (state.preparing) {
    view.title = view.notice = t('updatePreparing')
    view.hint = t('updateSaving')
  } else if (downloadState==='ready') {
    const { turns,terminals,unknown,otherClient } = blockers
    const blocked = !actions.includes('install')
    view.title = blocked ? t('updateWork') : t('updateReady',version)
    view.notice = blocked ? t('updateBlocked') : t('updateInstall')
    if (prepareError) view.error = t(preparationKeys[prepareError])
    if (blocked) {
      const issues = []
      if (turns) issues.push(t(turns===1?'updateAgent':'updateAgents',turns))
      if (terminals) issues.push(t(terminals===1?'updateTerminal':'updateTerminals',terminals))
      if (otherClient) issues.push(t('updateOtherClient'))
      if (unknown) issues.push(t('updateUnknown'))
      view.warning = new Intl.ListFormat(language).format(issues)
      if (turns || terminals) view.hint = t('updateWait')
      close('backToActivity')
    } else {
      view.verified = true
      view.hint = t('updateRestart') + (platform==='win32' ? '' : ' '+t('updatePermission'))
      close('updateLater')
    }
    buttons.push({action:'install',label:t('updateInstall'),disabled:blocked})
  } else if (downloadState==='downloading') {
    view.title = t('updateDownloading',version)
    view.percent = Math.floor(state.received * 100 / size)
    view.notice = t('updatePercent',view.percent)
    view.progress = t('updateProgress',mb(state.received),mb(size))
    view.hint = t('updateBackground')
    if (actions.includes('cancel')) buttons.push({action:'cancel',label:t('cancel')})
    close('updateHide')
  } else if (downloadState==='verifying') {
    view.title = view.notice = t('updateVerifying',version)
    close('updateHide')
  } else if (downloadState==='failed') {
    view.title = view.notice = t('updateFailed')
    view.error = state.retryAt && state.retryAt>Date.now() && state.failure==='network'
      ? t('updateRateLimit',availableAt(state.retryAt,language))
      : t(failureKeys[state.failure ?? 'disk'])
    retry()
  } else {
    view.title = t('updateAvailable',version)
    view.notice = t('updateNotice',version)
    const appImage = offer.appImage
    view.file = appImage ? 'Linux '+arch+' · .AppImage' : system+' '+arch+' · .'+extension+' · '+mb(size)+' MB'
    view.hint = t(appImage ? 'updateAppImageManual' : platform==='darwin' && !actions.includes('download') ? 'updateMacManual' : 'updateKeepWorking')
    if (actions.includes('notes')) buttons.push({action:'notes',label:t('updateNotes')})
    if (actions.includes('defer')) buttons.push({action:'defer',label:t('updateDefer')})
    if (actions.includes('download')) buttons.push({action:'download',label:t('updateDownload',mb(size))})
  }
  if (state.deferred && downloadState==='idle') view.notice = undefined
  return view
}
