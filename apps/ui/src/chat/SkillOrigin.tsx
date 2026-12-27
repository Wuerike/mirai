import type { CodexSkill } from '@mirai/contracts'
import { Icon } from '../Icon'
import { t } from '../settings/text'

export const origins = {
  all: {label:'codexSkillScopes',icon:'filter'},
  repo: {label:'codexSkillProject',icon:'folder'},
  user: {label:'codexSkillUser',icon:'user'},
  system: {label:'codexSkillSystem',icon:'settings'},
  admin: {label:'codexSkillAdmin',icon:'shield'},
  plugin: {label:'codexSkillPlugin',icon:'plug'},
} as const
export type SkillOrigin = keyof typeof origins
export const originChoices = Object.keys(origins) as SkillOrigin[]
export const skillOrigin = (skill: CodexSkill) => skill.plugin ? 'plugin' : skill.scope

export function SkillOriginIcon({skill}: {skill: CodexSkill}) {
  const origin = skillOrigin(skill)
  if (!origin) return null
  const option = Object.hasOwn(origins, origin) ? origins[origin as SkillOrigin] : undefined
  const label = option ? t(option.label) : origin
  return <span className="agent-skill-origin" role="img" aria-label={label} title={label}>
    <Icon name={option?.icon ?? 'circle'}/>
  </span>
}
