// RepairLine: call a phone number, describe a home repair problem for about a minute,
// and get a dated, written repair request you can send to your landlord.
// Twilio ConversationRelay (speech in/out) -> this Cloudflare Worker (WebSocket)
// -> Durable Object per call (state, live page) -> Workers AI (LLM).

import { PAGE_HTML, HOME_HTML } from './pages.js';

const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
// Workers AI free allocation is 10,000 neurons per day. We stop calling the LLM well
// before that and fall back to a scripted interview, so the demo never costs money.
const DAILY_NEURON_CAP = 8000;
// Neuron rates for MODEL, from developers.cloudflare.com/workers-ai/platform/pricing
const NEURONS_PER_M_IN = 26668;
const NEURONS_PER_M_OUT = 204805;
const TICKET_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_USER_TURNS = 7;

const FIELDS = ['problem', 'location', 'started', 'impact', 'access'];
const FIELD_QUESTIONS = {
  problem: 'What needs fixing at your home?',
  location: 'Which room or part of the home is it in?',
  started: 'When did it start?',
  impact: 'How is it affecting you day to day?',
  access: 'What days or times work for someone to come in and fix it?',
};

// Safety lines. Sources (checked 2026-12-13):
// gas: nyc.gov/site/hpd/services-and-information/gas.page , puc.pa.gov/pipeline-safety/gas-emergencies
const GAS_RE = /\b(smell(s|ing)? (of )?gas|gas (smell|leak|odor|odour)|rotten eggs?)\b/i;
const FIRE_RE = /\b(on fire|there'?s a fire|flames?|burning smell|smoke (is )?coming)\b/i;
const GAS_SAY = 'That could be a gas leak. Please hang up now, leave the building, and call nine one one from outside, away from the smell. I saved what you told me.';
const FIRE_SAY = 'If there is a fire, please hang up, leave the building now, and call nine one one from outside. I saved what you told me.';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/voice') return handleVoice(request, env, url);

    if (path === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
      const code = url.searchParams.get('code') || '';
      if (!/^\d{4}$/.test(code)) return new Response('bad code', { status: 400 });
      if (env.TWILIO_AUTH_TOKEN) {
        const ok = await validTwilioSignature(env.TWILIO_AUTH_TOKEN, request.url, {}, request.headers.get('X-Twilio-Signature'));
        if (!ok) return new Response('bad signature', { status: 403 });
      }
      return env.CALLS.get(env.CALLS.idFromName(code)).fetch(request);
    }

    let m = path.match(/^\/api\/t\/(\d{4})$/);
    if (m) {
      const r = await env.CALLS.get(env.CALLS.idFromName(m[1])).fetch('https://do/state');
      return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    }
    m = path.match(/^\/t\/(\d{4})$/);
    if (m) return html(PAGE_HTML.replaceAll('__CODE__', m[1]));
    if (path === '/' || path === '/index.html') return html(HOME_HTML);
    if (path === '/health') {
      const b = await (await env.BUDGET.get(env.BUDGET.idFromName('global')).fetch('https://do/check')).json();
      return json({ ok: true, model: MODEL, neuronsUsedToday: Math.round(b.used), dailyCap: DAILY_NEURON_CAP });
    }
    return new Response('Not found', { status: 404 });
  },
};

