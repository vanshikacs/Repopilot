/** Client-side URL check. Mirrors the server's rules for fast feedback; the server remains the authority. */
export function validateRepoUrl(input: string): { ok: true; url: string } | { ok: false; message: string } {
  const raw = input.trim();
  if (!raw) return { ok: false, message: 'Enter a GitHub repository URL.' };
  if (raw.length > 200) return { ok: false, message: 'That URL is too long.' };
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, message: 'That is not a valid URL. Use the form https://github.com/OWNER/REPOSITORY' };
  }
  if (u.protocol !== 'https:') return { ok: false, message: 'Only https:// URLs are supported.' };
  if (!['github.com', 'www.github.com'].includes(u.hostname.toLowerCase())) return { ok: false, message: 'Only github.com repositories are supported.' };
  if (u.username || u.password || u.port || u.search || u.hash) return { ok: false, message: 'Remove credentials, ports, query strings and fragments from the URL.' };
  const segs = u.pathname.split('/').filter(Boolean);
  if (segs.length < 2) return { ok: false, message: 'Include both the owner and the repository name.' };
  if (segs.length > 2) return { ok: false, message: 'Use the repository root URL (no /tree/ or /blob/ paths).' };
  return { ok: true, url: raw };
}
