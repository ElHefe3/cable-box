export function createRefreshSchedule(refresh, timers = globalThis) {
  let timer, visible = true, pending = false;
  function reschedule() {
    if (timer !== undefined) timers.clearTimeout(timer);
    timer = undefined;
    if (visible && pending) timer = timers.setTimeout(async () => {
      timer = undefined;
      await refresh();
    }, 15000);
  }
  return {
    update(items) { pending = items?.some(item => item.status === "identifying") ?? false; reschedule(); },
    visibility(shown) { visible = shown; reschedule(); if (shown) return refresh(); },
  };
}
