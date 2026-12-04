// The IndexNow key: Mission Control pings Bing with it after a publish on production, and this file proves the
// store is ours. Not a secret (anyone may read it). The same value is in Mission Control's internal/indexnow.
const INDEXNOW_KEY = "d4e1d8d525bf3275d5ce9cb09359653f";

export function GET() {
  return new Response(INDEXNOW_KEY, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}
