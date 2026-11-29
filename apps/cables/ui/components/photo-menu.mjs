import { iconButton } from "./icons.mjs";

// One small vertical menu for adding photos: gallery or camera. The camera button in the dock and the
// "+" tile on the item screen both use it, so adding a photo looks and works the same everywhere.
// `onFiles` receives the chosen files; `multiple` lets the gallery pick several.
let shared;

function parts() {
  if (shared) return shared;
  const camera = Object.assign(document.createElement("input"), { type: "file", accept: "image/*", hidden: true }); camera.setAttribute("capture", "environment");
  const gallery = Object.assign(document.createElement("input"), { type: "file", accept: "image/*", hidden: true });
  document.body.append(camera, gallery);
  const menu = document.createElement("div"); menu.className = "capture-menu"; menu.hidden = true; menu.setAttribute("role", "menu");
  const pick = iconButton("image", "Choose from gallery", "capture-menu__button"); pick.setAttribute("role", "menuitem");
  const shoot = iconButton("camera", "Take photo", "capture-menu__button"); shoot.setAttribute("role", "menuitem");
  menu.append(pick, shoot); document.body.append(menu);
  shared = { camera, gallery, menu, pick, shoot, anchor: null, onFiles: null };
  const close = () => closePhotoMenu();
  pick.addEventListener("click", () => { const { gallery } = shared; close(); gallery.click(); });
  shoot.addEventListener("click", () => { const { camera } = shared; close(); camera.click(); });
  document.addEventListener("click", event => { if (!menu.hidden && !menu.contains(event.target)) close(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape") close(); });
  for (const input of [camera, gallery]) {
    input.addEventListener("change", () => {
      const files = [...input.files]; input.value = "";
      if (files.length) shared.onFiles?.(files);
    });
  }
  return shared;
}

export function closePhotoMenu() {
  if (!shared) return;
  shared.menu.hidden = true; shared.anchor?.setAttribute("aria-expanded", "false");
}

export function togglePhotoMenu(anchor, { multiple = false, onFiles }) {
  const s = parts();
  if (!s.menu.hidden && s.anchor === anchor) { closePhotoMenu(); return; }
  closePhotoMenu();
  s.anchor = anchor; s.onFiles = onFiles; s.gallery.multiple = multiple;
  const rect = anchor.getBoundingClientRect();
  s.menu.style.insetInlineStart = `${rect.left + rect.width / 2}px`;
  if (rect.top > 160) { s.menu.style.bottom = `${innerHeight - rect.top + 12}px`; s.menu.style.top = "auto"; }
  else { s.menu.style.top = `${rect.bottom + 12}px`; s.menu.style.bottom = "auto"; }
  s.menu.hidden = false; anchor.setAttribute("aria-haspopup", "menu"); anchor.setAttribute("aria-expanded", "true");
}
