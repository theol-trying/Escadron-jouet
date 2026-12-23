/**
 * The visitor's address, for the limits and the bans. On Render the site sits behind Cloudflare, which
 * sets CF-Connecting-IP to the real visitor (anything a visitor sends under that name is replaced),
 * whereas the first entry of X-Forwarded-For is whatever the visitor wrote there. Elsewhere, that first
 * entry, else the socket's own address.
 */
export function clientAddress(
  headers: Record<string, unknown>,
  socketAddress: string | undefined,
  onRender = !!process.env.RENDER
): string {
  const cf = headers['cf-connecting-ip'];
  if (onRender && typeof cf === 'string' && cf.trim()) return cf.trim().slice(0, 64);
  const fwd = headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? String(fwd[0]) : typeof fwd === 'string' ? fwd : '').split(',')[0].trim();
  return (first || socketAddress || 'inconnue').slice(0, 64);
}
