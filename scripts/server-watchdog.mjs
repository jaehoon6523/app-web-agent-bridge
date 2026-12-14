import { performance } from "node:perf_hooks";

// Runs in the supervisor process: a timer in the blocked server cannot report a stall.
/** @param {any} child @param {(event:any)=>void} record @param {any} [options] */
export function watchServerProcess(child, record, { intervalMs=250, staleMs=1500, onHeartbeat } = {}) {
  let silenceSince = performance.now();
  let starting = true;
  let missing = null;
  let startupWarning = null;
  let lastStage = "process.starting";
  let lastTick = performance.now();
  let request = {};
  function message(event) {
    if (!event || typeof event.type !== "string") return;
    // A listener can become ready before the child sends its first heartbeat.
    // Split the observation window once. Readiness is not a recovery signal.
    if (event.type === "server.listening" && starting) {
      const now = performance.now();
      checkSilence(now);
      // Keep startup duration separate even if recovery arrives during a request.
      startupWarning = missing && { ...missing, endedAt:now };
      missing = null;
      starting = false;
      silenceSince = now;
      lastStage = event.type;
    }
    if (event.type === "heartbeat") {
      starting = false;
      const now = performance.now();
      // The heartbeat can arrive after the threshold but before the next timer tick.
      if (!observerDelayed || event.loopDelayMs >= staleMs) checkSilence(now);
      observerDelayed = false;
      onHeartbeat?.(event);
      for (const warning of [startupWarning, missing]) {
        if (warning) record({ type:"watchdog.resumed", silenceMs:(warning.endedAt ?? now)-warning.since,
          loopDelayMs:event.loopDelayMs, deliveryLagMs:Number.isFinite(event.monotonicMs) ? Math.max(0,performance.timeOrigin+now-event.monotonicMs) : null, ...warning.context });
      }
      if (!missing && event.loopDelayMs >= staleMs) {
        record({ type:"event-loop.delay", loopDelayMs:event.loopDelayMs, lastStage, ...request });
      }
      startupWarning = missing = null;
      silenceSince = now;
      return;
    }
    if (event.requestId !== undefined) starting = false;
    if (event.type === "request.received" || event.type === "request.express") {
      lastStage = event.type;
      request = {requestId:event.requestId, route:event.route};
    }
    if (/^(?:runtime|preparation)\.initialization\.|^preparation\.mutation\.|^state\.|^persistence\./u.test(event.type)) {
      lastStage = event.type;
      if (event.requestId !== undefined) request = {requestId:event.requestId,route:event.route};
    }
    record(event);
  }
  child.on("message", message);
  let observerDelayed = false;
  function checkSilence(now) {
    const silenceMs = now-silenceSince;
    if (!missing && silenceMs >= staleMs) {
      // Preserve attribution even if another request arrives before recovery.
      missing = { since:silenceSince, context:{ lastStage, ...request } };
      record({ type:"watchdog.unresponsive", silenceMs, ...missing.context });
    }
  }
  const timer = setInterval(() => {
    const now=performance.now(), gap=now-lastTick;
    lastTick=now;
    if (!missing && now-silenceSince>=staleMs && gap>=Math.max(intervalMs,staleMs-intervalMs)) {
      observerDelayed = true;
      record({type:"watchdog.observerDelayed", silenceMs:now-silenceSince, watchdogTickDelayMs:Math.max(0,gap-intervalMs), lastStage,...request});
      return;
    }
    observerDelayed = false;
    checkSilence(now);
  }, intervalMs);
  return () => { clearInterval(timer); child.off("message", message); };
}
