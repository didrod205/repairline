// RepairLine: call a number, say what is broken, get a written repair request for your landlord.
//
//   phone or browser -> Twilio -> POST /voice -> TwiML <ConversationRelay>
//                                 wss /ws      -> Call object (one per page code)
//                                 POST /after  -> spoken apology if the session failed
//   the page          -> GET /api/t/<code>     -> the same Call object
import { Call, priorRequest } from './call.js';
import { Budget, budget } from './budget.js';
import { inShort, say } from './lines.js';
import { spokenDate } from './letter.js';
import { validSignature, hmac64, relay, spoken, askGuest, xml, accessToken, callerZone } from './twilio.js';

export { Call, Budget };

const CODE = /^\d{6}$/;
const call = (env, code) => env.CALLS.get(env.CALLS.idFromName(code), { locationHint: 'enam' });
const refuse = (text, status) => new Response(text, { status });
const hash = async (env, value) => (await hmac64('SHA-256', env.TWILIO_AUTH_TOKEN || 'dev', value || 'unknown')).slice(0, 16);
const operator = (env, request) => !!env.ADMIN_KEY && request.headers.get('authorization') === `Bearer ${env.ADMIN_KEY}`;
const invited = (env, code) => !!env.GUEST_CODE && code === env.GUEST_CODE;
const visitor = (env, request) => hash(env, request.headers.get('cf-connecting-ip'));

export default {
  async fetch(request, env) {
    const url = new URL(request.url), { pathname: path } = url;
    if (/^\/t\/\d{6}$/.test(path)) {
      const page = await env.ASSETS.fetch(new URL('/', url));
      return withHeaders(page, { 'x-robots-tag': 'noindex', 'cache-control': 'no-store' });
    }
    let m = path.match(/^\/api\/t\/(\d{6})$/);
    if (m && ['GET', 'DELETE'].includes(request.method)) return onRequestPage(request, env, m[1]);
    if (m && request.method === 'POST' && operator(env, request)) return call(env, m[1]).fetch('https://call/sample'); // our own test call stays
    m = path.match(/^\/api\/log\/(\d{6})$/); // for the operator: timing of one call
    if (m) return operator(env, request) ? noStore(await call(env, m[1]).fetch('https://call/events')) : refuse('Not found', 404);
    if (path === '/token' && request.method === 'POST') return browserToken(request, env);
    m = path.match(/^\/api\/web\/([a-z0-9]{16})$/);
    if (m) return noStore(Response.json(await budget(env, '/linked', { id: m[1] })));
    if (path === '/health') return noStore(Response.json({ ok: true, ...(await budget(env, '/')) }));

    // Everything below is called by Twilio only.
    if (!['/voice', '/ws', '/after'].includes(path)) return refuse('Not found', 404);
    let params = {};
    if (request.method === 'POST') { try { params = Object.fromEntries(await request.formData()); } catch { return refuse('bad request', 400); } }
    if (env.TWILIO_AUTH_TOKEN && !(await validSignature(env.TWILIO_AUTH_TOKEN, request.url, params, request.headers.get('X-Twilio-Signature')))) return refuse('bad signature', 403);

    if (path === '/voice') return answer(url, env, params);
    const code = url.searchParams.get('code') || '';
    if (!CODE.test(code)) return refuse('bad code', 400);
    if (path === '/after') return params.SessionStatus === 'failed' ? spoken(say('en').error(code)) : xml('<Hangup/>');
    if (request.headers.get('Upgrade') !== 'websocket') return refuse('expected a WebSocket', 426);
    return call(env, code).fetch(request);
  },
};

// A call comes in: check the daily limits, reserve a page code, hand the call to ConversationRelay.
async function answer(url, env, params) {
  // Someone we invited still gets in after the daily limit: on the keypad, or with ?guest= in the link.
  const guest = invited(env, params.Digits || params.guest);
  const door = await budget(env, '/admit', { who: await hash(env, params.From), guest }).catch(() => ({ ok: true, ai: true }));
  if (!door.ok) return env.GUEST_CODE && !params.Digits ? askGuest(url.host, say('en')) : spoken(say('en').busy);
  const web = (params.From || '').startsWith('client:') && /^[a-z0-9]{16}$/.test(params.web || '') ? params.web : null;
  const here = callerZone(params);
  for (let i = 0; i < 12; i++) {
    const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    // "Call again about this request" on an earlier page.
    const prior = web && CODE.test(params.again || '') && params.again !== code ? await priorRequest(env, params.again, code) : null;
    const lang = prior?.lang || (web && params.lang === 'es' ? 'es' : 'en'), L = say(lang), tz = here || prior?.tz;
    const greeting = prior ? L.welcomeBack(spokenDate(prior.created, lang, prior.tz), inShort(prior.notes.problem)) : L.greeting(web ? null : code);
    const r = await call(env, code).fetch('https://call/init', { method: 'POST', body: JSON.stringify({ code, web, ai: door.ai, tz, lang, greeting, prior }) });
    if (r.status !== 200) continue; // code in use
    if (web) await budget(env, '/link', { id: web, code });
    return relay({ host: url.host, code, greeting, lang, ask: prior ? 'happened' : 'problem' });
  }
  return spoken('Sorry, RepairLine is busy right now. Please call again in a minute.');
}

// Read or delete one request. The code is the only key, so guessing codes gets a visitor locked out.
const lockedOut = new Set();
async function onRequestPage(request, env, code) {
  const who = await visitor(env, request);
  if (lockedOut.has(who)) return refuse('too many wrong codes', 429);
  const r = await call(env, code).fetch(`https://call/${request.method === 'DELETE' ? 'delete' : 'state'}`);
  if (r.status === 404 && !(await budget(env, '/wrong', { who })).ok) lockedOut.add(who);
  return noStore(r);
}

// "Call from this browser": a short lived token that can only call our own voice webhook.
async function browserToken(request, env) {
  if (!env.TWILIO_API_SECRET) return refuse('browser calls are not set up', 404);
  const who = await visitor(env, request), code = new URL(request.url).searchParams.get('guest');
  if (lockedOut.has(who)) return refuse('too many wrong codes', 429);
  if (code && !invited(env, code) && !(await budget(env, '/wrong', { who })).ok) lockedOut.add(who);
  if (!operator(env, request) && !invited(env, code) && !(await budget(env, '/web', { who })).ok) return refuse('daily limit reached', 429);
  const id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return noStore(Response.json({ id, token: await accessToken(env, `web-${id}`) }));
}

function withHeaders(r, extra) { const h = new Headers(r.headers); for (const k in extra) h.set(k, extra[k]); return new Response(r.body, { status: r.status, headers: h }); }
const noStore = (r) => withHeaders(r, { 'cache-control': 'no-store' });