async function handleVoice(request, env, url) {
  let params = {};
  if (request.method === 'POST') {
    const form = await request.formData();
    for (const [k, v] of form) params[k] = v;
  }
  if (env.TWILIO_AUTH_TOKEN) {
    const ok = await validTwilioSignature(env.TWILIO_AUTH_TOKEN, request.url, params, request.headers.get('X-Twilio-Signature'));
    if (!ok) return new Response('bad signature', { status: 403 });
  }
  // Reserve a fresh 4 digit page code for this call.
  const greetFor = (c) => `Hi, this is RepairLine. I will turn what you tell me into a written repair request for your landlord. Your page code is ${c.split('').join(', ')}. So, what needs fixing?`;
  let code = null;
  for (let i = 0; i < 12 && !code; i++) {
    const c = String(1000 + Math.floor(Math.random() * 9000));
    const r = await env.CALLS.get(env.CALLS.idFromName(c)).fetch('https://do/init', { method: 'POST', body: JSON.stringify({ code: c, greeting: greetFor(c) }) });
    if (r.status === 200) code = c;
  }
  if (!code) return xml('<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, RepairLine is busy right now. Please call again in a minute.</Say></Response>');
  const wss = `wss://${url.host}/ws?code=${code}`;
  const greeting = greetFor(code);
  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay url="${escXml(wss)}" welcomeGreeting="${escXml(greeting)}" welcomeGreetingInterruptible="none" language="en-US" interruptible="any" dtmfDetection="true" hints="leak,faucet,mold,heater,radiator,landlord,outlet,ceiling,toilet,dishwasher">
      <Parameter name="code" value="${code}"/>
    </ConversationRelay>
  </Connect>
</Response>`;
  return xml(twiml);
}

// ---------------- Durable Object: one per call / page code ----------------
export class Call {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.t = null; // ticket
    this.ws = null;
    this.busy = false;
    this.queue = [];
  }

  async load() {
    if (!this.t) this.t = (await this.state.storage.get('t')) || null;
    return this.t;
  }
  async save() {
    await this.state.storage.put('t', this.t);
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/init') {
      const t = await this.load();
      if (t && Date.now() - t.created < TICKET_TTL_MS) return new Response('in use', { status: 409 });
      const body = await request.json();
      this.t = newTicket(body.code, body.greeting);
      await this.save();
      await this.state.storage.setAlarm(Date.now() + TICKET_TTL_MS);
      return new Response('ok');
    }
    if (url.pathname === '/state') {
      const t = await this.load();
      if (!t) return json({ found: false }, 404);
      return json({ found: true, ...publicView(t) });
    }
    if (request.headers.get('Upgrade') === 'websocket') {
      const t = await this.load();
      if (!t) return new Response('unknown code', { status: 404 });
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();
      this.ws = server;
      server.addEventListener('message', (ev) => this.onMessage(ev.data).catch((e) => this.log('error', String(e))));
      server.addEventListener('close', () => { this.ws = null; if (this.t) { this.t.live = false; this.save(); } });
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response('not found', { status: 404 });
  }

  async alarm() {
    await this.state.storage.deleteAll();
    this.t = null;
  }

  log(kind, text) {
    if (!this.t) return;
    this.t.events.push({ at: Date.now(), kind, text: String(text).slice(0, 300) });
    if (this.t.events.length > 60) this.t.events.shift();
  }

  send(obj) {
    if (this.ws) { try { this.ws.send(JSON.stringify(obj)); } catch (e) {} }
  }

  say(text, opts = {}) {
    // Send the reply sentence by sentence so speech starts as early as possible.
    const parts = text.match(/[^.!?]+[.!?]*\s*/g) || [text];
    parts.forEach((p, i) => this.send({ type: 'text', token: p, last: i === parts.length - 1 }));
    this.t.transcript.push({ role: 'agent', text, at: Date.now() });
  }

  async onMessage(raw) {
    await this.load();
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const t = this.t;
    if (msg.type === 'setup') {
      t.live = true;
      t.callStarted = Date.now();
      t.callSidTail = (msg.callSid || '').slice(-4); // never store caller phone numbers
      t.transcript.push({ role: 'agent', text: t.greeting, at: Date.now() });
      this.log('setup', 'call connected');
      await this.save();
      return;
    }
    if (msg.type === 'interrupt') {
      // Caller barged in: keep only what was actually spoken.
      const last = [...t.transcript].reverse().find((x) => x.role === 'agent');
      if (last && msg.utteranceUntilInterrupt) { last.text = msg.utteranceUntilInterrupt + ' ...'; last.interrupted = true; }
      this.log('interrupt', `caller interrupted after ${msg.durationUntilInterruptMs || '?'} ms`);
      await this.save();
      return;
    }
    if (msg.type === 'dtmf') {
      if (msg.digit === '#') {
        this.log('dtmf', '# pressed: finish now');
        await this.finish('Okay, finishing up.');
        await this.save();
      }
      return;
    }
    if (msg.type === 'error') { this.log('twilio-error', msg.description); await this.save(); return; }
    if (msg.type === 'prompt' && msg.last !== false && msg.voicePrompt) {
      this.queue.push(msg.voicePrompt);
      if (this.busy) return;
      this.busy = true;
      try {
        while (this.queue.length) {
          const text = this.queue.splice(0).join(' ');
          await this.turn(text);
        }
      } finally { this.busy = false; }
    }
  }

  async turn(userText) {
    const t = this.t;
    t.transcript.push({ role: 'caller', text: userText, at: Date.now() });
    t.userTurns++;

    if (!t.safety && (GAS_RE.test(userText) || FIRE_RE.test(userText))) {
      t.safety = GAS_RE.test(userText) ? 'gas' : 'fire';
      t.fields.problem = t.fields.problem || userText;
      t.urgent = true;
      this.buildLetter();
      this.say(t.safety === 'gas' ? GAS_SAY : FIRE_SAY);
      this.log('safety', `${t.safety} keywords detected, safety script used, no AI call`);
      await this.save();
      return;
    }

    if (t.ending) return;
    const started = Date.now();
    let out = null;
    if (await this.budgetOk()) {
      out = await this.llm();
    } else {
      this.log('budget', 'daily AI budget reached, scripted mode');
    }
    if (!out) out = this.scripted(userText);
    t.lastLatencyMs = Date.now() - started;

    for (const f of FIELDS) {
      const v = out.fields && typeof out.fields[f] === 'string' ? out.fields[f].trim() : '';
      if (v && v.toLowerCase() !== 'unknown' && v.length < 400) t.fields[f] = v;
    }
    if (out.urgent === true) t.urgent = true;
    const missing = FIELDS.filter((f) => !t.fields[f]);
    const shouldFinish = (out.done && !t.done) || (!t.done && (missing.length === 0 || t.userTurns >= MAX_USER_TURNS));
    // Close the talk cycle. If the reply was streamed, only the held-back last fragment is left.
    const closeStream = (last) => { if (out.streamed && out.pendingToken) this.send({ type: 'text', token: out.pendingToken, last }); };
    const record = () => { if (out.streamed && out.say) t.transcript.push({ role: 'agent', text: out.say, at: Date.now() }); };
    if (out.end_call && t.done) {
      if (out.streamed) { closeStream(true); record(); } else this.say(out.say || 'Thanks for calling RepairLine. Goodbye.');
      t.ending = true;
      this.log('end', 'caller finished, ending call');
      await this.save();
      setTimeout(() => this.send({ type: 'end', handoffData: JSON.stringify({ reason: 'caller finished' }) }), 7000);
      return;
    }
    if (shouldFinish) {
      if (out.streamed) { closeStream(false); record(); await this.finish(''); }
      else await this.finish(out.say);
    } else {
      if (t.done) this.buildLetter();
      if (out.streamed && out.say) { closeStream(true); record(); }
      else { closeStream(true); this.say(FIELD_QUESTIONS[missing[0]] || out.say || 'Anything else I should add?'); }
    }
    await this.save();
  }

  async finish(prefix) {
    const t = this.t;
    t.done = true;
    this.buildLetter();
    const spoken = t.code.split('').join(', ');
    const lead = prefix && !/code/i.test(prefix) ? prefix.replace(/\s*$/, ' ') : '';
    this.say(`${lead} Your written repair request is ready. Open the RepairLine page and enter code ${spoken} to copy, print, or email it. Do you want to change anything?`);
    this.log('done', 'letter ready');
  }

  scripted(userText) {
    const t = this.t;
    const missing = FIELDS.filter((f) => !t.fields[f]);
    const fields = {};
    if (missing[0]) fields[missing[0]] = userText;
    const next = missing[1];
    return { say: next ? FIELD_QUESTIONS[next] : 'Thanks.', fields, done: !next };
  }

  async budgetOk() {
    try {
      const r = await this.env.BUDGET.get(this.env.BUDGET.idFromName('global')).fetch('https://do/check');
      const j = await r.json();
      return j.used < DAILY_NEURON_CAP;
    } catch { return true; }
  }

  // Streams the model reply. Format: spoken line first, then "@@" and a JSON object.
  // Spoken text is forwarded to Twilio as soon as it arrives (low latency); the
  // final fragment is held back so the caller of llm() can close the talk cycle.
  async llm() {
    const marker = (txt) => { const m = txt.match(/\n\s*@{1,2}|@@|\n\s*\{/); return m ? m.index : -1; };
    const t = this.t;
    const convo = t.transcript.slice(-14).map((x) => ({ role: x.role === 'agent' ? 'assistant' : 'user', content: x.text }));
    const sys = systemPrompt(t);
    let full = '', sent = 0, pending = '', firstAt = 0, usage = null;
    const t0 = Date.now();
    try {
      const stream = await this.env.AI.run(MODEL, {
        messages: [{ role: 'system', content: sys }, ...convo],
        max_tokens: 360, temperature: 0.3, stream: true,
      });
      const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
      let sse = '';
      const body = () => {
        const m = full.match(/^\s*NEED:[^\n]*\n/i);
        if (m) return full.slice(m[0].length);
        return /^\s*N(E(E(D(:[^\n]*)?)?)?)?$/i.test(full) ? '' : full; // still receiving the NEED line
      };
      const flushSay = (final) => {
        const txt = body();
        let cut = marker(txt);
        let sayPart = cut >= 0 ? txt.slice(0, cut) : txt;
        if (cut < 0 && !final) sayPart = sayPart.replace(/@$/, '');
        const fresh = sayPart.slice(sent);
        if (!fresh) return;
        // send everything up to the last space, keep the rest for the next round
        const lastSpace = fresh.lastIndexOf(' ');
        const chunk = (cut >= 0 || final) ? fresh : (lastSpace > 0 ? fresh.slice(0, lastSpace + 1) : '');
        if (!chunk) return;
        if (pending) this.send({ type: 'text', token: pending, last: false });
        pending = cleanToken(chunk);
        sent += chunk.length;
        if (!firstAt) firstAt = Date.now();
      };
      while (true) {
        const { value, done } = await reader.read();
        if (done) { sse += '\n'; }
        else sse += value;
        let i;
        while ((i = sse.indexOf('\n')) >= 0) {
          const line = sse.slice(0, i).trim(); sse = sse.slice(i + 1);
          if (!line.startsWith('data:')) continue;
          const d = line.slice(5).trim();
          if (d === '[DONE]') continue;
          try {
            const j = JSON.parse(d);
            if (j.usage) usage = j.usage;
            if (typeof j.response === 'string') { full += j.response; flushSay(false); }
          } catch {}
        }
        if (done) break;
      }
      flushSay(true);
      const neurons = ((usage?.prompt_tokens || (sys.length + JSON.stringify(convo).length) / 4) * NEURONS_PER_M_IN + (usage?.completion_tokens || full.length / 4) * NEURONS_PER_M_OUT) / 1e6;
      this.env.BUDGET.get(this.env.BUDGET.idFromName('global')).fetch('https://do/add', { method: 'POST', body: String(neurons) });
      const txt = body();
      const cut = marker(txt);
      const say = clean(cut >= 0 ? txt.slice(0, cut) : txt);
      const need = (full.match(/NEED:\s*([a-z]+)/i) || [])[1];
      let meta = {};
      if (cut >= 0) {
        const js = txt.slice(cut); const a = js.indexOf('{'), b = js.lastIndexOf('}');
        try { meta = parseLoose(js.slice(a, b + 1)); } catch { this.log('ai-format', 'could not parse fields, tail: ' + js.slice(-160)); }
      }
      t.firstTokenMs = firstAt ? firstAt - t0 : null;
      if (need && need.toLowerCase() === 'none' && meta.done === undefined) meta.done = true;
      return { say, need, pendingToken: pending, streamed: sent > 0, fields: meta.fields || {}, urgent: meta.urgent, done: meta.done, end_call: meta.end_call };
    } catch (e) {
      this.log('ai-error', String(e).slice(0, 200));
      if (pending) this.send({ type: 'text', token: pending, last: true });
      return null;
    }
  }

  buildLetter() {
    const t = this.t;
    const f = t.fields;
    const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'America/New_York' }).format(new Date(t.created));
    const lines = [
      `Date: ${date}`,
      'To: [Landlord or property manager]',
      'From: [Your name], [Your address and unit]',
      '',
      'Subject: Repair request' + (t.urgent ? ' (urgent)' : ''),
      '',
      'I am writing to ask for a repair at my home.',
      '',
      `Problem: ${f.problem || '[describe the problem]'}`,
      `Where: ${f.location || '[room or area]'}`,
      `Started: ${f.started || '[when it started]'}`,
      `How it affects us: ${f.impact || '[how it affects you]'}`,
      `Best times for access: ${f.access || '[days and times]'}`,
      '',
    ];
    if (t.safety === 'gas') lines.push('Note: I reported a possible gas smell. I was told to leave the building and call 911 from outside.', '');
    lines.push('Please let me know in writing when the repair will be scheduled. Thank you.', '', '[Signature]', '', `RepairLine reference ${t.code}`);
    t.letter = lines.join('\n');
  }
}

// Global daily neuron counter (UTC day, same reset as Workers AI).
export class Budget {
  constructor(state) { this.state = state; }
  async fetch(request) {
    const day = new Date().toISOString().slice(0, 10);
    const url = new URL(request.url);
    let rec = (await this.state.storage.get('rec')) || { day, used: 0 };
    if (rec.day !== day) rec = { day, used: 0 };
    if (url.pathname === '/add') {
      const n = parseFloat(await request.text()) || 0;
      rec.used += n;
      await this.state.storage.put('rec', rec);
    }
    return json(rec);
  }
}

function newTicket(code, greeting) {
  return {
    code, created: Date.now(), live: false, done: false, urgent: false, safety: null, ending: false,
    fields: {}, transcript: [], events: [], userTurns: 0, letter: '', lastLatencyMs: null,
    greeting,
  };
}

function publicView(t) {
  return {
    code: t.code, created: t.created, live: t.live, done: t.done, urgent: t.urgent, safety: t.safety,
    fields: t.fields, transcript: t.transcript, events: t.events.slice(-12), letter: t.letter,
    lastLatencyMs: t.lastLatencyMs, firstTokenMs: t.firstTokenMs || null, expires: t.created + TICKET_TTL_MS,
  };
}

function systemPrompt(t) {
  const known = FIELDS.map((f) => `${f}: ${t.fields[f] ? JSON.stringify(t.fields[f]) : 'UNKNOWN'}`).join('\n');
  return `You are RepairLine, a friendly phone agent. A tenant called to describe a home repair problem. While you talk, you fill in a written repair request for their landlord.

Fields so far:
${known}

Field meanings: problem = what is broken, in the caller's words, one sentence. location = room or part of the home (often already in the problem: "kitchen sink" means kitchen, "bathroom ceiling" means bathroom). started = when it started (keep the caller's words, e.g. "since Monday"). impact = how it affects daily life, health or safety. access = days and times a repair person can come in.

