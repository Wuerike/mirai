import * as monaco from 'monaco-editor/esm/vs/editor/edcore.main.js'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker.js?worker'
import { createHighlighterCore, type HighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import { bundledLanguages } from 'shiki/langs'
import { EncodedTokenMetadata, INITIAL, type StateStack } from '@shikijs/vscode-textmate'

export { monaco }

self.MonacoEnvironment={getWorker:()=>new EditorWorker()}

function cssColor(value:string) {
  // The palette is in oklch; Monaco's theme accepts only #rrggbb.
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1
  const context=canvas.getContext('2d',{willReadFrequently:true})!
  context.fillStyle=value;context.fillRect(0,0,1,1)
  const [r,g,b,a]=context.getImageData(0,0,1,1).data
  return '#'+[r,g,b,...(a<255?[a]:[])].map(n=>n.toString(16).padStart(2,'0')).join('')
}

let ready:Promise<HighlighterCore>|undefined
const registered=new Set<string>()
const fontStyles=['italic','bold','underline','strikethrough']

class State implements monaco.languages.IState {
  constructor(readonly stack:StateStack){}
  clone(){return this}
  equals(other:monaco.languages.IState){return other instanceof State && other.stack===this.stack}
}

function highlighter() {
  ready??=createHighlighterCore({themes:[import('@shikijs/themes/dark-plus')],langs:[],engine:createJavaScriptRegexEngine({forgiving:true})}).then(core=>{
    const {colorMap}=core.setTheme('dark-plus')
    const theme=core.getTheme('dark-plus')
    const root=getComputedStyle(document.documentElement)
    const token=(name:string)=>cssColor(root.getPropertyValue(name))
    // One Monaco token per color of the theme, with a variant per combination of font styles.
    const rules:monaco.editor.ITokenThemeRule[]=[{token:'',foreground:theme.fg.slice(1)}]
    colorMap.forEach((color,index)=>{
      if(!color) return
      rules.push({token:'t'+index,foreground:color.slice(1,7)})
      for(let style=1;style<16;style++)
        rules.push({token:`t${index}.f${style}`,fontStyle:fontStyles.filter((_,bit)=>style & (1<<bit)).join(' ')})
    })
    monaco.editor.defineTheme('mirai',{base:'vs-dark',inherit:true,rules,colors:{
      ...theme.colors,
      'editor.background':token('--canvas'),'editor.foreground':token('--text-soft'),
      'editorGutter.background':token('--canvas'),'editorLineNumber.foreground':token('--faint'),
      'editorLineNumber.activeForeground':token('--text'),'editor.lineHighlightBackground':token('--field'),
      'editor.lineHighlightBorder':token('--field'),'editor.selectionBackground':token('--selection'),
      'editorCursor.foreground':token('--accent'),'editorWidget.background':token('--raised'),
      'editorWidget.border':token('--line'),'input.background':token('--field'),'editorIndentGuide.background1':token('--line'),
      'editorIndentGuide.activeBackground1':token('--line-strong'),'scrollbarSlider.background':token('--hover')+'99',
      'scrollbarSlider.hoverBackground':token('--hover'),'scrollbarSlider.activeBackground':token('--line-strong'),
      'editorOverviewRuler.border':token('--canvas'),'minimap.background':token('--canvas'),'focusBorder':token('--accent-line'),
      'editorStickyScroll.background':token('--canvas'),'editorStickyScrollHover.background':token('--field'),
    }})
    return core
  })
  return ready
}

/** Loads the grammar of `language` and teaches it to Monaco once; resolves with the id the model should use. */
export async function prepareLanguage(language:string):Promise<string> {
  const core=await highlighter()
  if(language==='plaintext' || registered.has(language)) return language
  const loader=bundledLanguages[language as keyof typeof bundledLanguages]
  if(!loader) return 'plaintext'
  await core.loadLanguage(loader)
  registered.add(language)
  monaco.languages.register({id:language})
  monaco.languages.setTokensProvider(language,{
    getInitialState:()=>new State(INITIAL),
    tokenize(line,state:State) {
      if(line.length>20000) return {endState:state,tokens:[{startIndex:0,scopes:''}]}
      const result=core.getLanguage(language).tokenizeLine2(line,state.stack,500)
      const tokens:monaco.languages.IToken[]=[]
      for(let i=0;i<result.tokens.length;i+=2) {
        const meta=result.tokens[i+1], style=EncodedTokenMetadata.getFontStyle(meta)
        tokens.push({startIndex:result.tokens[i],scopes:'t'+EncodedTokenMetadata.getForeground(meta)+(style>0?'.f'+style:'')})
      }
      return {endState:new State(result.ruleStack),tokens}
    },
  })
  const comments=['python','yaml','shellscript','ruby','perl','r','toml','dotenv','make','docker','ini','elixir','nim','coffee'].includes(language)
    ? {lineComment:'#'} : ['sql','lua','haskell','elm','ada'].includes(language) ? {lineComment:'--'}
    : ['html','xml','markdown','vue','svelte','astro'].includes(language) ? {blockComment:['<!--','-->'] as [string,string]}
    : ['css','scss','less'].includes(language) ? {blockComment:['/*','*/'] as [string,string]} : {lineComment:'//',blockComment:['/*','*/'] as [string,string]}
  monaco.languages.setLanguageConfiguration(language,{
    comments,
    brackets:[['{','}'],['[',']'],['(',')']],
    autoClosingPairs:[{open:'{',close:'}'},{open:'[',close:']'},{open:'(',close:')'},{open:'"',close:'"',notIn:['string']},
      {open:"'",close:"'",notIn:['string','comment']},{open:'`',close:'`',notIn:['string','comment']}],
    surroundingPairs:[{open:'{',close:'}'},{open:'[',close:']'},{open:'(',close:')'},{open:'"',close:'"'},{open:"'",close:"'"},{open:'`',close:'`'}],
    ...(['python','yaml','coffee','nim','haskell','elm'].includes(language) ? {folding:{offSide:true}} : {}),
  })
  return language
}
export async function prepareTheme() {await highlighter()}
