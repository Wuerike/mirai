import {mcpReader} from './configuredMcp'
import { AntigravityAcpx } from './antigravity'
import { CopilotAcpx } from './copilot'
import { OpenCodeAcpx } from './opencode'
import { CodexAcpx,readCodexSkills } from './codex'
import { ClaudeAcpx } from './claudeAcpx'
import type { ProviderRegistry } from './provider'
import { resolveAgentProgram } from './program'

export function providerRegistry():ProviderRegistry {
  return {checkInstallation:resolveAgentProgram,
    offline:{
      codex:{skills:readCodexSkills},
      copilot:{mcp:mcpReader('copilot'),offersMcpCommand:true},
      antigravity:{mcp:mcpReader('antigravity')},
      opencode:{mcp:mcpReader('opencode')},
    },
    copilot:(cwd,emit,p)=>new CopilotAcpx(cwd,emit,p),
    antigravity:(cwd,emit,p)=>new AntigravityAcpx(cwd,emit,p),
    opencode:(cwd,emit,p)=>new OpenCodeAcpx(cwd,emit,p),
    codex:(cwd,emit,p)=>new CodexAcpx(cwd,emit,p),
    claude:(cwd,emit,p)=>new ClaudeAcpx(cwd,emit,p)}
}
