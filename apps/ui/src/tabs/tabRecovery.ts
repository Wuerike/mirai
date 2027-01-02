import { ApplicationError, layoutFor, tabKey, type ProviderName, type TabAxis, type TabSide, type TabAnchor, type TabGroupId, type TabStrip, type TextKey, type WorkspaceTab } from '@mirai/contracts'
import { updateHistory, type ClosedTab } from './closedTabs'
import { forgetTabViews } from './tabViewState'

export type Operation='tabs.read'|'tabs.save'|'draft.list'|'files.list'|'terminal.list'|'git.status'
type Attempt={operation:Operation;result:'ok'|'failed'|'conflict'}
export type LayoutEdit={resetLayout:true}|{split:string;side:TabSide;group?:TabGroupId}|{resize:number;axis:TabAxis}
  |{move:string;group:TabGroupId;anchor:TabAnchor}
export type TabIssue={
  id:number; intent:'openTab'|'closeTab'|'reopenTab'|'loadTabs'|'loadDrafts'|'editTabs'|'moveTab'|'splitPane'|'resizePane'|'resetPanes'; retryLayout?:boolean; key?:string; tab?:WorkspaceTab
  operation:Operation; attempts:Attempt[]; cause:string
  outcome:'confirmedOpen'|'confirmedClosed'|'unknown'|'unavailable'|'unchanged'
}
const allowed=new Set([
  'agentMcpReadFailed',
  'agentAcpOperationUnavailable','invalidSubscription','statusAccountUnavailable','usageStale','usageUnavailable',
  'answerAllQuestions','answerThisQuestionInTheConversationCard','questionClosedBeforeSending','invalidQuestion','invalidAnswer',
  'incompatibleResponseTarget','invalidChoice','invalidDecision','questionAlreadyClosed','requestNotFound','responseIncompatibleWithTheOperation','thisRequestWasAlreadyAnswered','thisRequestExpired',
  'conversationChangedGenerateANewPreview','handoffAlreadySent','reviewThePendingHandoff','sourceAgentUnavailable','theConversationOrAccessModeChangedGenerateA','theOriginatingConversationChangedReviewTheDestinationAnd','theSourceDidNotFinishTheSummary','resumeMustFailBeforeReplacingTheConversation',
  'codexCatalogAuth','cannotSwitch','chooseAnotherAgent',
  'claudeDidNotConfirmTheRequestedAccessMode','limitedByTheOriginatingSessionSAccessMode','unknownAccessMode',
  'queueDrainFailed','sessionMessagesCannotBeEdited','sessionMessagesFollowQueueOrder','deliveryStateChanged','thisMessageIsNoLongerQueued','thisMessageWasAlreadySent',
  'codexComposerUnavailable','codexSkillUnavailable',
  'waitForTheTurnToFinish','theMessageCannotBeEmpty','invalidMessage','invalidTurn','sessionReadOnly','imageNotFound','largerThanMb','unsupportedFormat','imagesExceedMb','agentAcpImagesUnavailable','immediateSendUnavailableWhileRunning','invalidImages','agentNativeCommandContextChanged','agentNativeCommandImagesUnavailable','opencodeImagesUnavailable','upToImagesPerMessage','useAHandoffAfterTheFirstSend',
  'codexToolOutsideTheSession','copilotCallOutsideTheSession','invalidClaudeToolSchema','outputNotFound',
  'unknownTool','invalidItem','invalidReference','invalidResult',
  'turnQuotaExhausted','turnContextExceeded','codexCompactionUnconfirmed','codexTurnInProgress',
  'copilotTurnInProgress','invalidCodexTurn','claudeTurnFailed','invalidCopilotConversation',
  'invalidOpencodeConversation','opencodeDoesNotSupportResume','invalidSessionDestination','sessionDestinationNotFound',
  'invalidHistoryLimit','resourceHumanTurnRequired','resourceMentionRequired','sessionMessageDenied',
  'sessionToolDenied','sessionDestinationUnavailable','sessionMessageUncertain','sessionCommunicationActivityOnly',
  'fileUnavailableInThisConversation','invalidResultDestination','previewNotFoundInThisConversation','uncertainDeliveryBelongsToAnotherConversation',
  'claudeControlOperationFailed','claudeConnectionClosed','claudeTranscriptRejected','claudeConversationUnavailableForResume',
  'claudeProcessDisconnected','claudeSessionUnavailable','codexAdapterStartup','codexOpenFailed',
  'codexSessionUnavailable','copilotSessionUnavailable','agentAcpResumeUnsupported','agentAcpInvalidConversation',
  'agentAcpSessionUnavailable','incompatibleOpencodeAcpVersion','incorrectCodexConversation','incorrectCopilotConversation',
  'incorrectOpencodeSession','invalidClaudeConversation','invalidCodexConversation','invalidCodexConversationReference',
  'opencodeOperationUnavailable','opencodeSessionUnavailableOrBusy','nativeConversationUnverified','nativeHistoryUnverified',
  'agentNativeCommandUnavailable','summaryTimedOut','invalidOperation','codexHistoryUnavailable','toolUnavailableInThisBranch','baseGuideFailed','conflictDecisionOutOfDate','baseStale','chooseBaseRemote','baseWithoutRemote','baseFetchFailed','gitDiffFailed','gitPush','detachedHeadNoBranchToPush','gitRemoteTarget','gitRemoteAccess','gitRemoteUnavailable','gitRemoteDiverged','gitCommit','gitCommitIdentity','nothingToCommit','enterACommitMessage','gitStage','gitUnstage','gitDiscard','baseInProgress','unknownGitAction','selectAtLeastOneFile','treeSearchUnavailable','systemTrashIsUnavailableGio','couldNotMoveToTrash','treeTransferStopped','clipboardUnavailable','transferScope','transferDrag','transferPath','invalidPaths',
  'cannotCopyAFolderIntoItself','cannotMoveAFolderIntoItself','chooseADestinationFolder','isALinkAndCannotBePasted',
  'isNeitherAFileNorAFolder','onlyFilesCanBeDuplicated','selectAtLeastOneItem','copyFailed','pasteFailed',
  'theCopyChangedAfterCreationUndoWasCancelled','theFileChangedAfterCreationUndoWasCancelled','theFolderChangedAfterCreationUndoWasCancelled',
  'draftDestinationCreated','treeDraftPending','treeItemChanged','EEXIST','anItemWithThatNameAlreadyExists','reservedFileName',
  'binaryFile','fileOutsideTheActivity','fileTooLargeForTheEditorMb','fileTooLargeToPreviewMb','selectARegularFile','invalidWatcher','linkOutsideTheFileTree','noLongerExists','unknownFileAction',
  'checkoutDoesNotBelongToTheProject','checkoutOutsideTheActivity','theWorktreeBranchChanged',
  'projectIsNotAwaitingRetry','worktreeBelongsToAnotherProject','branchAssignmentUnavailable','checkoutOutsideTheAssignment','worktreeOutsideTheAssignment',
  'fileManagerUnavailableGio','couldNotOpenTheFileManager','invalidEditor','editorBelongsToADifferentTarget',
  'deletionBelongsToADifferentArchive','selectTheArchiveToDelete','worktreeLocationChanged',
  'confirmRemoval','invalidCleanupTarget','theSelectionChangedReviewThePreview',
  'removalWouldAffectAnotherCloneOrActivity','theRemovalTargetIsBusy',
  'aMemoryDecisionAlreadyExistsForThisActivity','authorizeReadingAllConversationsInTheActivity','revisionUnavailable',
  'invalidReviewedText','memoryInterrupted','memoryEmpty','theProviderTimedOutDuringGeneration',
  'archiveStateChanged','reviewTheCurrentPendingItemsAndConfirmArchiving','theActivityStillHasRunningProcesses',
  'operationIncompatibleWithActivityState','enterAPositiveWholeNumberOfDays','deletionInProgress',
  'cannotEnd','agentSwitchInProgress','assignmentClosed','chooseTheSessionToResumeInMirai',
  'selectTheAdditionalSession','theTerminalIsStillRunning','turnInProgress','pendingAssignmentNamed','unconfirmedDelivery',
  'activeTurnBlocker','agentTaskRunning','queuedMessage','pendingApproval','pendingQuestion',
  'invalidTitleDecision','invalidTitleProposal','titleProposalOutsideTurn','theTitleSuggestionIsAlreadyClosed','invalidSelection','worktreeUnavailableInThisActivity','theActivityForThisOperationWasDeleted','createProbeFailed','writeProbeFailed','rereadProbeFailed','removeProbeFailed','contentsDifferFromTheWrittenData',
  'folderIdentityUnavailable','folderOriginUnavailable','theOriginalFolderWasReplaced',
  'anotherFileOccupiesTheWorktreePath','commitDiffersFromTheAvailableChoice','couldNotVerifyTheActivityMounts',
  'enterAnAbsolutePathInTheActivityEnvironment','failedForFixFolderAccessOrChooseAnother','invalidActivity','invalidTitle',
  'invalidWorktreeIdentity','invalidWorktreeSelection','invalidWorktrees','theActivityFolderIdentityChanged','theActivityPathChanged',
  'theActivityProjectsChangedRefreshTheList','theReservedBranchPointsToADifferentCommit','worktreeDirectoryPointsOutsideTheActivity',
  'dedicatedActivityFolder','independentRepository','independentVolume',
  'projectInUseOne','projectInUseMany','installTheGithubCliGhToSeePull','githubSignIn','theOriginRemoteIsNotOnGithub','projectPullsDenied','pullsUnavailable','noEarlierConversationsInThisSession','authorizeReadingEarlierConversationsInThisSession','githubRateLimit',
  'vsCodeWasNotFoundInTheActivity','refUnavailable','gitRun','gitPull','githubOriginMissing',
  'invalidDimension','invalidTerminalInput','invalidTerminalReader','invalidReviewedText','invalidIntent','invalidCursor','agentDisconnected','connectionClosed','agentInvalidReply','opencodeDisconnected','codexRequiresSignInRunCodexLoginIn',
  'operationInProgress','invalidAccess','agentUnavailableDetail','githubCopilotRequiresSignInAuthenticateTheCopilot',
  'agentAcpIncompatible','unknownProvider','providerUnavailable','agentLoginFailed','agentExited','installZenityToSelectFolders','invalidFolders','windowsPowershellUnavailable',
  'initialCommitIdentity','initialCommitFailed','cloneBranchesUnavailable','enterTheAbsoluteClonePath','enterTheGitCloneRoot','invalidProject','notAGitRepository','selectAnAvailableBranchInTheClone',
  'projectBranchUnavailable','unknownProject','remoteGitFailed','invalidResponse','unknownWindow','invalidAgent','invalidAccessMode','invalidModel','invalidEffort',
  'chooseThisAccessModeWhenCreatingTheSession','newIndependentSessionsStartAtTheActivityRoot',
  'tabRevisionChanged','invalidTabs','invalidTabSelection','invalidTabType',
  'invalidDiffTab','invalidSubagentTab','invalidTabPath','pathOutsideTheSelectedArea','sessionUnavailable',
  'checkoutUnavailable','checkoutUnavailableInThisActivity','terminalUnavailableForThisTarget','activityFolderUnavailable',
  'unknownActivity','tabBelongsToAnotherActivity','serviceDisconnected','environmentUnavailable','gitStatus',
  'invalidName','invalidTerminal','invalidTerminalAction','invalidTerminalName','terminalClosed','sessionEnded','invalidConversationTarget','activityArchived',
  'querySyntax','queryDataInvalid','queryParquetInvalid','queryAccessDenied','queryTimedOut','queryEngineFailed','queryTooLong',
  'emptyQuery','invalidQuery','unsupportedQueryFormatUseCsvTsvParquetJson',
  'fileReadFailed','invalidContent','invalidDraft','invalidFile','invalidPath','invalidWrite','noDraftToSave','theDraftRevisionChanged',
  'theEditHasNotBeenSavedToThe','theFileChangedOnDiskYourDraftWas','activityUnavailable',
  'EACCES','ENOSPC','ENOENT','ENOTDIR','ETIMEDOUT','ECONNRESET','EBUSY'])
