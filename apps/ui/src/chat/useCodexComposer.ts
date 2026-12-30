import { useCallback, useEffect, useRef, useState } from 'react'
import { command, type CodexSkill } from '@mirai/contracts'
import type { Session } from '../navigation'
import {failedSkills} from './panels/skillsRecovery'
import {checkedSkills} from './suggestionRecovery'
import {detailCall} from '../projects/projectDetails'
import {classify} from '../tabs/tabRecovery'
import {t} from '../settings/text'

const emptySkills: CodexSkill[] = []
type Catalog = {scope: string; skills: CodexSkill[]; updated?: number; errors?: number; error?: string; cause?:string; loading: boolean}
const refreshInterval = 300_000

export function useCodexSkills(session: Session, enabled: boolean) {
  const scope = JSON.stringify([session.key, session.target.conversationId, session.cwd, session.accessMode, session.provider])
  const target = useRef(session.target)
  target.current = session.target
  const request = useRef(0)
  const [catalog, setCatalog] = useState<Catalog>()
  const refresh = useCallback(async (force = true) => {
    if (!enabled) return
    const id = ++request.current
    setCatalog(previous => previous?.scope === scope ? {...previous, loading: true} :
      {scope, skills: emptySkills, loading: true})
    try {
      const result=await detailCall(req=>window.mirai!.command(req),command('chat.codexComposer',target.current,{action:'skills.list',refresh:force}))
      if (id === request.current) setCatalog({scope,...checkedSkills(result),updated:Date.now(),loading:false})
    } catch (cause) {
      if (id === request.current) setCatalog(previous=>({scope,...failedSkills(previous?.scope===scope?previous:undefined,classify(cause)),loading:false,
        error:t('suggestSkillsFailed')}))
    }
  }, [enabled, scope])
  const revision = session.events.findLast(event => event.kind === 'chat.codexComposer.changed' && event.payload.panel === 'skills')?.sequence
  useEffect(() => {
    if (!enabled) return
    void refresh(revision !== undefined)
    const timer = setInterval(() => { void refresh() }, refreshInterval)
    return () => { request.current++; clearInterval(timer) }
  }, [enabled, refresh, revision])
  const current = enabled && catalog?.scope === scope ? catalog : undefined
  return {skills: current?.cause?emptySkills:current?.skills??emptySkills,panelSkills:current?.skills??emptySkills, loading: enabled && (current?.loading ?? true),
    updated: current?.updated, errors: current?.errors, error: current?.error,cause:current?.cause, refresh}
}

export type SkillCatalog = ReturnType<typeof useCodexSkills>
