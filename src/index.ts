import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

// UI Primitives & Helpers
export { DcWindow, type DcWindowOptions } from "./ui/dc-window.ts";
export { DcTabs, type DcTabsOptions, type DcTabItem } from "./ui/dc-tabs.ts";
export { DcSidebarCard, type DcSidebarCardOptions } from "./ui/dc-sidebar-card.ts";
export { openDcModal, type DcModalOptions } from "./ui/dc-modal.ts";
export { DcSearchInput, type DcSearchInputOptions } from "./ui/dc-search-input.ts";

// Bottom Bar Components & Helpers
export * from "./features/dc-sidebar/bottom-bar/index.ts";

// Core State & Machine
export { AgentVisualStateStore, type AgentState } from "./core/dc-agent-state/dc-agent-state.ts";

// Integrations
export { dcClipboard } from "./integrations/dc-clipboard/dc-clipboard.ts";
export { fetchJson, DcHttpError, DcHttpTimeoutError } from "./integrations/dc-http/dc-fetch.ts";
export { CliProxyClient } from "./integrations/dc-cliproxy/dc-cliproxy-client.ts";
import { DcNotifier, dcNotifier } from "./integrations/dc-notify/dc-notifier.ts";
export { DcNotifier, dcNotifier };
export const notifyHerdr = (title: string, body?: string): boolean => dcNotifier.notifyHerdr(title, body);
export { getGitChanges, parseGitStatus } from "./integrations/dc-git/dc-git.ts";

// Feature Extensions
import dcNotifyExtension from "./integrations/dc-notify/dc-notifier.ts";
import caritasExtension from "./features/dc-caritas/dc-caritas.ts";
import dcFaceExtension from "./features/dc-face/dc-face.ts";
import dcKeysExtension from "./features/dc-keys/dc-keys.ts";
import dcChangesExtension from "./features/dc-changes/dc-changes.ts";
import dcModelsExtension from "./features/dc-models/dc-models.ts";
import dcQuotaExtension from "./features/dc-quota/dc-quota.ts";
import dcStatusExtension from "./features/dc-status/dc-status.ts";
import dcBannerExtension from "./features/dc-banner/dc-banner.ts";
import dcUserExtension from "./features/dc-user/dc-user.ts";
import dcTitleExtension from "./features/dc-title/dc-title.ts";
import dcExitExtension from "./features/dc-exit/dc-exit.ts";
import dcPreviewExtension from "./features/dc-preview/dc-preview.ts";
import dcDoctorExtension from "./features/dc-doctor/dc-doctor.ts";
import dcReloadExtension from "./features/dc-reload/dc-reload.ts";
import dcToolBoxExtension from "./features/dc-tool-box/dc-tool-box.ts";
import dcUserBoxExtension from "./features/dc-user-box/dc-user-box.ts";
import dcMarkdownExtension from "./features/dc-markdown/dc-markdown.ts";
import dcSidebarExtension from "./features/dc-sidebar/dc-sidebar.ts";
import dcPromptExtension from "./features/dc-prompt/dc-prompt.ts";
import dcDialogsExtension from "./experimental/dc-dialogs-overlay/dc-dialogs.ts";
import dcHerdrAgentStateExtension from "./integrations/dc-herdr-agent-state/dc-herdr-agent-state.ts";
import dcNoTelemetryExtension from "./integrations/dc-no-telemetry/dc-no-telemetry.ts";
import dcEngramExtension from "./features/dc-engram/dc-engram.ts";
import { dcBodyExtension } from "./features/dc-body/dc-body.ts";
import { dcPlanExtension } from "./features/dc-plan/dc-plan.ts";
import dcAgentsExtension from "./features/dc-agents/dc-agents.ts";
import { registerDcGroundingTools } from "./features/dc-agents/tools/dc-grounding-tools.ts";
import dcWebsearchExtension from "./features/dc-websearch/dc-websearch.ts";
import dcGitSyncExtension from "./features/dc-git-sync/dc-git-sync.ts";
import dcContext7Extension from "./features/dc-context7/dc-context7.ts";
import dcPdfExtension from "./features/dc-pdf/dc-pdf.ts";
import dcBrowserExtension from "./features/dc-browser/dc-browser.ts";
import dcApiExtension from "./features/dc-api/dc-api.ts";
import dcServicesExtension from "./features/dc-services/dc-services.ts";
import dcYoutubeExtension from "./features/dc-youtube/dc-youtube.ts";
import dcAudioExtension from "./features/dc-audio/dc-audio.ts";
import dcTtsExtension from "./features/dc-tts/dc-tts.ts";
import dcDateExtension from "./features/dc-date/dc-date.ts";
import dcPreambleExtension from "./features/dc-preamble/dc-preamble.ts";
import dcCodegraphExtension from "./features/dc-codegraph/dc-codegraph.ts";
import dcScanGuardExtension from "./features/dc-scan-guard/index.ts";
import dcCheckpointExtension from "./features/dc-checkpoint/index.ts";
import dcHandoffExtension from "./features/dc-handoff/index.ts";
import dcGitGraphExtension from "./features/dc-git-graph/dc-git-graph.ts";
import dcSentinelExtension from "./features/dc-sentinel/index.ts";
import dcOwaspExtension from "./features/dc-owasp/index.ts";
import dcLazywebExtension from "./features/dc-lazyweb/index.ts";
import dcMobileExtension from "./features/dc-mobile/index.ts";
import dcStateMonitorExtension from "./core/dc-agent-state/index.ts";
import dcPtcExtension from "./features/dc-ptc/index.ts";
import dcApprovalExtension from "./features/dc-approval/index.ts";
import dcIceExtension from "./features/dc-ice/index.ts";
import dcTakeoverExtension from "./features/dc-takeover/index.ts";
import dcControlSupervisorExtension from "./features/dc-control/index.ts";
import dcTriageExtension from "./features/dc-triage/index.ts";

