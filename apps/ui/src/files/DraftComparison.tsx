import {Component,lazy,Suspense,useState,useSyncExternalStore,type ReactNode} from 'react'
import {t} from '../settings/text'
import {Button,Dialog,DialogFooter,LoadingStatus} from '../ui'

const FileDiff=lazy(()=>import('../diff/FileDiff'))

class DiffBoundary extends Component<{children:ReactNode;fallback:ReactNode}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?this.props.fallback:this.props.children}
}

export function DraftComparison({path,disk,text,close,overwrite,changed}:{
  path:string;disk:string;text:string;close:()=>void;overwrite?:()=>void;changed?:boolean
}){
  const [narrow]=useState(()=>window.matchMedia('(max-width: 480px)'))
  const unified=useSyncExternalStore(listener=>{
    narrow.addEventListener('change',listener)
    return ()=>narrow.removeEventListener('change',listener)
  },()=>narrow.matches)
  const labels={original:t('diskVersion'),modified:t('draft')}
  return <Dialog label={t('compareDisk')} className="draft-comparison" onClose={close}>
    <h2>{t('compareDisk')}</h2>
    <div className="draft-sides"><h3>{unified&&'− '}{labels.original}</h3><h3>{unified&&'+ '}{labels.modified}</h3></div>
    <DiffBoundary fallback={<div className="draft-sides"><pre>{disk}</pre><pre>{text}</pre></div>}>
      <Suspense fallback={<LoadingStatus label={t('loadingEditor')}/>}>
        <FileDiff original={disk} modified={text} path={path} labels={labels} mode={unified?'unified':'split'} wrap/>
      </Suspense>
    </DiffBoundary>
    {changed&&<p role="status">{t('saveDiskChangedAgain')}</p>}
    <DialogFooter>
      <Button onClick={close}>{t('close')}</Button>
      {overwrite&&!changed&&<Button variant="danger" onClick={()=>{close();overwrite()}}>{t('overwriteDisk')}</Button>}
    </DialogFooter>
  </Dialog>
}
