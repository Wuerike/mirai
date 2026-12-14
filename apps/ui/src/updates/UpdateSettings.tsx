import { useState } from 'react'
import { Icon } from '../Icon'
import { locale } from '../settings/locale'
import { t } from '../settings/text'
import { UpdateDetails } from './UpdateDetails'
import { useUpdates } from './UpdateNotice'

export function UpdateSettings() {
  const state = useUpdates()
  const [hidden,setHidden] = useState<string>()
  const [failed,setFailed] = useState(false)
  if (!state) return <p className="field-hint">{t('updatePackaged')}</p>
  const { attempt,checkState,retryAt,offer,installed } = state
  const busy = checkState==='checking'
  const error = failed || checkState==='error'
  const status = busy ? t('updateChecking') : error
    ? retryAt && retryAt>Date.now() ? t('updateRateLimit',new Date(retryAt).toLocaleString(locale())) : t('updateCheckError')
    : checkState==='current' ? t('updateCurrent') : checkState==='unavailable' ? t('updateNoPackage') : undefined
  const details = offer || (attempt && attempt.result!=='success')
  async function check() {
    setFailed(false)
    setHidden(undefined)
    try { await window.mirai!.updates!.act('check') }
    catch { setFailed(true) }
  }
  return <section className="update-settings">
    <div className="update-summary">
      <div>
        <h2>{t('updateInstalled',installed)}</h2>
        <p className="field-hint">{t('updateAutomatic')}</p>
      </div>
      <button type="button" className="update-check" disabled={busy || state.preparing} onClick={check}>
        <Icon name="refresh"/>{t('updateManual')}
      </button>
    </div>
    {status && <p role={error ? 'alert' : 'status'}>{status}</p>}
    {attempt?.result==='success' && attempt.version===installed &&
      <p role="status" className="update-success"><Icon name="checkCircle"/>{t('updateSuccess',installed)}</p>}
    {details && (hidden && hidden===offer?.offerId ?
      <button type="button" onClick={()=>setHidden(undefined)}>{t('updateShow')}</button> :
      <UpdateDetails state={state} dismiss={()=>setHidden(offer?.offerId)}/>)}
  </section>
}
