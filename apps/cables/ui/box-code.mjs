const codePattern = /^(?:BOX-)?([23456789ABCDEFGHJKMNPQRSTVWXYZ]{4})$/i;

export function parseManualBoxCode(value) {
  if (typeof value !== 'string') return null;
  const match = codePattern.exec(value.trim());
  return match ? `BOX-${match[1].toUpperCase()}` : null;
}

export function encodeBoxPayload(code) {
  const normalized = parseManualBoxCode(code);
  if (!normalized) throw new TypeError('Invalid box code');
  return `cables://box/${normalized}`;
}

export function parseBoxPayload(value) {
  if (typeof value !== 'string') return null;
  const match = /^cables:\/\/box\/([^/?#]+)(?:\?[^#]*)?$/i.exec(value.trim());
  return match ? parseManualBoxCode(match[1]) : null;
}
