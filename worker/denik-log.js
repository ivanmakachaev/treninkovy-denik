// Cloudflare Worker "denik-log": the bridge from the Lift Day iPhone widget to the training log.
//
// The widget POSTs the sets ticked on it ({events: [...]}). This Worker appends them to the
// file denik-widget-log.json in the same secret gist the log already uses for the widget
// snapshot. The log app reads that file when it opens and writes the sets into its own data.
// The GitHub token lives only here, as a secret, never in the widget.
//
// Settings → Variables and Secrets:
//   GH_TOKEN  (secret)  fine-grained GitHub token, Account permissions → Gists: Read and write
//   GIST_ID   (text)    the gist id, the same one as in the log's "Widget na iPhonu" section

const FILE = 'denik-widget-log.json';
const KEEP = 400;          // events kept in the file; the log has read older ones long ago
const MAX_BODY = 20000;    // bytes
const MAX_EVENTS = 40;     // per request

const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

const NAME = /^[\w-]{1,40}$/;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
// null stays null (bodyweight, nothing typed); a number must be sane; anything else is refused
const numOrNull = (v, lo, hi, step) =>
  v === null ? null : typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v / step) * step : undefined;

// only the fields the log understands, checked; null if the event is not one of ours
function clean(e) {
  if (!e || typeof e !== 'object') return null;
  const { id, op, cid, wk, day, ex, date } = e;
  if (typeof id !== 'string' || !/^[\w-]{6,40}$/.test(id)) return null;
  if (typeof cid !== 'string' || !NAME.test(cid) || typeof ex !== 'string' || !NAME.test(ex)) return null;
  if (typeof day !== 'string' || !/^[A-Za-z]{1,3}$/.test(day) || !isInt(wk, 1, 60)) return null;
  if (date != null && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date))) return null;
  const base = { id, op, cid, wk, day, ex, date: date || null };
  if (op === 'set') {
    const kg = numOrNull(e.kg, 0, 500, 0.25), r = numOrNull(e.r, 0, 200, 1);
    if (!isInt(e.i, 0, 11) || kg === undefined || r === undefined) return null;
    return { ...base, i: e.i, kg, r };
  }
  if (op === 'clear') return isInt(e.i, 0, 11) ? { ...base, i: e.i } : null;
  if (op === 'chk') return isInt(e.done, 0, 12) && isInt(e.of, 1, 12) ? { ...base, done: e.done, of: e.of } : null;
  return null;
}

async function gh(env, method, body) {
  return fetch('https://api.github.com/gists/' + encodeURIComponent(env.GIST_ID), {
    method,
    headers: {
      'Accept': 'application/vnd.github+json',
      'Authorization': 'Bearer ' + env.GH_TOKEN,
      'User-Agent': 'denik-log-worker',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function readLog(env) {
  const res = await gh(env, 'GET');
  if (!res.ok) throw new Error('gist ' + res.status);
  const f = (await res.json()).files?.[FILE];
  if (!f) return { v: 1, n: 0, events: [] };
  const text = f.truncated ? await (await fetch(f.raw_url)).text() : f.content;
  const log = JSON.parse(text);
  return { v: 1, n: +log.n || 0, events: Array.isArray(log.events) ? log.events : [] };
}

export default {
  async fetch(req, env) {
    if (!env.GH_TOKEN || !env.GIST_ID) return json({ ok: false, error: 'GH_TOKEN a GIST_ID nejsou nastavené' }, 500);
    if (req.method === 'GET') return json({ ok: true });   // health check, shows nothing of the log
    if (req.method !== 'POST') return json({ ok: false }, 405);

    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ ok: false, error: 'too large' }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ ok: false, error: 'bad json' }, 400); }
    const events = (Array.isArray(body?.events) ? body.events : []).slice(0, MAX_EVENTS).map(clean).filter(Boolean);
    if (!events.length) return json({ ok: true, added: 0 });

    // read, append the events not seen yet (the widget sends again what got no answer), write back
    let log;
    try { log = await readLog(env); } catch (e) { return json({ ok: false, error: String(e.message || e) }, 502); }
    const known = new Set(log.events.map(e => e.id));
    let added = 0;
    for (const e of events) {
      if (known.has(e.id)) continue;
      known.add(e.id);
      log.n += 1;
      log.events.push({ ...e, n: log.n, at: Date.now() });
      added++;
    }
    if (added) {
      log.events = log.events.slice(-KEEP);
      const res = await gh(env, 'PATCH', { files: { [FILE]: { content: JSON.stringify(log) } } });
      if (!res.ok) return json({ ok: false, error: 'gist ' + res.status }, 502);
    }
    return json({ ok: true, added, n: log.n });
  },
};
