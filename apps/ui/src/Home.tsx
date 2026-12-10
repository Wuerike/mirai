import { Icon } from './Icon'

export function Home({onActivity,onProjects,onFolder}:{onActivity:()=>void;onProjects:()=>void;onFolder:()=>void}) {
  return <section className="home" aria-label="Início">
    <span className="brand-mark home-mark" aria-hidden="true"/>
    <h2>Mirai</h2>
    <p>Reúna repositórios, conversas com o Claude Code, arquivos e terminais em uma atividade.</p>
    <div className="home-actions">
      <button type="button" className="home-primary" onClick={onActivity}><Icon name="add"/>Começar uma atividade</button>
      <button type="button" onClick={onProjects}><Icon name="layers"/>Cadastrar projetos</button>
      <button type="button" onClick={onFolder}><Icon name="folder"/>Abrir uma pasta</button>
    </div>
  </section>
}
