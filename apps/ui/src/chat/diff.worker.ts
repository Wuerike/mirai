import { toolDiff } from './diff'
import type { ToolItem } from './labels'

self.onmessage = ({data}:{data:ToolItem}) => self.postMessage(toolDiff(data))
