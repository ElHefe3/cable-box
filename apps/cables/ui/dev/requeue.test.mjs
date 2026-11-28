import assert from "node:assert/strict";
import { test } from "node:test";
import { createTauriAdapter } from "../api.mjs";
import { reviewSignature } from "../review-signature.mjs";

const result = { job_id: "j", status: "needs_human", recommendation: { action: "undecided" } };

function adapterWith(item) {
  const invoke = async (command) => {
    if (command === "fetch_items") return { items: [item] };
    if (command === "fetch_photo" || command === "fetch_extra_photo") throw new Error("no photo in this test");
    throw new Error(`unexpected ${command}`);
  };
  return createTauriAdapter(invoke);
}

const server = (overrides) => ({ id: "0b9b2a4e-6d0e-4c5a-9a53-3f6d5e0c1a11", status: "needs_review", disposition: "undecided",
  created_at: "2026-11-28T10:00:00Z", extra_photo_ids: [], photo_count: 1, ...overrides });

test("an item whose job was put back in the queue shows as identifying, even with an older result", async () => {
  const [item] = await adapterWith(server({ result, job_status: "queued" })).listItems();
  assert.equal(item.status, "identifying");
  const [claimed] = await adapterWith(server({ result, job_status: "claimed" })).listItems();
  assert.equal(claimed.status, "identifying");
});

test("a finished identification is needs_review and a failed one stays failed", async () => {
  const [done] = await adapterWith(server({ result, job_status: "needs_human" })).listItems();
  assert.equal(done.status, "needs_review");
  const [failed] = await adapterWith(server({ status: "identification_failed", job_status: "failed", result: null })).listItems();
  assert.equal(failed.status, "identification_failed");
});

test("the review signature changes when the identification, its job or the photos change", () => {
  const base = { id: "i", status: "needs_review", job_status: "needs_human", photos: [{}] };
  assert.equal(reviewSignature(base), reviewSignature({ ...base }));
  assert.notEqual(reviewSignature(base), reviewSignature({ ...base, job_status: "queued", status: "identifying" }));
  assert.notEqual(reviewSignature(base), reviewSignature({ ...base, photos: [{}, {}] }));
  assert.notEqual(reviewSignature(base), reviewSignature({ ...base, status: "needs_review", job_status: "identified" }));
  assert.equal(reviewSignature(undefined), "");
});
