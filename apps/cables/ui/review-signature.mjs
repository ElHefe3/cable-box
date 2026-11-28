// A short fingerprint of what the Review screen shows for an item. When a refresh brings a different
// fingerprint (the agent finished, a new photo requeued the job), the open screen is rebuilt.
export function reviewSignature(item) {
  if (!item) return "";
  return [item.id, item.status, item.job_status ?? "", item.photos?.length ?? 0].join("|");
}
