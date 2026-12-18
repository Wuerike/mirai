import {useRetryDeadline} from './useRetryDeadline'
import { useState } from 'react'
import { Icon } from '../Icon'
import { locale } from '../settings/locale'
import { t } from '../settings/text'
import {SettingsGroup,SettingsRow} from '../settings/SettingsRow'
import { updateCheckError } from './model'
import { UpdateDetails } from './UpdateDetails'
import { useUpdates } from './UpdateNotice'

export function UpdateSettings() {
  const state = useUpdates()
  const [hidden,setHidden] = useState<string>()
  const [failed,setFailed] = useState(false)
  const limited=useRetryDeadline(state?.retryAt)
  if (!state) return <p className="field-hint">{t('updatePackaged')}</p>
  const { attempt,checkState,offer,installed } = state
  const busy = checkState==='checking'
  const error = failed || checkState==='error'
  const status = busy ? t('updateChecking') : error
    ? updateCheckError(state,locale())
    : checkState==='current' ? t('updateCurrent') : checkState==='unavailable' ? t('updateNoPackage') : undefined
  const details = offer || (attempt && attempt.result!=='success')
  async function check() {
    setFailed(false)
    setHidden(undefined)
    try { await window.mirai!.updates!.act('check') }
    catch { setFailed(true) }
  }
  return <section className="update-settings" id="update-settings" tabIndex={-1} aria-label={t('updateTitle')}>
    <SettingsGroup title={t('updateTitle')}>
      <SettingsRow title={t('updateInstalled',installed)} description={t('updateAutomatic')}>
        <button type="button" className="update-check" disabled={limited || busy || state.preparing} onClick={check}>
          <Icon name="refresh"/>{t('updateManual')}
        </button>
      </SettingsRow>
    </SettingsGroup>
    {status && <p role={error ? 'alert' : 'status'}>{status}</p>}
    {attempt?.result==='success' && attempt.version===installed &&
      <p role="status" className="update-success"><Icon name="checkCircle"/>{t('updateSuccess',installed)}</p>}
    {details && (hidden && hidden===offer?.offerId ?
      <button type="button" data-show-offer onClick={()=>setHidden(undefined)}>{t('updateShow')}</button> :
      <UpdateDetails state={state} dismiss={()=>setHidden(offer?.offerId)}/>)}
  </section>
}