export const profileDuelExtension = dcFaceExtension;
export const dcFacesExtension = dcFaceExtension;
export const dcFaceAnimExtension = dcFaceExtension;

export {
  dcNotifyExtension,
  caritasExtension,
  caritasExtension as dcCaritasExtension,
  dcFaceExtension,
  dcKeysExtension,
  dcChangesExtension,
  dcModelsExtension,
  dcQuotaExtension,
  dcStatusExtension,
  dcBannerExtension,
  dcUserExtension,
  dcTitleExtension,
  dcExitExtension,
  dcPreviewExtension,
  dcDoctorExtension,
  dcReloadExtension,
  dcToolBoxExtension,
  dcUserBoxExtension,
  dcMarkdownExtension,
  dcSidebarExtension,
  dcPromptExtension,
  dcDialogsExtension,
  dcHerdrAgentStateExtension,
  dcNoTelemetryExtension,
  dcEngramExtension,
  dcBodyExtension,
  dcPlanExtension,
  dcAgentsExtension,
  dcWebsearchExtension,
  dcGitSyncExtension,
  dcContext7Extension,
  dcPdfExtension,
  dcBrowserExtension,
  dcApiExtension,
  dcServicesExtension,
  dcYoutubeExtension,
  dcAudioExtension,
  dcTtsExtension,
  dcDateExtension,
  dcPreambleExtension,
  dcCodegraphExtension,
  dcScanGuardExtension,
  dcCheckpointExtension,
  dcHandoffExtension,
  dcGitGraphExtension,
  dcSentinelExtension,
  dcOwaspExtension,
  dcLazywebExtension,
  dcMobileExtension,
  dcStateMonitorExtension,
  dcPtcExtension,
  dcApprovalExtension,
  dcIceExtension,
  dcTakeoverExtension,
  dcControlSupervisorExtension,
  dcTriageExtension,
};

export * from "./features/dc-engram/index.ts";
export * from "./features/dc-body/index.ts";
export * from "./features/dc-plan/index.ts";
export * from "./features/dc-agents/index.ts";
export * from "./features/dc-websearch/index.ts";
export * from "./features/dc-git-sync/index.ts";
export * from "./features/dc-context7/index.ts";
export * from "./features/dc-pdf/index.ts";
export * from "./features/dc-browser/index.ts";
export * from "./features/dc-api/index.ts";
export * from "./features/dc-services/index.ts";
export * from "./features/dc-youtube/index.ts";
export * from "./features/dc-audio/index.ts";
export * from "./features/dc-tts/index.ts";
export * from "./features/dc-date/index.ts";
export * from "./features/dc-codegraph/index.ts";
export * from "./features/dc-scan-guard/index.ts";
export * from "./features/dc-checkpoint/index.ts";
export * from "./features/dc-handoff/index.ts";
export * from "./features/dc-sentinel/index.ts";
export * from "./features/dc-owasp/index.ts";
export * from "./features/dc-lazyweb/index.ts";
export * from "./features/dc-mobile/index.ts";
export * from "./features/dc-ptc/index.ts";
export * from "./features/dc-approval/index.ts";
export * from "./features/dc-ice/index.ts";
export * from "./features/dc-takeover/index.ts";
export * from "./features/dc-control/index.ts";
export * from "./features/dc-triage/index.ts";

/**
 * Unified DC Studio Extension.
 * Registers the entire DC Studio ecosystem by executing all feature extensions.
 * Each registration is isolated so a single failing extension cannot abort the rest.
 */
export function dcStudioExtension(pi: ExtensionAPI, ctx?: ExtensionContext): void {
  const registrations: Array<(api: ExtensionAPI) => void> = [
    dcNoTelemetryExtension,
    dcStateMonitorExtension,
    dcNotifyExtension,
    caritasExtension,
    dcFaceExtension,
    dcKeysExtension,
    dcChangesExtension,
    dcModelsExtension,
    dcQuotaExtension,
    dcStatusExtension,
    dcBannerExtension,
    dcUserExtension,
    dcTitleExtension,
    dcExitExtension,
    dcPreviewExtension,
    dcDoctorExtension,
    dcReloadExtension,
    dcToolBoxExtension,
    dcUserBoxExtension,
    dcMarkdownExtension,
    dcSidebarExtension,
    dcPromptExtension,
    dcBodyExtension,
    dcPlanExtension,
    dcAgentsExtension,
    registerDcGroundingTools,
    dcWebsearchExtension,
    dcGitSyncExtension,
    dcContext7Extension,
    dcPdfExtension,
    dcBrowserExtension,
    dcApiExtension,
    dcServicesExtension,
    dcYoutubeExtension,
    dcAudioExtension,
    dcTtsExtension,
    dcDateExtension,
    dcPreambleExtension,
    dcCodegraphExtension,
    dcScanGuardExtension,
    dcCheckpointExtension,
    dcHandoffExtension,
    dcGitGraphExtension,
    dcHerdrAgentStateExtension,
    dcEngramExtension,
    dcSentinelExtension,
    dcOwaspExtension,
    dcLazywebExtension,
    dcMobileExtension,
    dcPtcExtension,
    dcApprovalExtension,
    dcIceExtension,
    dcTakeoverExtension,
    dcControlSupervisorExtension,
    dcTriageExtension,
    (api) => dcDialogsExtension(api, ctx),
  ];

  for (const register of registrations) {
    try {
      register(pi);
    } catch (err) {
      console.error(`[dc-studio] Extension registration failed (${register.name || "anonymous"}):`, err);
    }
  }
}

export default dcStudioExtension;
