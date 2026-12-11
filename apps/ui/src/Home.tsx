import { Icon } from './Icon'

export function Home({onActivity,onProjects}:{onActivity:()=>void;onProjects:()=>void}) {
  return <section className="home" aria-label="Início">
    <h2><span className="brand-mark home-mark" aria-hidden="true"/>Mirai</h2>
    <div className="home-actions">
      <button type="button" className="home-primary" onClick={onActivity}><Icon name="add"/>Começar uma atividade</button>
      <button type="button" onClick={onProjects}><Icon name="project"/>Cadastrar projetos</button>
    </div>
  </section>
}
