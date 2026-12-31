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
    copilot:(cwd,emit,p,source)=>new CopilotAcpx(cwd,emit,p,source),
    antigravity:(cwd,emit,p,source)=>new AntigravityAcpx(cwd,emit,p,source),
    opencode:(cwd,emit,p,source)=>new OpenCodeAcpx(cwd,emit,p,source),
    codex:(cwd,emit,p,source)=>new CodexAcpx(cwd,emit,p,source),
    claude:(cwd,emit,p,source)=>new ClaudeAcpx(cwd,emit,p,source)}
}
