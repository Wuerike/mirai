import { t } from './settings/text'
import { Icon } from './Icon'

export function Home({onActivity,onProjects}:{onActivity:()=>void;onProjects:()=>void}) {
  return <section className="home" aria-labelledby="home-title">
    <span className="brand-mark home-mark" aria-hidden="true"/>
    <h1 id="home-title">Mirai</h1>
    <p className="home-lede">{t("Uma atividade reúne o agente, os repositórios, os arquivos e os terminais de uma tarefa.")}</p>
    <div className="actions">
      <button type="button" className="primary" onClick={onActivity}><Icon name="add"/>{t("Começar uma atividade")}</button>
      <button type="button" className="ghost-button" onClick={onProjects}><Icon name="project"/>{t("Cadastrar projetos")}</button>
    </div>
  </section>
}
