import { CHATGPT_WEB_TARGET_PROVIDER } from "./provider-target.js";
import { readDeliveryPage } from "./delivery-page.js";
import { ExtensionStateError } from "./storage.js";

async function closeCreatedEmptyRoot(chromeApi, tabId, windowId, provider) {
  const skip = reason => ({ status:"SKIPPED", reason });
  try {
    const tab = await chromeApi.tabs.get(tabId);
    if (tab.windowId !== windowId || tab.pinned || tab.pendingUrl || tab.status === "loading"
      || provider.canonicalize(tab.url) !== provider.rootUrl) return skip("TAB_CHANGED");
    const page = await readDeliveryPage(chromeApi.tabs, tabId, true);
    if (page?.ok !== true || page.frameId !== 0 || !page.documentId || page.url !== provider.rootUrl
      || page.busy !== false || page.generating !== false || page.activeRequestId
      || page.composerEmpty !== true || page.attachmentsPresent !== false) return skip("EMPTY_IDLE_DOCUMENT_UNCONFIRMED");
    const current = await chromeApi.tabs.get(tabId);
    const recheck = await readDeliveryPage(chromeApi.tabs, tabId, true);
    if (current.windowId !== windowId || current.pinned || current.pendingUrl || current.status === "loading"
      || provider.canonicalize(current.url) !== provider.rootUrl || recheck?.documentId !== page.documentId
      || recheck?.frameId !== 0 || recheck?.composerEmpty !== true || recheck?.attachmentsPresent !== false
      || recheck?.busy !== false || recheck?.generating !== false || recheck?.activeRequestId) {
      return skip("DOCUMENT_CHANGED_DURING_CLEANUP");
    }
    await chromeApi.tabs.remove(tabId);
    return { status:"CLOSED", tabId, reason:"UNSENT_EMPTY_BRIDGE_CREATED" };
  } catch (error) {
    return skip(error?.code ?? "CLEANUP_UNCONFIRMED");
  }
}

export function conversationTabCandidates(tabs, provider, url, conversationId) {
  return tabs.filter(tab => [tab.url, tab.pendingUrl].some(value =>
    provider.canonicalize(value) === url && provider.conversationIdFromUrl(value) === conversationId));
}

function freshReviewWindow(regular, controllerUrl, provider) {
  const containing = url => regular.filter(window => window.tabs.some(tab =>
    !tab.pendingUrl && !tab.incognito && tab.url === url));
  if (controllerUrl) {
    const controller = new URL(controllerUrl);
    if (!["ws:", "wss:"].includes(controller.protocol)) return null;
    const dashboards = containing(`${controller.protocol === "ws:" ? "http:" : "https:"}//${controller.host}/`);
    if (dashboards.length) return dashboards.length === 1 ? dashboards[0].id : null;
  }
  // Existing tabs locate a window only. None of their documents are adopted.
  const starts = containing(provider.rootUrl);
  if (starts.length === 1) return starts[0].id;
  const conversations = regular.filter(window => window.tabs.some(tab => !tab.incognito && !tab.pendingUrl
    && provider.conversationIdFromUrl(provider.canonicalize(tab.url)) !== null));
  return conversations.length === 1 ? conversations[0].id : null;
}

