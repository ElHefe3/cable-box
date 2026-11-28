import { api, fixture } from "./browser-api.mjs";
import { fixtureNames } from "./mock-core.mjs";
import { itemDisplayStatus } from "../api.mjs";
import { dispositions, statusChip, statuses } from "../components/status.mjs";

const fixtureLabels = {
  all: "All statuses",
  empty: "Empty",
  offline: "Offline",
  ...Object.fromEntries(Object.entries(statuses).map(([key, [label]]) => [key, label])),
};

const picker = document.querySelector("#fixture");
for (const name of fixtureNames) {
  picker.add(new Option(fixtureLabels[name] ?? name.replaceAll("_", " "), name));
}
picker.value = fixture;
picker.addEventListener("change", () => {
  const url = new URL(window.location.href);
  url.searchParams.set("fixture", picker.value);
  window.location.assign(url);
});
document.querySelector("#capture").search = new URLSearchParams({ fixture });
document.querySelector("#offline").hidden = fixture !== "offline";

const template = document.querySelector("#sample");
const list = document.querySelector("#items");
const [items, outbox] = await Promise.all([api.listItems(), api.listOutbox()]);
document.querySelector("#empty").hidden = items.length > 0;
for (const item of items) {
  const row = template.content.cloneNode(true);
  row.querySelector("img").src = item.photos[0].url;
  row.querySelector("strong").textContent = item.name;
  row.querySelector(".cables-chip").replaceWith(statusChip(itemDisplayStatus(item, outbox.find(({ id }) => id === item.id))));
  row.querySelector(".cables-muted").textContent = dispositions[item.disposition];
  list.append(row);
}
