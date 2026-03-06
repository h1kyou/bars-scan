export function normalizeUrl(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) throw new Error("Empty URL");
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) return trimmed;
  if (/^\/\//.test(trimmed)) return `https:${trimmed}`;
  if (/^[\w.-]+\.[a-zA-Z]{2,}([:/?#].*)?$/.test(trimmed)) return `https://${trimmed}`;
  try {
    const url = new URL(trimmed, window.location.origin);
    if (/^[\w.-]+\.[a-zA-Z]{2,}([:/?#].*)?$/.test(trimmed)) return `https://${trimmed}`;
    return url.toString();
  } catch {
    return `https://${trimmed}`;
  }
}

export function extractStreamHash(url: string): string | null {
  try {
    const u = new URL(url, window.location.origin);
    return u.searchParams.get('s') || null;
  } catch {
    const match = String(url).match(/[?&]s=([^&#]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }
}

export function formatUrl(url: string): string {
  try {
    const u = new URL(url, window.location.origin);
    const qrId = u.searchParams.get('qrID');
    const s = u.searchParams.get('s');
    if (qrId && s) return `${qrId}.${s}`;
    if (qrId) return `${qrId}`;
    if (s) return `${s}`;
    return url;
  } catch {
    return url;
  }
}

export function extractQrId(url: string): string | null {
  try {
    const u = new URL(url, window.location.origin);
    return u.searchParams.get('qrID') || null;
  } catch {
    const match = String(url).match(/[?&]qrID=([^&#]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }
}

