export function parsePairPayload(value) {
  if (typeof value !== 'string' || value.length > 4096) return null;
  const match = /^cables-pair:\/\/([23456789ABCDEFGHJKMNPQRSTVWXYZ]{10})\?server=([^&#]+)$/i.exec(value);
  if (!match) return null;
  try {
    const server = decodeURIComponent(match[2]);
    if (server.length > 2048 || !/^https?:\/\//i.test(server)) return null;
    const url = new URL(server);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname) return null;
    return { code: match[1].toUpperCase(), server };
  } catch { return null; }
}