export function classify(error:unknown){
  const code=error instanceof ApplicationError ? error.issue.code :
    error instanceof Error && 'code' in error ? error.code : undefined
  if(code==='treeStorageFull')return 'ENOSPC'
  if(code==='treeAccessDenied'||code==='treeReadDenied'||code==='fileReadDenied')return 'EACCES'
  if(code==='treeFolderMissing'||code==='fileReadMissing')return 'ENOENT'
  if(code==='cloneDirectoryUnavailable')return 'ENOENT'
  if(code==='cloneAccessDenied')return 'EACCES'
  if(code==='tabStorageDenied'||code==='draftStorageDenied'||code==='EPERM')return 'EACCES'
  if(code==='tabStorageFull'||code==='draftStorageFull')return 'ENOSPC'
  if(code==='tabStorageBusy')return 'EBUSY'
  return typeof code==='string' && allowed.has(code) ? code : 'unknown'
}

export type WindowOperation='mirai:setLocale'|'preferences:firstUse'|'preferences:finishFirstUse'|'preferences:defaults'|'catalog.monaco'|'catalog.markdown'
  |'preferences:open'|'navigation.select'|'navigation.width'|'explorer.width'|'navigation.width.read'|'explorer.width.read'
  |'mirai:menuFocus'|'mirai:menuBindings'|'mirai:menuKeys'|'mirai:runMenuCommand'|'mirai:titleBarColors'
