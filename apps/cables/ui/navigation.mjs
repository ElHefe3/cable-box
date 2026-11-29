// Each active screen has a native history entry. Inactive tab stacks live in memory.
export function startNavigation({ main, heading, render }) {
  const root = { tab: "items", stack: [{ name: "items", key: 1 }], overlays: [] };
  const tabs = {
    items: root.stack,
    boxes: [{ name: "boxes", key: 2 }],
  };
  const positions = new Map();
  let current = history.state?.cables ?? root;
  let switching;
  // Set by the app: returns true to stop a Back (unsaved edits the person declined to discard).
  let blocker = null;
  let nextKey = Math.max(2, ...current.stack.map(({ key }) => key), ...current.overlays.map(({ key }) => key));
  tabs[current.tab] = current.stack;
  history.replaceState({ cables: current }, "", urlFor(current));
  history.scrollRestoration = "manual";

  const frame = (state) => state.overlays.at(-1) ?? state.stack.at(-1);
  const depth = (state) => state.stack.length - (state.tab === "items" ? 1 : 0) + state.overlays.length;
  const newFrame = (name, id) => ({ name, id, key: ++nextKey });
  function urlFor(state) {
    const target = state.overlays.at(-1) ?? state.stack.at(-1);
    const hash = target.name === "items" ? "" : `#${target.name}`;
    return location.pathname + location.search + hash;
  }

  function remember(trigger = document.activeElement) {
    const { key } = frame(current);
    const focus = trigger?.closest?.("[data-focus]")?.dataset.focus ?? positions.get(key)?.focus;
    positions.set(key, { scroll: main.scrollTop, focus });
  }

  function display(state, moveFocus = true) {
    current = state;
    tabs[state.tab] = state.stack;
    nextKey = Math.max(nextKey, ...state.stack.map(({ key }) => key), ...state.overlays.map(({ key }) => key));
    const target = frame(state);
    render(target, { tab: state.tab, overlay: state.overlays.length > 0, canBack: state.stack.length > 1 || state.overlays.length > 0 });
    const saved = positions.get(target.key);
    main.scrollTop = saved?.scroll ?? 0;
    if (moveFocus) {
      const control = saved?.focus && Array.from(document.querySelectorAll("[data-focus]"))
        .find((element) => element.dataset.focus === saved.focus && !element.closest("[hidden]"));
      (control || heading).focus({ preventScroll: true });
    }
  }

  function push(state) {
    history.pushState({ cables: state }, "", urlFor(state));
  }

  window.addEventListener("popstate", ({ state }) => {
    if (switching) {
      const destination = switching;
      switching = undefined;
      // Replace the forward branch with the other tab's saved path from Items root.
      const first = destination.tab === "items" ? 2 : 1;
      for (let i = first; i <= destination.stack.length; i++) {
        push({ ...destination, stack: destination.stack.slice(0, i) });
      }
      display(destination);
      return;
    }
    // System Back (gesture, hardware key, history) lands here as well as the header arrow. If the app
    // blocks it, put the entry we just left back so the next Back asks again.
    if (blocker?.()) {
      push(current);
      return;
    }
    remember();
    display(state?.cables ?? root);
  });

  display(current, false);
  return {
    setBlocker(fn) { blocker = fn; },
    // Rebuild the screen that is showing (its data changed) without moving focus or losing the scroll.
    rerender() { remember(); display(current, false); },
    open(name, { id, overlay = false, trigger } = {}) {
      if (switching || (frame(current).name === name && frame(current).id === id)) return;
      remember(trigger);
      const earlier = current.overlays.findIndex((entry) => entry.name === name && entry.id === id);
      if (earlier !== -1) {
        history.go(earlier + 1 - current.overlays.length);
        return;
      }
      const target = newFrame(name, id);
      const destination = overlay || current.overlays.length
        ? { ...current, overlays: [...current.overlays, target] }
        : { ...current, stack: [...current.stack, target] };
      push(destination);
      display(destination);
    },
    tab(tab, trigger) {
      if (switching) return;
      if (tab === current.tab) {
        if (current.overlays.length) history.go(-current.overlays.length);
        return;
      }
      // A tab activation must not replace the saved list selection with the tab button.
      remember(trigger === document.activeElement ? null : undefined);
      const destination = { tab, stack: tabs[tab], overlays: [] };
      if (depth(current)) {
        switching = destination;
        history.go(-depth(current));
      } else {
        for (let i = 1; i <= destination.stack.length; i++) {
          push({ ...destination, stack: destination.stack.slice(0, i) });
        }
        display(destination);
      }
    },
    back() {
      if (!switching && depth(current)) history.back();
    },
  };
}
