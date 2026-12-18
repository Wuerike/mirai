import {catalogs} from '@mirai/contracts'
import {MenuId,MenuRegistry} from 'monaco-editor/esm/vs/platform/actions/common/actions.js'
import {locale} from '../settings/locale'

// Monaco 0.55.1 ships an empty pt-BR message table. The context menu reads the
// registry on each opening. Keep its native shortcuts, actions and enablement.
function localizeMenu(){
  const {menu,ui}=catalogs[locale()]
  const titles=new Map([
    ['editor.action.clipboardCutAction',menu.cut],
    ['editor.action.clipboardCopyAction',menu.copy],
    ['editor.action.clipboardPasteAction',menu.paste],
    ['editor.action.changeAll',ui.editorChangeAll],
    ['editor.action.quickCommand',ui.editorPalette],
    ['editor.action.formatDocument',ui.editorFormat],
    ['editor.action.formatSelection',ui.editorFormatSelection],
    ['editor.action.rename',ui.editorRename],
    ['undo',menu.undo],['redo',menu.redo],['editor.action.selectAll',menu.selectAll],
  ])
  for(const id of [MenuId.EditorContext,MenuId.SimpleEditorContext]){
    for(const {command} of MenuRegistry.getMenuItems(id)){
      if(!command)continue
      const title=titles.get(command.id)
      if(title)command.title=title
    }
  }
}
localizeMenu()
window.addEventListener('mirai-locale',localizeMenu)
window.addEventListener('storage',localizeMenu)
