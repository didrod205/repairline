// One global object that keeps the line affordable and keeps the consent log.
const DAILY_CALL_MINUTES = 45;
const DAILY_CALLS_PER_CALLER = 12;
const DAILY_WEB_CALLS_PER_VISITOR = 8;
const DAILY_WRONG_CODES = 20;
// Workers AI gives 10,000 neurons a day for free. We stop well before that and go scripted.
const DAILY_NEURONS = 8000;
// Below this much credit only invited callers get in, so a busy month cannot use up the calls of the judges.
const RESERVE_USD = 12;

export class Budget {
  constructor(state, env) { this.state = state; this.env = env; }

  async today() {
    const day = new Date().toISOString().slice(0, 10);
    if (!this.rec) this.rec = (await this.state.storage.get('rec')) || {};
    if (this.rec.day !== day) this.rec = { day, neurons: 0, calls: 0, minutes: 0, callers: {}, web: {}, wrong: {}, usd: this.rec.usd, usdAt: this.rec.usdAt };
    return this.rec;
  }

  // The Twilio balance, looked up in the background at most every ten minutes.
  async refreshBalance(r) {
    const { TWILIO_ACCOUNT_SID: sid, TWILIO_API_KEY: key, TWILIO_API_SECRET: secret } = this.env;
    if (!secret || Date.now() - (r.usdAt || 0) < 600e3) return;
    r.usdAt = Date.now();
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Balance.json`, { headers: { authorization: `Basic ${btoa(`${key}:${secret}`)}` } });
    if (res.ok) r.usd = Number((await res.json()).balance);
    await this.state.storage.put('rec', r);
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    const body = request.method === 'POST' ? await request.json() : {};
    const r = await this.today();
    const save = () => this.state.storage.put('rec', r);
    const open = r.minutes < DAILY_CALL_MINUTES && !(r.usd < RESERVE_USD);
    const count = (kind, cap) => { const n = (r[kind][body.who] || 0) + 1; r[kind][body.who] = n; return n <= cap; };

    // A call wants to start. `who` is a keyed hash, never a phone number.
    if (path === '/admit') {
      const ok = body.guest || (open && count('callers', DAILY_CALLS_PER_CALLER));
      if (ok) r.calls++;
      await save();
      this.state.waitUntil(this.refreshBalance(r).catch(() => {}));
      return Response.json({ ok, ai: body.guest || r.neurons < DAILY_NEURONS });
    }
    // A browser asks for a call token.
    if (path === '/web') { const ok = open && count('web', DAILY_WEB_CALLS_PER_VISITOR); await save(); return Response.json({ ok }); }
    // Someone typed a page code that does not exist. Too many of those is guessing.
    if (path === '/wrong') { const ok = count('wrong', DAILY_WRONG_CODES); await save(); return Response.json({ ok }); }
    if (path === '/spend') { r.neurons += body.neurons || 0; r.minutes += body.minutes || 0; await save(); return Response.json({ ok: true }); }
    // Which page belongs to which browser call.
    if (path === '/link') { await this.state.storage.put(`web:${body.id}`, { code: body.code, at: Date.now() }); return Response.json({ ok: true }); }
    if (path === '/linked') { const l = await this.state.storage.get(`web:${body.id}`); return Response.json({ code: l && Date.now() - l.at < 3600e3 ? l.code : null }); }
    // Proof that each caller heard the AI and transcription notice and stayed on the line.
    // Keyed by Twilio's call id: no phone number, no words from the call.
    if (path === '/consent') { await this.state.storage.put(`consent:${body.callSid}`, { at: body.at, notice: body.notice, how: body.how, lang: body.lang }); return Response.json({ ok: true }); }
    return Response.json({ day: r.day, open, calls: r.calls, minutes: Math.round(r.minutes * 10) / 10, minuteCap: DAILY_CALL_MINUTES, neurons: Math.round(r.neurons), neuronCap: DAILY_NEURONS });
  }
}

// The object lives in US East, next to Twilio's media servers and the call objects.
export function budget(env, path, body) {
  return env.BUDGET.get(env.BUDGET.idFromName('us-east'), { locationHint: 'enam' })
    .fetch(`https://budget${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : undefined).then((r) => r.json());
}
