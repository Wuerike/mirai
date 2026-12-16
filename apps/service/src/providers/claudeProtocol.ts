/** The Claude Code stream-json fields consumed by Mirai. */
interface SessionFrame {
  session_id:string
  uuid?:string
  user_message_uuid?:string
  user_message_uuids?:string[]
}
type ClaudeBlock =
  | {type:'text';text:string}
  | {type:'thinking';thinking:string}
  | {type:'tool_use';id:string;name:string;input:unknown}
  | {type:'tool_result';tool_use_id:string;content:unknown;is_error?:boolean}

interface TokenUsage {
  input_tokens:number
  output_tokens:number
  cache_creation_input_tokens?:number
  cache_read_input_tokens?:number
}
type StreamEvent =
  | {type:'message_start';message:{id:string;model:string;usage:TokenUsage}}
  | {type:'message_delta';usage:{output_tokens:number}}
  | {type:'content_block_start';index:number;content_block:ClaudeBlock}
  | {type:'content_block_delta';index:number;delta:{type:'text_delta';text:string}|{type:'thinking_delta';thinking:string}}
  | {type:'content_block_stop';index:number}
  | {type:'message_stop'}

export interface ClaudeResult extends SessionFrame {
  type:'result'
  subtype:string
  terminal_reason?:string
  is_error:boolean
  result?:string
  num_turns?:number
  errors?:string[]
  duration_ms:number
  usage:TokenUsage
  modelUsage?:Record<string,{contextWindow?:number}>
}

export type ClaudeFrame =
  | ClaudeResult
  | SessionFrame & {type:'stream_event';parent_tool_use_id:string|null;event:StreamEvent}
  | SessionFrame & {type:'assistant';parent_tool_use_id?:string|null;error?:string;message:{id:string;content:ClaudeBlock[]}}
  | SessionFrame & {type:'user';isReplay?:boolean;parent_tool_use_id?:string|null;tool_use_result?:unknown;message:{content:string|ClaudeBlock[]}}
  | SessionFrame & {type:'rate_limit_event';rate_limit_info:{status:string;resetsAt?:number}}
  | SessionFrame & {type:'system';subtype:string;commands?:unknown;task_id?:string;tool_use_id?:string;description?:string;subagent_type?:string;
      ambient?:boolean;skip_transcript?:boolean;task_type?:string;is_backgrounded?:boolean;
      patch?:{status?:string;description?:string;end_time?:number;is_backgrounded?:boolean};
      status?:'completed'|'failed'|'stopped';summary?:string}