export type RecoveryOperation=`mirai:updates:${import('@mirai/contracts').UpdateAction|'status'}`|'mirai:updates:check'|'mirai:updates:snapshot'|'mirai:updates:subscribe'|'preferences:export'|'preferences:exportStatus'|'preferences:import'|'preferences:pair'|'mcp.tool'|'mcp.login'|'mcp.toggle'|'mcp.resource'|'chat.agentMcp'|'mcp.list'|'mcp.reload'|'skills.list'|'status.read'|'chat.respond'|'chat.responseStatus'|'handoff.confirm'|'handoff.cancel'|'handoff.check'|'handoff.status'|'picker.favorites'|'chat.models'|'chat.configure'|'chat.configurationStatus'|'handoff.prepare'|'session.setAccessMode'|'session.accessStatus'|'chat.queue.status'|'chat.queue.resume'|'chat.queue.sendNow'|'chat.queue.remove'|'chat.queue.edit'|'chat.commands'|'chat.codexComposer'|'attachment.add'|'attachment.preview'|'chat.attachment'|'chat.stop'|'chat.stopStatus'|'chat.sendStatus'|'chat.task'|'chat.output'|'chat.item'|'tool.diff'|'terminal.languages'|'files.resolveLink'|'turn.completed'|'chat.send'|'chat.messageDelivery'|'chat.reconnect'|'chat.connectionStatus'|'chat.allowHistory'|'chat.historyStatus'|'github.pr'|'base.guide'|'base.apply'|'base.read'|'base.resolve'|'base.abort'|'base.finish'|'base.resume'|'base.preserve'|'base.check'|'base.preview'|'base.start'|'base.pending'|'worktree.diff'|'diff.editor'|'diff.mode.read'|'diff.mode.save'|'git.push'|'git.pull'|'git.commit'|'git.stage'|'git.unstage'|'git.discard'|'content.find'|'content.highlight'|'composer.draft.read'|'composer.draft.write'|'tabs.read'|'data.query'|'image.decode'|'markdown.block'|'markdown.load'|'markdown.math'|'markdown.html'|'markdown.diagram'|'files.readBinary'|'editor.load'|'editor.language'|'files.hold'|'files.held'|'files.release'|'terminal.read'|'terminal.open'|'terminal.write'|'terminal.submitReview'|'terminal.resize'|'terminal.close'|'terminal.status'|'files.trashPreview'|'files.trashStatus'|'tree.undo'|'tree.redo'|'files.move'|'files.copy'|'files.trash'|'files.duplicate'|'files.transferStatus'|'mirai:clipboardFiles'|'clipboard.writeText'|'files.mkdir'|'files.rename'|'files.nameStatus'|'files.watch'|'git.status'|'explorer.view.read'|'explorer.view.save'|'editor.open'|'files.reveal'|'workspace.delete'|'workspace.deletionStatus'|'cleanup.policy'|'cleanup.setPolicy'|'worktree.remove'|'cleanup.preview'|'cleanup.confirm'|'cleanup.status'|'memory.read'|'archive.state'|'archive.preview'|'workspace.archive'|'workspace.restore'|'memory.dismiss'|'memory.approve'|'memory.generate'|'session.end'|'session.resume'|'session.lifecycle'|'session.decideTitle'|'worktree.retry'|'worktree.useLocal'|'workspace.reorderProjects'|'workspace.name'|'workspace.rename'|'sidebar.order.read'|'sidebar.order.save'|'workspace.checkFolder'|'workspace.verifyAccess'|'workspace.preview'|'workspace.created'|'project.remove'|'project.pulls'|'project.fetch'|'project.pull'|'project.details'|'project.editor'|'workspace.create'|'workspace.addProjects'|'providers.loginRead'|'providers.loginWrite'|'providers.loginClose'|'providers.login'|'providers.loginStatus'|'catalog.list'|'project.branches'|'project.initialCommit'|'project.save'|'mirai:pickFolders'|'providers.detect'|'providers.status'|'providers.models'|'preferences:save'|'usage.read'|'desktop.environments'|'desktop.subscribe'|WindowOperation|'navigation.read'|'session.create'|'terminal.create'|'tabs.created'|'session.rename'|'terminal.rename'|'session.name'|'terminal.list'|'draft.read'|'draft.save'|'draft.put'|'draft.saveUntitled'|'files.list'|'files.create'|'files.read'|'workspace.projects'
export type ActionReport={
  provider?:ProviderName
  intent:'updateAction'|'updateCheck'|'settings'|'mcpPanel'|'skillsPanel'|'statusPanel'|'requestResponse'|'handoff'|'modelPicker'|'sessionMode'|'queue'|'suggestions'|'attachment'|'composer'|'subagent'|'toolDetail'|'chatBlock'|'chatLink'|'timeline'|'agentReconnect'|'history'|'checks'|'advice'|'conflict'|'base'|'diff'|'changes'|'contentFind'|'sendSelection'|'compareDraft'|'dataQuery'|'imagePreview'|'markdown'|'fileDocument'|'terminalView'|'terminalList'|'terminalClose'|'treeSearch'|'treeTrash'|'treeTransfer'|'treeName'|'treeRead'|'explorerView'|'explorerRoot'|'activityDeletion'|'worktreeCleanup'|'activityMemory'|'activityArchive'|'sessionLifecycle'|'sidebarRename'|'titleDecision'|'preparation'|'projectManagement'|'activityRename'|'sidebarOrder'|'directoryAccess'|'workspaceCreation'|'projectRemoval'|'projectPulls'|'projectSync'|'projectDetails'|'projectBranch'|'projectFolder'|'projectCatalog'|'agentLogin'|'agentDetection'|'guideProject'|'guideAccess'|'guide'|'subscription'|'service'|'startup'|'windowAction'|'createSession'|'createTerminal'|'renameTab'|'checkDraft'|'saveDraft'|'discardDraft'|'saveCopy'|'saveAs'
  operation:RecoveryOperation;cause:string;outcome:'unknown'|'unchanged'|'unavailable'|'changed'
  attempts:{operation:RecoveryOperation;result:'ok'|'failed'}[]
}
export function arrangement(strip:TabStrip){
  const {focus,ratio,rowRatio,split,groups}=layoutFor(strip)
  return JSON.stringify([focus,ratio,rowRatio??.5,split,groups.map(({id,selected,keys})=>[id,selected,keys])])
}
type Pending={issue:TabIssue; opening?:{open:WorkspaceTab;group?:TabGroupId}; layout?:LayoutEdit; desired?:TabStrip; before?:TabStrip; remember?:boolean; error:unknown}
export class TabRecovery {
  history:ClosedTab[]=[]
  pending=new Map<string,Pending>()
  issues(){return [...this.pending.values()].map(item=>item.issue)}
  // Any authoritative read can settle an earlier write, including one with a lost reply.
  confirm(state:TabStrip,verified?:TabIssue){
    const open=new Set(state.tabs.map(tabKey))
    this.history=updateHistory(this.history,state,state)
    for(const [id,item] of this.pending){
      const {issue,before,remember}=item
      if(!issue.key){
        if(issue.intent==='loadTabs' || item.desired && arrangement(item.desired)===arrangement(state))
          this.pending.delete(id)
        else if(issue.outcome==='unknown' || issue.retryLayout){
          // A stale anchor, changed focus or new tab invalidates replay.
          const retryLayout=!!(item.layout && before && item.desired && arrangement(before)===arrangement(state))
          if(issue.outcome==='unknown' || !retryLayout)item.issue={...issue,outcome:'unchanged',retryLayout,
            attempts:issue===verified ? issue.attempts : [...issue.attempts,{operation:'tabs.read',result:'ok'}]}
        }
        continue
      }
      const present=open.has(issue.key)
      if(present===(issue.intent==='reopenTab'||issue.intent==='openTab')){
        if(!present && before){
          forgetTabViews(issue.key)
          if(remember)this.history=updateHistory(this.history,before,state,issue.key)
        }
        this.pending.delete(id)
      }else if(issue.outcome==='unknown'){
        item.issue={...issue,outcome:present?'confirmedOpen':'confirmedClosed',
          attempts:issue===verified ? issue.attempts : [...issue.attempts,{operation:'tabs.read',result:'ok'}]}
      }
    }
  }
}

