import type {Editor} from '@tiptap/core'
import {registerMarkdownEditor} from '../settings/markdownBindings'

export function configureMarkdownKeys(editor:Editor){
 registerMarkdownEditor(editor)
}
