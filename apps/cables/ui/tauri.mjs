import { createTauriAdapter } from "./api.mjs";
import { start } from "./main.js";

const core = window.__TAURI__?.core;
start(core?.invoke && createTauriAdapter(core.invoke.bind(core)));
