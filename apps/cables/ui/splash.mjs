// Launch animation: plays once over the app, then fades out. The app loads underneath, so this never delays it.
const overlay = document.getElementById("splash");
const MAX_MS = 3500;

function dismiss() {
  if (!overlay || overlay.dataset.done) return;
  overlay.dataset.done = "1";
  overlay.classList.add("splash--leaving");
  setTimeout(() => overlay.remove(), 350);
}

async function play() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Only in the app (or a browser opened with ?splash), so the dev harness and tests are not covered by it.
  const wanted = window.__TAURI__ || new URLSearchParams(location.search).has("splash");
  if (!overlay || reduced || !wanted || !window.lottie) return dismiss();
  const theme = document.documentElement.dataset.theme;
  const dark = theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  try {
    const data = await (await fetch(dark ? "assets/splash-dark.json" : "assets/splash.json")).json();
    const animation = window.lottie.loadAnimation({ container: overlay.querySelector(".splash__art"), renderer: "svg", loop: false, autoplay: true, animationData: data });
    animation.addEventListener("complete", () => setTimeout(dismiss, 250));
    overlay.addEventListener("click", dismiss);
    setTimeout(dismiss, MAX_MS);
  } catch {
    dismiss();
  }
}

void play();
