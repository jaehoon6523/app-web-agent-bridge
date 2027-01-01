import { isDeepStrictEqual } from "node:util";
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
        detachedQueryProtocol:message.payload.detachedQueryProtocol,
        parkedReloadProtocol, pendingReloadProtocol:message.payload?.pendingReloadProtocol, liveQueryReloadProtocol:message.payload?.liveQueryReloadProtocol, extensionIdentity };
    }
  });
  return () => transport?.authenticated ? peer : null;
}

export function reloadExtension(transport, previous, version, { expectedParkedBuildId = null, expectedBuildId = null, confirmQuery = null, confirmDetached = null } = {}) {
  const requestId = randomUUID();
  return new Promise((resolve, reject) => {
    const pending = Boolean(expectedParkedBuildId && previous.pendingReloadProtocol === 2);
    const live = pending && previous.liveQueryReloadProtocol === 1 && typeof confirmQuery === "function";
    const allowDetached = pending && previous.detachedQueryProtocol===1 && typeof confirmDetached==="function";
    let detached, ledger;
    let proof, verifyingBoot, checking = false, finished = false;
    let reservedDelivery = null;
    let parkedSha256 = null;
    const cancel = () => {
      try { transport.send({type:"controller.extension.reload", requestId, payload:{phase:"CANCEL"}}); } catch {}
    };
    const finish = (error, result = undefined) => {
      finished = true;
      clearTimeout(deadline);
      transport.off("message", onMessage);
      if (error) reject(error); else resolve(result);
    };
    let accepted = false;
    const onMessage = async message => {
      if (message.type === "extension.reload.result" && message.requestId === requestId) {
        if (message.payload?.status === "QUERY_VERIFIED" && verifyingBoot) {
          if (!transport.authenticated || message.payload.bootId !== verifyingBoot
            || message.payload.parkedSha256 !== parkedSha256 || !isDeepStrictEqual(message.payload.proof,proof)) {
            return finish(new Error("Live query document or response changed during reload."));
          }
          return finish(null,{status:"RELOADED",bootId:verifyingBoot,parkedDeliveriesVerified:true,liveQueryVerified:true});
        }
        if (message.payload?.status === "READY" && (checking || accepted)) return;
        if (message.payload?.status === "BUSY") {
          const detail = message.payload.reason;
          finish(null, {status:"BUSY", reason:expectedParkedBuildId
            && ["PARKED_DELIVERIES_CHANGED", "PARKED_DELIVERIES_UNVERIFIED"].includes(detail) ? detail : "EXTENSION_DELIVERY"});
        }
        else if (message.payload?.status === "READY" && !accepted) {
          if (expectedParkedBuildId) {
            if (pending) {
              reservedDelivery = message.payload.currentDeliveryId;
              if (message.payload.pendingReloadProtocol !== 2 ||
                !(reservedDelivery === null || (typeof reservedDelivery === "string" && reservedDelivery.length))) {
                cancel();
                return finish(new Error("Pending delivery reservation was not confirmed."));
              }
            }
            parkedSha256 = message.payload.parkedSha256;
            if (!/^[a-f0-9]{64}$/u.test(parkedSha256 ?? "")) {
              cancel();
              return finish(new Error("Reserved parked delivery fingerprint was not confirmed."));
            }
          }
          proof = message.payload.proof;
          detached = message.payload.detached;
          if (detached) {
            checking=true;
            if (allowDetached && !proof && detached.turnId===reservedDelivery && detached.digest===parkedSha256) {
              try { ledger=await confirmDetached(detached); } catch { ledger=null; }
            }
            if (finished) return;
            if (!ledger || !transport.authenticated) {
              cancel();
              return finish(new Error("Detached query ledger not confirmed."));
            }
          }
          if (proof) {
            checking = true;
            let confirmed = false;
            try {
              confirmed = live && reservedDelivery && proof.turnId === reservedDelivery && proof.chromeDocumentId
                && proof.assistantId && /^[a-f0-9]{64}$/u.test(proof.body) && await confirmQuery(proof);
            } catch { /* A missing or unreadable ledger cannot authorize a live handoff. */ }
            if (finished) return;
            if (confirmed !== true || !transport.authenticated) {
              cancel();
              return finish(new Error("Live query submission could not be verified."));
            }
          }
          accepted = true;
          try { transport.send({type:"controller.extension.reload", requestId, payload:{phase:"COMMIT"}}); }
          catch (error) { cancel(); finish(error); }
        }
        else finish(new Error("Extension rejected the reload."));
      }
      if (message.type === "extension.hello" && transport.authenticated && accepted && message.payload?.bootId !== previous.bootId
        && typeof message.payload?.bootId === "string") {
        if (message.payload.version !== version) return finish(new Error("Reloaded extension reported a different version."));
        if (expectedBuildId && message.payload.buildId !== expectedBuildId) {
          return finish(new Error("Reloaded extension reported a different build."));
        }
        if (expectedParkedBuildId && (message.payload.buildId !== expectedParkedBuildId
          || message.payload.extensionIdentity !== previous.extensionIdentity || message.payload.parkedReloadProtocol !== 1
          || (pending ? message.payload.pendingReloadProtocol !== 2 || (detached
            ? message.payload.detachedQueryProtocol!==1 || !isDeepStrictEqual(message.payload.detachedQuery,detached)
            : message.payload.pendingReloadSha256 !== parkedSha256)
            : message.payload.parkedReloadSha256 !== parkedSha256)
          || message.payload.currentDeliveryId !== reservedDelivery
          || message.payload.busy !== false)) return finish(new Error("Preserved parked delivery reconnect was not confirmed."));
        if (detached) {
          let after;
          try { after=await confirmDetached(detached); } catch { after=null; }
          if (!transport.authenticated || !isDeepStrictEqual(after,ledger))
            return finish(new Error("Detached query changed during reload."));
        }
        if (proof) {
          if (verifyingBoot || message.payload.liveQueryReloadProtocol !== 1) {
            return finish(new Error("Live query verification protocol unavailable on reconnect."));
          }
          verifyingBoot = message.payload.bootId;
          try {
            transport.send({type:"controller.extension.reload",requestId,
              payload:{phase:"VERIFY_QUERY",chromeDocumentId:proof.chromeDocumentId}});
          } catch (error) { finish(error); }
          return;
        }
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
      ...(expectedParkedBuildId ? {payload:{preserveParked:true,...(allowDetached ? {detachedQueryProtocol:1} : {}),
        ...(live ? {liveQueryReloadProtocol:1} : {}),...(pending ? {pendingReloadProtocol:2} : {})}} : {})}); }
    catch (error) { finish(error); }
  });
}
