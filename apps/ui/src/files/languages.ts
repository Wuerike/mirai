import { t } from '../settings/text'
import { bundledLanguagesInfo } from 'shiki/langs'

/** File names whose language their extension does not tell. */
const names:Record<string,string>={
  dockerfile:'docker',containerfile:'docker',makefile:'make',gnumakefile:'make','cmakelists.txt':'cmake',
  gemfile:'ruby',rakefile:'ruby',podfile:'ruby',jenkinsfile:'groovy',justfile:'just',codeowners:'codeowners',
  '.bashrc':'shellscript','.zshrc':'shellscript','.profile':'shellscript','.bash_profile':'shellscript','.envrc':'shellscript',
  '.editorconfig':'ini','.gitconfig':'ini','.npmrc':'ini','tsconfig.json':'jsonc','jsconfig.json':'jsonc','.babelrc':'jsonc',
  '.eslintrc':'jsonc','nginx.conf':'nginx',
}
const extensions:Record<string,string>={
  h:'c',hpp:'cpp',hh:'cpp',hxx:'cpp',cc:'cpp',cxx:'cpp',ino:'cpp',htm:'html',xhtml:'html',svg:'xml',plist:'xml',csproj:'xml',
  xaml:'xml',ex:'elixir',exs:'elixir',hrl:'erlang',pl:'perl',pm:'perl',gemspec:'ruby',cfg:'ini',conf:'ini',mk:'make',
  ipynb:'json',ndjson:'jsonl',geojson:'json',webmanifest:'json',code_workspace:'jsonc',psm1:'powershell',psd1:'powershell',
  gradle:'groovy',sc:'scala',sbt:'scala',cljs:'clojure',cljc:'clojure',edn:'clojure',ml:'ocaml',mli:'ocaml',fsx:'fsharp',
  m:'objective-c',mm:'objective-cpp',bib:'bibtex',patch:'diff',env:'dotenv',markdown:'markdown',mkd:'markdown',
  yaml:'yaml',zsh:'shellscript',bash:'shellscript',ksh:'shellscript',service:'systemd',timer:'systemd',
}
const known=new Map<string,string>()
for(const info of bundledLanguagesInfo) for(const name of [info.id,...info.aliases ?? []]) known.set(name,info.id)
const interpreters:Record<string,string>={node:'javascript',deno:'typescript',bun:'typescript',python:'python',python3:'python',
  bash:'shellscript',sh:'shellscript',zsh:'shellscript',ruby:'ruby',perl:'perl',php:'php',fish:'fish',lua:'lua',pwsh:'powershell'}

/** The Shiki grammar for a file, from its name, its extension or a `#!` line; `plaintext` when none fits. */
export function languageOf(path:string,firstLine=''):string {
  const name=path.split('/').at(-1)!.toLowerCase()
  if(names[name]) return names[name]
  if(name.startsWith('.env')) return 'dotenv'
  if(name.startsWith('dockerfile') || name.endsWith('.dockerfile')) return 'docker'
  const dot=name.lastIndexOf('.')
  if(dot>=0) {
    const extension=name.slice(dot+1).replace(/-/g,'_')
    const language=extensions[extension] ?? known.get(extension)
    if(language) return language
  }
  const bang=/^#!\s*(?:\S*\/)?(?:env\s+(?:-\S+\s+)*)?([\w.-]+)/.exec(firstLine)
  if(!bang) return 'plaintext'
  return interpreters[bang[1]] ?? interpreters[bang[1].replace(/[\d.]+$/,'')] ?? 'plaintext'
}
export function languageLabel(id:string) {
  return bundledLanguagesInfo.find(info=>info.id===id)?.name ?? t("Texto sem formatação")
}
