// The list keeps itself current: it refreshes on a timer while the app is on screen, quickly while the agent
// is working on something and slowly otherwise, and straight away when the app comes back to the front.
export const BUSY_MS = 8000, IDLE_MS = 30000;

export function createRefreshSchedule(refresh, timers = globalThis) {
  let timer, visible = true, busy = false;
  function reschedule() {
    if (timer !== undefined) timers.clearTimeout(timer);
    timer = undefined;
    if (!visible) return;
    timer = timers.setTimeout(async () => {
      timer = undefined;
      try { await refresh(); } finally { reschedule(); }
    }, busy ? BUSY_MS : IDLE_MS);
  }
  return {
    update(items) { busy = items?.some(item => ["identifying", "queued", "uploading"].includes(item.status) || item.job_status === "queued") ?? false; reschedule(); },
    visibility(shown) { visible = shown; reschedule(); if (shown) return refresh(); },
  };
}
