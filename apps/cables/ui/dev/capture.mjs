import { start } from "../main.js";
import { api, fixture } from "./browser-api.mjs";

start(api, {
  offline: fixture === "offline",
  mockConnected: true,
  captureIllustration: new URL("./cable.svg", import.meta.url).href,
});