Rules:
- First fill every field you can from everything the caller has said so far. Then ask about ONE field that is still empty. Never ask about something the caller already told you.
- Start with a very short acknowledgement of what they just said (a few words), then the question.
- Speak like a person on the phone: one or two short sentences, under 30 words, no lists, no markdown, no emojis, no symbols. End questions with a question mark.
- Never ask for the caller's name, address, phone number, or any personal data.
- Never state laws, legal rights, deadlines, prices, or medical advice. If asked, say you can only help write the request.
- If something sounds dangerous (gas smell, fire, sparks, flooding near electricity, no heat in freezing weather), set urgent to true.
- When all five fields are known, or the caller says that is all, set done to true and say only a short acknowledgement (the system then reads out the page code).
- After done, the caller may correct a field. Update it and confirm in one sentence. If the caller says no, bye, or that is all, set end_call to true and say a short goodbye.
- Never invent details the caller did not say.

Good questions per field: location "Which room is it in?", started "When did it start?", impact "How is it affecting you day to day?", access "What days and times work for a repair visit?".

Output format, exactly three parts:
1) A line "NEED: <field>" naming the ONE field you will ask about now, after reading everything the caller said. If all five are known, write "NEED: none".
2) The words you say to the caller, on one line. If NEED is none, say only a short acknowledgement with no question.
3) A new line that starts with @@ followed by a JSON object: {"fields": {"problem": "", "location": "", "started": "", "impact": "", "access": ""}, "urgent": false, "done": false, "end_call": false}. Put every known field value in it (use "" only for unknown).

