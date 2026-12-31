import {ProjectCatalogIssue} from './ProjectCatalogIssue'
import {ProjectRemovalIssue} from './ProjectRemoval'
import {ProjectPullsIssue} from './ProjectPulls'
import {ProjectSyncIssue} from './ProjectSyncIssue'
import {ProjectDetailIssue} from './ProjectDetailIssue'
import {BranchPicker} from './BranchPicker'
import {ProjectBranchIssue} from './ProjectReference'
import {GuideFolderIssue} from './GuideFolderForm'
import {useState} from 'react'
import {t} from '../settings/text'

export default {title:'Composições'}

export function RecuperacaoDoCatalogo(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:640}}>
    <h2>{t('projects')}</h2>
    {!ready&&<ProjectCatalogIssue stage="stale" issue={{intent:'projectCatalog',operation:'catalog.list',
      outcome:'unavailable',cause:'EACCES',attempts:[{operation:'catalog.list',result:'failed'}]}}
      retry={()=>setReady(true)}/>}
    <ul><li>Portal</li>{ready&&<li data-reloaded>API</li>}</ul>
  </section>
}

export function RecuperacaoDePastas(){
  const [saved,setSaved]=useState(false)
  return <section style={{maxWidth:540}}>
    <h2>Portal</h2>
    {saved?<p data-confirmed role="status">{t('registeredCount',1)}</p>:
      <GuideFolderIssue issue={{intent:'projectFolder',operation:'project.save',
        outcome:'unknown',cause:'serviceDisconnected',attempts:[{operation:'project.save',result:'failed'},{operation:'catalog.list',result:'failed'}]}}
        retry={()=>setSaved(true)}/>}
  </section>
}

export function RecuperacaoDoClone(){
  const [ready,setReady]=useState(false)
  const [reference,select]=useState('')
  return <section style={{maxWidth:540}}>
    <h2>Portal</h2>
    {ready?<div data-ready><BranchPicker name="Portal" branches={['main','release']} reference={reference} change={select}/></div>:
      <ProjectBranchIssue issue={{intent:'projectBranch',operation:'project.branches',outcome:'unavailable',
        cause:'projectBranchUnavailable',attempts:[{operation:'project.branches',result:'failed'}]}}
        retry={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoProjeto(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:600}}>
    <h2>Portal</h2>
    {ready?<dl data-ready><dt>{t('currentBranch')}</dt><dd>main</dd></dl>:
      <ProjectDetailIssue issue={{intent:'projectDetails',operation:'project.details',outcome:'unavailable',
        cause:'notAGitRepository',attempts:[{operation:'project.details',result:'failed'}]}}
        retry={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDaSincronizacao(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:600}}>
    <h2>Portal</h2>
    {ready?<p data-ready role="status">{t('upToDate')}</p>:
      <ProjectSyncIssue issue={{intent:'projectSync',operation:'project.pull',outcome:'unknown',
        cause:'serviceDisconnected',attempts:[{operation:'project.pull',result:'failed'},{operation:'project.details',result:'failed'}]}}
        retry={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDePullRequests(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:560}}>
    <h2>{t('recentPullRequests')}</h2>
    {ready?<p data-ready role="status">{t('noOpenPullRequests')}</p>:
      <ProjectPullsIssue issue={{intent:'projectPulls',operation:'project.pulls',outcome:'unavailable',
        cause:'githubSignIn',attempts:[{operation:'project.pulls',result:'failed'}]}}
        retry={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoDescadastro(){
  const [ready,setReady]=useState(false)
  return <section className="project-remove" style={{maxWidth:500}}>
    <h2>{t('removeProject')}</h2>
    {ready?<p data-ready role="status">{t('removeProjectFromActivitiesHint')}</p>:
      <ProjectRemovalIssue issue={{intent:'projectRemoval',operation:'project.remove',outcome:'unknown',
        cause:'serviceDisconnected',attempts:[{operation:'project.remove',result:'failed'},{operation:'catalog.list',result:'failed'}]}}
        retry={()=>setReady(true)}/>}
  </section>
}
