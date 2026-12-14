import { randomUUID } from "node:crypto";
import { isUncertainDeliveryState } from "../../persistence/delivery-state.js";

export function hasUnsettledDeliveries({ contexts, runs, discussionStore }) {
  return contexts.some(context => context.webSession?.activeDeliveryId
    || context.deliveries?.some(delivery => delivery.processingState === "ACK_PENDING"))
    || runs.some(run => run.conversationBindings?.some(binding => binding.activeDeliveryId)
      || run.webDeliveryReceipts?.some(receipt => receipt.state === "ACK_PENDING"))
    || discussionStore.listRuns().some(run => discussionStore.listAgentSessions(run.runId).some(session => session.activeTurnId)
      || discussionStore.listDeliveries?.(run.runId).some(delivery => isUncertainDeliveryState(delivery.state)));
}

export function observeExtensionRelease(transport) {
  let peer = null;
  transport?.on("state", state => { if (!state.authenticated) peer = null; });
  transport?.on("message", message => {
    if (message.type === "extension.hello") {
      const { version, buildId, bootId, reloadProtocol, parkedReloadProtocol, extensionIdentity } = message.payload ?? {};
      peer = { version, buildId:typeof buildId === "string" ? buildId : null, bootId, reloadProtocol,
        parkedReloadProtocol, extensionIdentity };
    }
  });
  return () => transport?.authenticated ? peer : null;
}

export function reloadExtension(transport, previous, version, { expectedParkedBuildId = null } = {}) {
  const requestId = randomUUID();
  return new Promise((resolve, reject) => {
    let parkedSha256 = null;
    const cancel = () => {
      try { transport.send({type:"controller.extension.reload", requestId, payload:{phase:"CANCEL"}}); } catch {}
    };
    const finish = (error, result = undefined) => {
      clearTimeout(deadline);
      transport.off("message", onMessage);
      if (error) reject(error); else resolve(result);
    };
    let accepted = false;
    const onMessage = message => {
      if (message.type === "extension.reload.result" && message.requestId === requestId) {
        if (message.payload?.status === "BUSY") {
          const detail = message.payload.reason;
          finish(null, {status:"BUSY", reason:expectedParkedBuildId
            && ["PARKED_DELIVERIES_CHANGED", "PARKED_DELIVERIES_UNVERIFIED"].includes(detail) ? detail : "EXTENSION_DELIVERY"});
        }
        else if (message.payload?.status === "READY" && !accepted) {
          if (expectedParkedBuildId) {
            parkedSha256 = message.payload.parkedSha256;
            if (!/^[a-f0-9]{64}$/u.test(parkedSha256 ?? "")) {
              cancel();
              return finish(new Error("Reserved parked delivery fingerprint was not confirmed."));
            }
          }
          accepted = true;
          try { transport.send({type:"controller.extension.reload", requestId, payload:{phase:"COMMIT"}}); }
          catch (error) { finish(error); }
        }
        else finish(new Error("Extension rejected the reload."));
      }
      if (message.type === "extension.hello" && transport.authenticated && accepted && message.payload?.bootId !== previous.bootId
        && typeof message.payload?.bootId === "string") {
        if (message.payload.version !== version) return finish(new Error("Reloaded extension reported a different version."));
        if (expectedParkedBuildId && (message.payload.buildId !== expectedParkedBuildId
          || message.payload.extensionIdentity !== previous.extensionIdentity || message.payload.parkedReloadProtocol !== 1
          || message.payload.parkedReloadSha256 !== parkedSha256 || message.payload.currentDeliveryId !== null
          || message.payload.busy !== false)) return finish(new Error("Preserved parked delivery reconnect was not confirmed."));
        finish(null, {status:"RELOADED", bootId:message.payload.bootId,
          ...(expectedParkedBuildId ? { parkedDeliveriesVerified:true } : {})});
      }
    };
    const deadline = setTimeout(() => {
      cancel();
      finish(new Error("Extension reload or authenticated reconnect was not confirmed."));
    }, 30_000);
    transport.on("message", onMessage);
    try { transport.send({type:"controller.extension.reload", requestId,
      ...(expectedParkedBuildId ? {payload:{preserveParked:true}} : {})}); }
    catch (error) { finish(error); }
  });
}
