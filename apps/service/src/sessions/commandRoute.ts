import { appError, composerCommand, decodeSkillMentions } from '@mirai/contracts'
import { providerCommandName, type ChatProvider, type Content, type NativeCommands, type ProviderId } from '../providers/provider'

export function messageText(provider:ProviderId|undefined, draft:string) {
  return provider==='codex'?draft:decodeSkillMentions(draft).text
}

export function validateCommand(provider:ProviderId|undefined, draft:string) {
  const text=messageText(provider,draft)
  if(composerCommand(provider,text))throw appError('agentNativeCommandUnavailable')
  return text
}

export type PreparedMessage =
  | {kind:'text'; text:string}
  | {kind:'native'; text:string; commands:NativeCommands}

/** Resolve against one catalog before writing chat.message or removing a queued item. */
export async function prepareMessage(provider:ProviderId|undefined, app:ChatProvider, draft:string, imageCount:number):Promise<PreparedMessage> {
  const validated=validateCommand(provider,draft)
  const text=app.preparePrompt ? await app.preparePrompt(validated) : validated
  const name=providerCommandName(text.trimStart())
  if(!name)return {kind:'text',text}
  const commands=app.nativeCommands
  // Absolute paths are valid messages even if catalog discovery fails.
  if(commands && (await commands.list().catch(()=>[])).some(command=>command.name===name)){
    if(imageCount && !commands.supportsImages)throw appError('agentNativeCommandImagesUnavailable')
    return {kind:'native',text,commands}
  }
  if(provider==='copilot'&&name.toLowerCase()==='mcp')throw appError('agentNativeCommandUnavailable')
  return {kind:'text',text}
}

export function deliverPrepared(app:ChatProvider, thread:string, message:PreparedMessage, content:Content,
  options:{composed:boolean; priority?:'now'}) {
  if(message.kind==='text')return app.send(thread,content,options)
  if(options.priority==='now')throw appError('turnInProgress')
  return message.commands.execute(thread,content)
}