async function inspectRootTabs(chromeApi, provider, windowId, stage, occupiedTabIds, selectedTabId, controllerUrl = null, criticWindow = null) {
  const fail = (code, message, details = {}) => {
    throw new ExtensionStateError(code, message, { stage, windowId, tabId:null, rootCount:null, ...details });
  };
  let windows, tabs;
  try {
    windows = await chromeApi.windows.getAll({ populate:true, windowTypes:["normal"] });
  } catch { fail("BROWSER_SCOPE_UNCONFIRMED", "Chrome window enumeration failed."); }
  try { tabs = await chromeApi.tabs.query({}); }
  catch { fail("ROOT_TAB_QUERY_FAILED", "Chrome tab enumeration failed."); }
  const regular = windows.filter(window => window.type === "normal" && window.incognito === false
    && Number.isSafeInteger(window.id) && Array.isArray(window.tabs));
  if (!regular.length) fail("BROWSER_SCOPE_UNCONFIRMED", "No regular window is available in the extension profile.");
  for (const window of regular) {
    const visible = tabs.filter(tab => tab.windowId === window.id);
    if (visible.length !== window.tabs.length || visible.some(tab =>
      !window.tabs.some(item => item.id === tab.id && item.url === tab.url && item.pendingUrl === tab.pendingUrl))) {
      fail("WEB_TAB_INVENTORY_CHANGED", "Chrome tabs changed during inspection.", { windowId:window.id });
    }
  }
  const candidates = selectedTabId === undefined ? tabs : tabs.filter(tab => tab.id === selectedTabId);
  const roots = conversationTabCandidates(candidates, provider, provider.rootUrl, null)
    .filter(tab => !occupiedTabIds.has(tab.id));
  if (roots.length > 1) fail("AMBIGUOUS", "More than one provider start tab is open.", { rootCount:roots.length });
  const root = roots[0] ?? null;
  let target = root?.windowId ?? windowId ?? (regular.length === 1 ? regular[0].id
    : selectedTabId === null ? freshReviewWindow(regular, controllerUrl, provider) : null);
  if (target === null) fail("ROOT_WINDOW_SELECTION_REQUIRED", "Choose the Chrome window for the start tab.", { rootCount:0 });
  // Never relocate a created tab during recheck, or infer a window from focus.
  if (criticWindow && selectedTabId === null && stage === "BEFORE_CREATE"
    && Number.isSafeInteger(windowId) && !windows.some(w => w.id === windowId)
    && !tabs.some(t => t.windowId === windowId)) {
    const prior = tabs.find(t => t.id === criticWindow.tabId);
    const matching = tabs.filter(t => [t.url,t.pendingUrl].some(value =>
      value?.split(/[?#]/u)[0] === criticWindow.conversationUrl));
    // Chrome can restore the acknowledged conversation under a different tab ID.
    // It locates the window only. Never adopt it as the new Judge document.
    const current = matching.length === 1 ? matching[0] : null;
    const live = current && (!prior || prior === current) && !occupiedTabIds.has(current.id)
      && !current.incognito && !current.pendingUrl && current.windowId === criticWindow.windowId
      && current.url === criticWindow.conversationUrl;
    const closed = criticWindow.closed === true && !prior && !matching.length && regular.length === 1;
    if (live || closed) target = criticWindow.windowId;
  }
  if (!regular.some(window => window.id === target)) {
    fail("BROWSER_SCOPE_UNCONFIRMED", "The target window is outside the verified windows.", { windowId:target, rootCount:roots.length });
  }
  const pendingCreatedRoot = stage === "RECHECK_CREATED" && provider.canonicalize(root?.pendingUrl) === provider.rootUrl
    && (!root.url || root.url === "about:blank" || provider.canonicalize(root.url) === provider.rootUrl);
  if (root && !pendingCreatedRoot && (root.pendingUrl || provider.canonicalize(root.url) !== provider.rootUrl)) {
    fail("WEB_TAB_INVENTORY_CHANGED", "The start tab is navigating.", { windowId:target, tabId:root.id, rootCount:1 });
  }
  return { windowId:target, root };
}

export async function createConversationBootstrapTab(chromeApi, waitForContentScript, provider = CHATGPT_WEB_TARGET_PROVIDER,
  windowId = null, onCreated = null, occupiedTabIds = new Set(), createFresh = false, reportStage = () => {}, controllerUrl = null, criticWindow = null) {
  reportStage("TAB_DISCOVERY");
  const before = await inspectRootTabs(chromeApi, provider, windowId, "BEFORE_CREATE", occupiedTabIds,
    createFresh ? null : undefined, createFresh ? controllerUrl : null, criticWindow);
  if (before.root) return before.root;
  reportStage("TAB_CREATE");
  const created = await chromeApi.tabs.create({ url:provider.rootUrl, active:true, windowId:before.windowId });
  if (!Number.isSafeInteger(created?.id)) return null;
  const verifyCreatedRoot = async stage => {
    reportStage("DOCUMENT_RECHECK");
    const observed = await inspectRootTabs(chromeApi, provider, before.windowId, stage, occupiedTabIds,
      createFresh ? created.id : undefined);
    if (observed.windowId !== before.windowId || observed.root?.id !== created.id) {
      throw new ExtensionStateError("WEB_TAB_INVENTORY_CHANGED", "The created tab changed before binding.",
        { stage, windowId:before.windowId, tabId:created.id, rootCount:observed.root ? 1 : 0 });
    }
    return observed.root;
  };
  try {
    reportStage("OWNERSHIP_REGISTER");
    await onCreated?.(created);
    if (createFresh && created.windowId === before.windowId) {
      // Chrome can select a new tab without foregrounding its window.
      reportStage("WINDOW_FOCUS");
      await chromeApi.windows.update(before.windowId, { focused:true });
    }
  // A first ChatGPT tab in this profile has remained without a usable composer for >50s.
  // Keep the root wait bounded, with room inside the matching 120s session request.
  const deadline = Date.now() + 110_000;
    let readiness;
    reportStage("CONTENT_SCRIPT_LOAD");
    try { readiness = await waitForContentScript(created.id, Math.max(1, deadline - Date.now()), true, provider.rootUrl); }
    catch (error) {
      if (error?.code !== "WEB_DOCUMENT_CHANGED") throw error;
      // Chrome can invalidate readiness during the newly created tab's first navigation.
      await verifyCreatedRoot("RECHECK_CREATED");
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw error;
      readiness = await waitForContentScript(created.id, remaining, true, provider.rootUrl);
    }
    const verified = await verifyCreatedRoot("AFTER_CREATE");
    if (readiness && typeof readiness === "object") {
      const result = { ...verified };
      Object.defineProperty(result, "bootstrapReadiness", { value:readiness, enumerable:false });
      return result;
    }
    return verified;
  } catch (error) {
    const tabCleanup = await closeCreatedEmptyRoot(chromeApi, created.id, before.windowId, provider);
    throw new ExtensionStateError(error?.code ?? "ROOT_TAB_CREATE_FAILED", error?.message ?? "The created tab did not become ready.", {
      ...(error?.details ?? {}), tabId:created.id, tabCleanup,
    });
  }
}

export function openSavedConversationTab(tabs, conversationUrl, windowId) {
  return tabs.create({ url:conversationUrl, active:true, windowId });
}
