// Small stroke icons, drawn inline so they take the text colour and need no files. Always decorative:
// the button that holds one carries the accessible name.
const paths = {
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  // Gear after Feather Icons (MIT).
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  select: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  box: '<path d="M3 8l9-4 9 4v9l-9 4-9-4zM3 8l9 4 9-4M12 12v9"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
  all: '<path d="M4 7h9M4 12h9M4 17h9M16 12l2.5 2.5L22 9"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16"/>',
  keep: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.600-7 10-7 10z"/>',
  sell: '<circle cx="12" cy="12" r="9"/><path d="M14.500 9.500c-.5-1-1.500-1.500-2.500-1.500-1.400 0-2.500.7-2.500 1.800 0 2.400 5 1.200 5 3.700 0 1.100-1.100 1.800-2.500 1.800-1.100 0-2.100-.5-2.500-1.500M12 6.500V8M12 16v1.500"/>',
  donate: '<path d="M4 11h16v9H4zM3 8h18v3H3zM12 8v12M12 8c-2.500 0-4-1-4-2.500S10 3 12 8c2-5 4-4.500 4-2.500S14.500 8 12 8z"/>',
  recycle: '<path d="M7 7h9l-2.500-3M17 17H8l2.500 3M20 12a8 8 0 0 0-3-6M4 12a8 8 0 0 0 3 6"/>',
  discard: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11l4 6M14 11l-4 6"/>',
  spark: '<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM19 15l.8 2.200L22 18l-2.200.8L19 21l-.8-2.200L16 18l2.200-.8z"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.500"/><path d="m5 18 5-5 3 3 3-3 3 3"/>',
};

export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", "22"); svg.setAttribute("height", "22");
  svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false"); svg.classList.add("icon");
  svg.innerHTML = paths[name] ?? "";
  return svg;
}

/** A square icon button with an accessible name. */
export function iconButton(name, label, className = "cables-icon-button") {
  const button = document.createElement("button");
  button.type = "button"; button.className = `${className} icon-button`; button.setAttribute("aria-label", label); button.title = label;
  const text = document.createElement("span"); text.className = "visually-hidden"; text.textContent = label;
  button.append(icon(name), text);
  return button;
}
