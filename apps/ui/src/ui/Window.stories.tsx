import {ServiceRecoveryNotice} from '../ServiceRecoveryNotice'
import {startupFailure} from '../startup'
import {Home, StartupOffline} from '../Home'
import {reportWindow, clearWindowIssue} from '../windowRecovery'
import {WindowTitleBar} from '../WindowTitleBar'
import {useEffect, useState} from 'react'
import {RecoveryLayer, Button} from './index'
import {locale} from '../settings/locale'
import {t} from '../settings/text'

export default {title:'Composições'}

export function RecuperacaoDaJanela(){
  const [navigation,toggle]=useState(true)
  const [explorer,show]=useState(false)
  useEffect(()=>()=>{clearWindowIssue('navigation.width');clearWindowIssue('explorer.width')},[])
  function fail(side:'navigation.width'|'explorer.width'){
    reportWindow(side,new Error(),()=>{})
  }
  return <div style={{height:400}}>
    <WindowTitleBar navigationVisible={navigation} toggleNavigation={()=>toggle(!navigation)}
      explorerVisible={explorer} toggleExplorer={()=>show(!explorer)} resetLayout={()=>{toggle(true);show(true)}}/>
    <div className="stack">
      <Button onClick={()=>fail('navigation.width')}>{locale()==='en'?'Simulate left sidebar failure':'Simular falha na lateral esquerda'}</Button>
      <Button onClick={()=>fail('explorer.width')}>{locale()==='en'?'Simulate right sidebar failure':'Simular falha na lateral direita'}</Button>
    </div>
  </div>
}

export function RecuperacaoDoInicio(){
  const [state,change]=useState<'offline'|'checking'|'ready'>('offline')
  useEffect(()=>{
    if(state!=='checking')return
    const timer=setTimeout(()=>change('ready'),600)
    return ()=>clearTimeout(timer)
  },[state])
  return <main style={{height:500}}>
    {state==='ready'?<Home onActivity={()=>change('offline')} onProjects={()=>change('offline')}/>:
      <StartupOffline issue={startupFailure('desktop.environments',new Error())} retry={()=>change('checking')} busy={state==='checking'}/>}
  </main>
}

export function RecuperacaoDoServico(){
  const [other,showOther]=useState(false)
  const [state,change]=useState<'offline'|'checking'|'ready'>('offline')
  useEffect(()=>{
    if(state!=='checking')return
    const timer=setTimeout(()=>change('ready'),600)
    return ()=>clearTimeout(timer)
  },[state])
  return <main style={{height:"min(500px, 88dvh)",position:"relative"}}><RecoveryLayer>
    <Home onActivity={()=>change('offline')} onProjects={()=>showOther(true)}/>
    {state!=='ready'&&<ServiceRecoveryNotice current environment={t('environmentLocal')} issue={{intent:'service',operation:'desktop.subscribe',outcome:'unavailable',
        cause:'incompatibleServiceVersion',attempts:[{operation:'desktop.subscribe',result:'failed'}]}}
        retry={()=>change('checking')} busy={state==='checking'}/>}
    {other&&<ServiceRecoveryNotice environment="Build" issue={{intent:'service',operation:'desktop.subscribe',outcome:'unavailable',
        cause:'serviceDisconnected',attempts:[{operation:'desktop.subscribe',result:'failed'}]}}
        retry={()=>showOther(false)}/>}
  </RecoveryLayer></main>
}
