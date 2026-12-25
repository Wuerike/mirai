import { MiraiMark, Button } from './ui'
import { t } from './settings/text'
import { Icon } from './Icon'

export function Home({onActivity,onProjects}:{onActivity:()=>void;onProjects:()=>void}) {
  return <section className="home" aria-labelledby="home-title">
    <h1 id="home-title"><MiraiMark size={48}/>Mirai</h1>
    <p className="home-lede">{t('activityDescription')}</p>
    <div className="actions">
      <Button variant="primary" onClick={onActivity}><Icon name="add"/>{t('startAnActivity')}</Button>
      <Button variant="ghost" onClick={onProjects}><Icon name="project"/>{t('registerProjects')}</Button>
    </div>
  </section>
}
