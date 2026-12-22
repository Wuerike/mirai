import { appearance,onAppearance,colorOf } from '../settings/appearance'
import * as monaco from 'monaco-editor/esm/vs/editor/edcore.main.js'
import './monacoLocale'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker.js?worker'
import { createHighlighterCore, type HighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import { bundledLanguages } from 'shiki/langs'
import { EncodedTokenMetadata, INITIAL, type StateStack } from '@shikijs/vscode-textmate'

export { monaco }

self.MonacoEnvironment={getWorker:()=>new EditorWorker()}

let ready:Promise<HighlighterCore>|undefined
const registered=new Set<string>()
const fontStyles=['italic','bold','underline','strikethrough']

class State implements monaco.languages.IState {
  constructor(readonly stack:StateStack){}
  clone(){return this}
  equals(other:monaco.languages.IState){return other instanceof State && other.stack===this.stack}
}

const rgb=(hex:string)=>[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16))
const hex=(channels:number[])=>'#'+channels.map(value=>Math.round(value).toString(16).padStart(2,'0')).join('')
function blend(a:string,b:string,amount:number){
  const target=rgb(b)
  return hex(rgb(a).map((channel,index)=>channel*(1-amount)+target[index]*amount))
}
function luminance(value:string){
  return rgb(value).reduce((sum,channel,index)=>{
    const n=channel/255
    return sum+[0.2126,0.7152,0.0722][index]*(n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4)
  },0)
}

// Preserve syntax colors when possible, adjusting their ink for the canvas
// and both layers of diff highlighting.
function readableSyntax(color:string,backgrounds:number[]) {
  const meets=(value:string)=>{
    const light=luminance(value)
    return backgrounds.every(background=>(Math.max(light,background)+0.05)/(Math.min(light,background)+0.05)>=4.6)
  }
  if(meets(color))return color
  for(let step=1;step<=20;step++){
    for(const ink of ['#000000','#ffffff']){
      const candidate=blend(color,ink,step/20)
      if(meets(candidate))return candidate
    }
  }
  return color
}

function highlighter() {
  void import('../settings/monacoBindings').then(m=>m.installMonacoBindings())
  ready??=createHighlighterCore({themes:[import('@shikijs/themes/dark-plus'),import('@shikijs/themes/light-plus'),import('@shikijs/themes/github-dark-high-contrast')],langs:[],engine:createJavaScriptRegexEngine({forgiving:true})}).then(core=>{
    const refresh=()=>{
    const {preset}=appearance()
    const light=preset==='light'||preset.endsWith('-light')
    const themeName=light?'light-plus':preset==='contrast'?'github-dark-high-contrast':'dark-plus'
    const {colorMap}=core.setTheme(themeName)
    const theme=core.getTheme(themeName)
    const token=colorOf
    // Shiki can include palette arrays, while Monaco accepts one color per key.
    const colors=Object.fromEntries(Object.entries(theme.colors??{}).filter(([,value])=>typeof value==='string'))
    // One Monaco token per color of the theme, with a variant per combination of font styles.
    const canvas=token('--canvas')
    const backgrounds=[canvas,...['--added','--removed'].flatMap(slot=>[blend(canvas,token(slot),24/255),blend(canvas,token(slot),1-(1-24/255)*(1-48/255))])].map(luminance)
    const rules:monaco.editor.ITokenThemeRule[]=[{token:'',foreground:readableSyntax(theme.fg,backgrounds).slice(1)}]
    colorMap.forEach((color,index)=>{
      if(!color) return
      rules.push({token:'t'+index,foreground:readableSyntax(color.slice(0,7),backgrounds).slice(1)})
      for(let style=1;style<16;style++)
        rules.push({token:`t${index}.f${style}`,fontStyle:fontStyles.filter((_,bit)=>style & (1<<bit)).join(' ')})
    })
    monaco.editor.defineTheme('mirai',{base:light?'vs':preset==='contrast'?'hc-black':'vs-dark',inherit:true,rules,colors:{
      ...colors,
      'diffEditor.insertedLineBackground':token('--added')+'18','diffEditor.removedLineBackground':token('--removed')+'18',
      'diffEditor.insertedTextBackground':token('--added')+'30','diffEditor.removedTextBackground':token('--removed')+'30',
      'editor.background':token('--canvas'),'editor.foreground':token('--text-soft'),
      'editorGutter.background':token('--canvas'),'editorLineNumber.foreground':token('--faint'),
      'editorLineNumber.activeForeground':token('--text'),'editor.lineHighlightBackground':token('--field'),
      'editor.lineHighlightBorder':token('--field'),'editor.selectionBackground':token('--selection'),
      'editor.selectionForeground':token('--text'),
      'editorCursor.foreground':token('--accent'),'editorWidget.background':token('--raised'),
      'editorWidget.border':token('--line'),'input.background':token('--field'),'editorIndentGuide.background1':token('--line'),
      'editorIndentGuide.activeBackground1':token('--line-strong'),'scrollbarSlider.background':token('--hover')+'99',
      'scrollbarSlider.hoverBackground':token('--hover'),'scrollbarSlider.activeBackground':token('--line-strong'),
      'editorOverviewRuler.border':token('--canvas'),'minimap.background':token('--canvas'),'focusBorder':token('--accent'),
      'editorStickyScroll.background':token('--canvas'),'editorStickyScrollHover.background':token('--field'),
    }})
    monaco.editor.setTheme('mirai')
    for(const language of registered)tokens(core,language)
    }
    refresh();onAppearance(refresh)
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
  tokens(core,language)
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
function tokens(core:HighlighterCore,language:string){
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
}
export async function prepareTheme() {await highlighter()}
