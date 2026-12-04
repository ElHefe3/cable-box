// The loading animation (a Lottie of three hopping dots). Reduced-motion users get the words alone.
let data;
const live = new Set();

function animation() { return data ??= fetch("assets/loading.json").then(response => response.json()); }

/** Starts the animation in every [data-loader] under root, and stops the ones whose screen has gone. */
export async function mountLoaders(root) {
  for (const entry of live) if (!entry.container.isConnected) { entry.player.destroy(); live.delete(entry); }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !window.lottie) return;
  for (const container of root.querySelectorAll("[data-loader]:not([data-started])")) {
    container.dataset.started = "";
    try {
      const player = window.lottie.loadAnimation({ container, renderer: "svg", loop: true, autoplay: true, animationData: await animation() });
      live.add({ container, player });
    } catch { /* The label next to it still says what is happening. */ }
  }
}