Example:
NEED: started
Oh no, a leak under the kitchen sink. When did it start?
@@{"fields": {"problem": "The pipe under the kitchen sink is leaking", "location": "kitchen, under the sink", "started": "", "impact": "", "access": ""}, "urgent": false, "done": false, "end_call": false}${t.done ? '\nThe request is already done. Only handle corrections or goodbye.' : ''}`;
}

function parseLoose(s) {
  try { return JSON.parse(s); } catch {}
  // common model slips: trailing commas, newlines inside strings, extra closing braces
  // the token stream sometimes drops empty-string and boolean values ("access":} or "done":,)
  let t = s.replace(/:\s*(?=[,}])/g, ': ""').replace(/,\s*([}\]])/g, '$1').replace(/\n/g, ' ');
  for (let end = t.length; end > 0; end = t.lastIndexOf('}', end - 1)) {
    try { return JSON.parse(t.slice(0, end + 1)); } catch {}
  }
  throw new Error('unparseable');
}
function cleanToken(s) {
  return s.replace(/[*#_`~]/g, '');
}
function clean(s) {
  return s.replace(/[*#_`~]/g, '').replace(/\s+/g, ' ').trim().slice(0, 400);
}

async function validTwilioSignature(token, url, params, sig) {
  if (!sig) return false;
  let data = url;
  for (const k of Object.keys(params).sort()) data += k + params[k];
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(token), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  const b64 = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return b64 === sig;
}

function escXml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function json(o, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
function html(s) {
  return new Response(s, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
function xml(s) {
  return new Response(s, { headers: { 'content-type': 'text/xml' } });
}
