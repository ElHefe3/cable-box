export const statuses = {
  identification_failed: ["Identification failed", "!", "error"],
  draft: ["Draft", "○", "info"],
  queued: ["Waiting to upload", "↑", "info"],
  uploading: ["Uploading", "↑", "info"],
  failed: ["Upload failed", "!", "danger"],
  uploaded: ["Uploaded", "✓", "success"],
  job_queued: ["Waiting for identification", "…", "info"],
  identifying: ["Identifying", "…", "info"],
  needs_review: ["Needs review", "◆", "warning"],
  identification_failed: ["Identification failed", "!", "danger"],
  confirmed: ["Reviewed", "✓", "success"],
};

export const dispositions = { undecided: "Undecided", keep: "Keep", recycle: "Recycle" };

export function statusChip(status) {
  const [label, icon, tone] = statuses[status] ?? ["Status unknown", "?", "info"];
  const chip = document.createElement("span");
  chip.className = `cables-chip cables-chip--${tone}`;
  const symbol = document.createElement("span");
  symbol.setAttribute("aria-hidden", "true");
  symbol.textContent = icon;
  const text = document.createElement("span");
  text.textContent = label;
  chip.append(symbol, text);
  return chip;
}

const connections = {
  unpaired: ["Not paired", "?"],
  checking: ["Checking connection", "○"],
  unchecked: ["Connection not checked", "○"],
  connected: ["Connected", "●"],
  offline: ["Offline", "○"],
};

class SyncIndicator extends HTMLElement {
  connectedCallback() {
    if (this.firstChild) return;
    this.innerHTML = `
      <button type="button" class="cables-button sync-button" data-open="uploads" data-focus="sync">
        <span aria-hidden="true"></span><span role="status"></span>
      </button>`;
  }

  update(connection, pending, onUploads) {
    const [label, icon] = connections[connection];
    const [symbol, text] = this.firstElementChild.children;
    const message = pending ? `${label} · ${pending} upload${pending === 1 ? "" : "s"} pending` : label;
    if (text.textContent !== message) {
      symbol.textContent = icon;
      text.textContent = message;
    }
    this.firstElementChild.disabled = onUploads;
  }
}

customElements.define("cables-sync-indicator", SyncIndicator);
