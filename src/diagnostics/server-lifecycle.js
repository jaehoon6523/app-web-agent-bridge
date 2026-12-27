import process from "node:process";

export function installServerLifecycle(bridge, report, pendingStages, failedStages) {
  let shutdownPromise;
  function gracefulShutdown(reason) {
    if (shutdownPromise) return shutdownPromise;
    shutdownPromise = (async () => {
      console.log(`\nReceived ${reason}; shutting down.`);
      // Preserve bounded production shutdown; only the failure path forces exit.
      const failsafe = setTimeout(() => {
        console.error("Graceful shutdown deadline exceeded.");
        report({type:"shutdown.http.inventory", ...bridge.socketInventory("deadline")});
        report({type:"shutdown.deadline", pendingStages:[...pendingStages], failedStages:[...failedStages],
          activeResources:process.getActiveResourcesInfo().reduce((counts, type) => {
            counts[type] = (counts[type] ?? 0) + 1; return counts;
          }, {})});
        process.exit(1);
      }, 5000);
      failsafe.unref();
      try {
        await bridge.close();
        report({type:"shutdown.bridge.done"});
        process.exitCode = 0;
      } catch (error) {
        console.error("Shutdown error:", error);
        process.exitCode = 1;
      } finally {
        // Keep the unrefed deadline armed through rejection or leaked handles.
        process.off("SIGINT", onSigint);
        process.off("SIGTERM", onSigterm);
        process.off("message", onProcessMessage);
        // Release the IPC channel after resources close; let Node drain naturally.
        report({type:"shutdown.ipc.start", connected:process.connected ?? false});
        if (process.connected) process.disconnect();
        report({type:"shutdown.ipc.done"});
      }
    })();
    return shutdownPromise;
  }
  const onSigint = () => void gracefulShutdown("SIGINT");
  const onSigterm = () => void gracefulShutdown("SIGTERM");
  const onProcessMessage = message => {
    if (message && typeof message === "object" && "type" in message && message.type === "bridge.shutdown") void gracefulShutdown("IPC");
    if (!process.env.BRIDGE_MANAGED_RELEASE || !message || typeof message !== "object") return;
    if (message.type === "bridge.update" && typeof message.version === "string"
      && /^\d+(?:\.\d+){1,3}$/u.test(message.version)) {
      void bridge.prepareUpdate(message.version, { expectedParkedBuildId:message.expectedParkedBuildId, expectedBuildId:message.buildId }).then(result => {
        process.send?.({type:"bridge.update.result", version:message.version, buildId:message.buildId, ...result});
        if (result.status === "RELOADED") void gracefulShutdown("UPDATE");
      }).catch(error => process.send?.({type:"bridge.update.result", version:message.version, buildId:message.buildId, status:"FAILED", reason:error.message}));
    }
    if (message.type === "bridge.release") {
      void bridge.prepareManagedRelease().then(() => process.send?.({type:"bridge.release.status", ...bridge.releaseStatus()}))
        .catch(() => process.send?.({type:"bridge.release.status", ...bridge.releaseStatus()}));
    }
  };
  process.once("SIGINT", onSigint);
  process.once("SIGTERM", onSigterm);
  if (process.connected) process.on("message", onProcessMessage);
}
