import type {Locale} from '@mirai/contracts'
import { toolDiff } from './diff'
import type { ToolItem } from './labels'

self.onmessage = ({data}:{data:{item:ToolItem;language:Locale}}) => self.postMessage(toolDiff(data.item,data.language))
