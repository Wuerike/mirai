import type { CatalogData, Selection } from './Catalog'

export function projectMatches(catalog:CatalogData,selection:readonly Selection[],query='') {
  const selected=new Set(selection.map(entry=>entry.projectId))
  const eligible=catalog.projects.filter(project=>!selected.has(project.id))
  const term=query.trim().toLowerCase()
  const matches=term ? eligible.filter(project=>project.name.toLowerCase().includes(term) || project.path.toLowerCase().includes(term)) : eligible
  return {eligible,matches}
}
