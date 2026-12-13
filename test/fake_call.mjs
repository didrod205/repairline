// Simulates Twilio ConversationRelay against a deployed RepairLine Worker.
// 1) POST /voice like a Twilio webhook, read the TwiML, 2) open the wss URL,
// 3) send setup + prompt messages, print the agent's text tokens and timings.
// Usage: node test/fake_call.mjs https://voice-agent-hack.<sub>.workers.dev [scenario]
const BASE = process.argv[2] || 'https://voice-agent-hack.gdode2080.workers.dev';
const SCEN = process.argv[3] || 'leak';
const SCENARIOS = {
  leak: [
    "Hi, the pipe under my kitchen sink is leaking and there's water all over the cabinet floor.",
    'It started last Thursday, it gets worse every time we run the dishwasher.',
    "We can't use the sink much and the cabinet wood is getting soft, I'm worried about mold.",
    'Weekday mornings before noon work best.',
    "No, that's all, thanks. Bye.",
  ],
  gas: ['I smell gas in my kitchen, like rotten eggs.'],
  oneshot: ["Hey, my bathroom ceiling has a brown water stain that's been dripping since Sunday, we have to put a bucket under it every night. Any weekday after 3 pm is fine for a visit.", "Nope, that's it. Thanks!"],
  reconnect: ["The radiator in my living room is making a loud banging noise.", '__RECONNECT__', 'It started about a week ago, mostly at night.', "It wakes the kids up, so nobody's sleeping well.", 'Saturdays any time.'],
  silence: ['My front door lock is jammed.', '__WAIT25__'],
  mixed: ["Hi, so the toilet in our upstairs bathroom keeps running, it's been like that since last weekend.", "Honestly it's just the noise and probably the water bill.", 'Anytime Tuesday or Thursday.', "That's everything."],
  interrupt: ['My heater is broken.', '__INTERRUPT__', 'Sorry, it is in the bedroom and it stopped working two days ago.'],
};

const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
const form = new URLSearchParams({ CallSid: 'CAtest' + Date.now(), From: '+15555550100', To: '+15555550199', Direction: 'inbound' });
import { createHmac } from 'node:crypto';
const TOKEN = process.env.TWILIO_TEST_TOKEN || '';
const sign = (url, params = {}) => createHmac('sha1', TOKEN).update(url + Object.keys(params).sort().map((k) => k + params[k]).join('')).digest('base64');
const vh = TOKEN ? { 'X-Twilio-Signature': process.env.BAD_SIG ? 'bad' : sign(BASE + '/voice', Object.fromEntries(form)) } : {};
const vr = await fetch(BASE + '/voice', { method: 'POST', body: form, headers: vh });
if (vr.status !== 200) { log('/voice', vr.status, await vr.text()); process.exit(0); }
const twiml = await vr.text();
log('/voice', vr.status, vr.headers.get('content-type'));
console.log(twiml);
const wss = twiml.match(/url="([^"]+)"/)[1].replace(/&amp;/g, '&');
const code = new URL(wss).searchParams.get('code');

const openWs = () => new WebSocket(wss, TOKEN ? { headers: { 'X-Twilio-Signature': sign(wss) } } : undefined);
let ws = openWs();
let resolveTurn;
let buf = '';
let t0 = 0;
const onmsg = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.type === 'text') {
    if (!buf) log(`  first token after ${Date.now() - t0} ms`);
    buf += m.token;
    if (m.last) { log('AGENT:', buf.trim()); buf = ''; resolveTurn && resolveTurn(); }
  } else log('AGENT MSG:', JSON.stringify(m));
};
ws.onmessage = onmsg;
await new Promise((r, j) => { ws.onopen = r; ws.onerror = (e) => j(new Error('ws error')); });
log('ws open, code', code);
ws.send(JSON.stringify({ type: 'setup', sessionId: 'VXtest', callSid: form.get('CallSid'), from: '+15555550100', to: '+15555550199', direction: 'inbound', callStatus: 'RINGING', customParameters: { code } }));
await new Promise((r) => setTimeout(r, 500));
for (const line of SCENARIOS[SCEN]) {
  if (line === '__RECONNECT__') {
    ws.close(); log('(socket dropped)');
    await new Promise((r) => setTimeout(r, 700));
    ws = openWs(); ws.onmessage = onmsg;
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('ws error')); });
    ws.send(JSON.stringify({ type: 'setup', sessionId: 'VXtest', callSid: form.get('CallSid'), connectionType: 'reconnect', reconnectAttempt: 1, customParameters: { code } }));
    log('(reconnected, setup connectionType=reconnect)');
    continue;
  }
  if (line === '__WAIT25__') { log('(caller silent 25 s)'); await new Promise((r) => setTimeout(r, 25000)); continue; }
  if (line === '__INTERRUPT__') {
    ws.send(JSON.stringify({ type: 'interrupt', utteranceUntilInterrupt: 'Sorry to hear', durationUntilInterruptMs: 700 }));
    log('CALLER: (interrupts)');
    continue;
  }
  log('CALLER:', line);
  t0 = Date.now();
  const done = new Promise((r) => (resolveTurn = r));
  ws.send(JSON.stringify({ type: 'prompt', voicePrompt: line, lang: 'en-US', last: true }));
  await Promise.race([done, new Promise((r) => setTimeout(r, 15000))]);
}
await new Promise((r) => setTimeout(r, 1500));
ws.close();
const st = await (await fetch(`${BASE}/api/t/${code}`)).json();
console.log('--- page state ---');
console.log(JSON.stringify({ done: st.done, urgent: st.urgent, safety: st.safety, fields: st.fields, events: st.events.map((e) => e.kind + ': ' + e.text) }, null, 1));
console.log('--- letter ---\n' + st.letter);
console.log('PAGE', `${BASE}/t/${code}`);
process.exit(0);
