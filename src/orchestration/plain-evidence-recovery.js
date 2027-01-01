export function createPlainEvidenceRecoveryScope() {
  let current = null;
  return {
    get current() { return current; },
    async run(record, action) {
      if (current) throw Object.assign(new Error("Plain evidence recovery is already active."), {code:"EVIDENCE_RECOVERY_BUSY"});
      current = record;
      try { return await action(); }
      finally { current = null; }
    },
  };
}
