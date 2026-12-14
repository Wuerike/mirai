import { t } from './settings/text'
import { Icon } from './Icon'

export function Home({onActivity,onProjects}:{onActivity:()=>void;onProjects:()=>void}) {
  return <section className="home" aria-labelledby="home-title">
    <h1 id="home-title"><img src="./mirai.svg" width="48" height="48" alt=""/>Mirai</h1>
    <p className="home-lede">{t('activityDescription')}</p>
    <div className="actions">
      <button type="button" className="primary" onClick={onActivity}><Icon name="add"/>{t('startAnActivity')}</button>
      <button type="button" className="ghost-button" onClick={onProjects}><Icon name="project"/>{t('registerProjects')}</button>
    </div>
  </section>
}