export type RecoveryPanel='navigation'|'files'|'changes'

// The service validates the entire strip. A cause describes the set, never
// necessarily the file the user closed. An uncertain write needs a read first.
export function tabGuidance({cause,operation,outcome,tab}:TabIssue):{
  panel?:RecoveryPanel; hint?:TextKey
}{
  if(operation==='draft.list' || outcome==='unknown' && operation!=='tabs.read')return {}
  switch(cause){
    case 'invalidDiffTab':return {panel:'changes',hint:'tabsReviewDiff'}
    case 'invalidSubagentTab':return {panel:'navigation',hint:'tabsReviewTask'}
    case 'invalidTabPath':return {panel:'files',hint:'tabsReviewPath'}
    case 'invalidTabSelection':return {hint:'tabsReviewSelection'}
    case 'invalidTabType':return {hint:'tabsReviewType'}
    case 'invalidTabs':return {hint:'tabsReviewLayout'}
    case 'sessionUnavailable':return {panel:'navigation',hint:outcome==='unavailable'?'tabSessionGone':'tabsReviewSession'}
    case 'tabBelongsToAnotherActivity':return {panel:'navigation',hint:'tabsReviewOwner'}
    case 'tabRevisionChanged':return {hint:'tabsReviewRevision'}
    case 'unknownActivity':return {panel:'navigation',hint:'tabsReviewActivity'}
    case 'checkoutUnavailable':
    case 'checkoutUnavailableInThisActivity':return {panel:operation==='git.status'?'changes':'files',hint:'tabsReviewCheckout'}
    case 'activityFolderUnavailable':return {panel:'files',hint:'tabsReviewFolder'}
    case 'pathOutsideTheSelectedArea':return {panel:'files',hint:'tabsReviewOutside'}
    case 'gitStatus':return {panel:'changes',hint:'tabsReviewGit'}
    case 'terminalUnavailableForThisTarget':return {panel:'navigation',hint:'tabsReviewTerminal'}
    case 'ENOSPC':return operation==='tabs.save'?{hint:'tabDiskFull'}:{}
    case 'EACCES':return operation==='tabs.save'?{hint:'tabsReviewAccess'}:
      {panel:operation==='files.list'?'files':undefined,hint:'tabsReviewReadAccess'}
    case 'unknown':if(operation==='tabs.save')return {hint:'tabsReviewStorage'}
  }
  if(outcome==='unavailable'){
    if(tab?.kind==='file')return {panel:'files'}
    if(tab?.kind==='diff')return {panel:'changes'}
    if(tab?.kind==='terminal')return {panel:'navigation',hint:'tabsReviewTerminal'}
  }
  return {}
}
