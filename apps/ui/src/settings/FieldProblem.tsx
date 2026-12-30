import {Button,Notice} from '../ui'
import {t} from './text'
import type {FieldProblemKind} from './preferenceField'

export function FieldProblem({kind,title,restore,review,id}:{id?:string;kind:FieldProblemKind;title:string;restore:()=>void;review?:()=>void}){
 const message=kind==='size'?t('fontSizeHint'):kind==='family'?t('familyInputInvalid'):
   kind==='changed'?t('fontSettingChanged'):t('invalidPreference',title)
 return <div className="preference-invalid" data-kind={kind}>
  <Notice tone="warn" actions={<>
    <Button size="sm" data-revert-preference onClick={restore}>{t(kind==='changed'?'fontUseCurrent':'fontRestorePrevious')}</Button>
    {kind==='changed'&&review&&<Button size="sm" data-review-preference onClick={review}>{t('fontReviewEdit')}</Button>}
  </>}>
   <span id={id} role="alert">{message}</span>
  </Notice>
  </div>
}
