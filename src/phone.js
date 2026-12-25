// The phone side of a call: one WebSocket to Twilio ConversationRelay, its events and its timers.
// call.js builds on this and decides what to say.
//   messages  www.twilio.com/docs/voice/conversationrelay/websocket-messages
import { budget } from './budget.js';
import { lastQuestion, say } from './lines.js';

const WRAP_MS = 4.5 * 60e3; // longest call
const SILENCE_MS = 7000;
const UNHEARD_MS = 900; // a line cut off sooner than this was not really heard
const LOUD_MS = 500; // cut off this soon, twice in a row: it is loud over there
const NOISE_MS = 3000; // something cut us off but no words followed: it was a noise, carry on
const HEARD_MS = 3500; // enough of a goodbye
// How long Twilio waits when it is not sure the caller is done. "What needs fixing?" gets long
// answers with pauses, "is that right?" gets a yes, a code needs time to read out.
const PATIENCE_MS = { problem: 1100, location: 700, started: 700, impact: 900, access: 800, happened: 1200, now: 1000, code: 1500, confirm: 650 };
// "Well, nobody came... He texted me, and then nothing." A story has pauses in it, so there Twilio
// has to be surer that it is over.
const SURE = { happened: 0.8, now: 0.7 };
const NOTICE = '2026-12-25: AI assistant, call is transcribed to write a repair request, stay on the line to agree';

export class Phone {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.t = null; // the ticket: everything we know about this call
    this.ws = null;
    this.spend = (neurons, trouble) => { // called by every model request
      if (trouble) this.log('ai', trouble);
      if (neurons) budget(env, '/spend', { neurons }).catch(() => {});
    };
  }

  async load() { this.t ||= (await this.state.storage.get('t')) || null; return this.t; }
  save() { return this.state.storage.put('t', this.t); }

  // Timings of the call, for the operator. Deleted with the transcript.
  log(kind, text = '') {
    this.t.events.push({ at: Date.now(), kind, text: String(text).slice(0, 600) });
    if (this.t.events.length > 200) this.t.events.shift();
  }

  accept() {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    this.ws = server;
    server.addEventListener('message', (e) => this.onMessage(JSON.parse(e.data)).catch((err) => this.log('error', err.stack || err)));
    server.addEventListener('close', (e) => { if (this.ws === server) this.onClose(e.code); });
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---- what Twilio tells us ---------------------------------------------------------------
  async onMessage(m) {
    switch (m.type) {
      case 'setup': return this.onSetup(m);
      case 'prompt': {
        const text = m.voicePrompt?.trim();
        this.quiet();
        clearTimeout(this.recover);
        if (!text) return;
        if (this.loud && this.talking) return this.log('ignored', text); // the TV, talking over our question
        this.noises = 0;
        return m.last === false ? this.overhear(text, m.lang) : this.hear(text, m.lang);
      }
      case 'interrupt': return this.onInterrupt(m);
      case 'info': return this.onInfo(m);
      case 'dtmf': this.quiet(); return this.t.ending ? undefined : this.onKey(m.digit);
      case 'error': this.log('twilio-error', m.description); return this.save();
    }
  }

  async onSetup(m) {
    const t = this.t;
    t.live = true;
    this.wrapTimer ||= setTimeout(() => this.wrapUp(), WRAP_MS);
    if (m.connectionType === 'reconnect') { // same call, new socket, nothing is lost
      this.log('reconnect', `attempt ${m.reconnectAttempt ?? '?'}`);
      return this.save();
    }
    if (t.callStarted) return;
    t.callStarted = Date.now();
    this.callSid = m.callSid;
    this.lastLine = t.greeting;
    t.transcript.push({ role: 'agent', text: t.greeting, at: Date.now() });
    this.log('setup', 'call connected');
    this.armSilence(t.greeting);
    return this.save();
  }

  // The caller talked over us. Keep only the words they actually heard.
  onInterrupt(m) {
    const t = this.t, last = t.transcript.findLast((x) => x.role === 'agent');
    this.quiet();
    const heard = m.utteranceUntilInterrupt ?? '', short = m.durationUntilInterruptMs < UNHEARD_MS;
    // Cut off before our question was out: they are not answering it, they are still finishing the last answer.
    const early = short || (t.stage === 'interview' && heard.length < this.lastLine.lastIndexOf(lastQuestion(this.lastLine)) + 10);
    if (early && t.transcript.length === this.before?.lines + 2) this.unheard = short ? 'gone' : 'cut';
    if (last && m.utteranceUntilInterrupt !== undefined) { last.text = `${heard} ...`; last.cut = true; }
    this.log('interrupt', `after ${m.durationUntilInterruptMs} ms`);
    this.cuts = m.durationUntilInterruptMs < LOUD_MS ? (this.cuts || 0) + 1 : 0;
    this.cutAfter = m.durationUntilInterruptMs;
    clearTimeout(this.endTimer);
    clearTimeout(this.recover);
    this.recover = setTimeout(() => this.resume(), NOISE_MS);
    return this.save();
  }

  // speaker-events: who started and stopped making sound, and when.
  onInfo(m) {
    this.log('info', `${m.name}=${typeof m.value === 'string' ? m.value : JSON.stringify(m.value)}`);
    if (m.name === 'clientSpeaking') {
      this.quiet();
    } else if (m.name === 'agentSpeaking' && m.value === 'on') {
      this.talking = true;
      this.armSilence(this.lastLine);
    } else if (m.name === 'agentSpeaking') {
      this.talking = false;
      // The interrupt message, if there is one, comes right after this event.
      if (this.endReason) setTimeout(() => { if (this.cutAfter === undefined) this.hangUp(); }, 600);
      else this.armSilence('');
    }
  }

  onClose(code) {
    const t = this.t;
    this.ws = null;
    this.quiet();
    clearTimeout(this.recover);
    clearTimeout(this.wrapTimer);
    this.wrapTimer = null;
    if (!t) return;
    t.live = false;
    this.log('hangup', `socket closed (${code})`);
    if (t.callStarted && !t.counted) { t.counted = true; budget(this.env, '/spend', { minutes: (Date.now() - t.callStarted) / 60000 }).catch(() => {}); }
    this.onHangup();
    this.state.waitUntil(this.save());
  }

  // The caller heard the notice (it cannot be interrupted) and answered: that is the consent
  // Twilio asks us to keep a record of. No phone number and no words are stored with it.
  recordConsent() {
    if (this.t.consented) return;
    this.t.consented = Date.now();
    budget(this.env, '/consent', { callSid: this.callSid, at: this.t.consented, notice: NOTICE, how: 'stayed on the line and spoke after the notice', lang: this.t.lang }).catch(() => {});
  }

  // ---- what we tell Twilio ----------------------------------------------------------------
  send(message) { try { this.ws?.send(JSON.stringify(message)); } catch {} }
  waitFor(ask) { this.send({ type: 'config', session: { speechTimeout: PATIENCE_MS[ask], eotThreshold: SURE[ask] || 0.5 } }); }

  speak(text, { interruptible, ...timing } = {}) {
    const t = this.t;
    if (this.tell && !t.ending) { text = `${this.tell} ${text}`; t.toldInSpanish = true; }
    this.tell = null;
    this.lastLine = text;
    this.cutAfter = undefined;
    // A TV or a busy street keeps cutting us off. From here on our lines go through whole.
    if (this.cuts >= 2 && !this.loud && !t.ending) { this.loud = true; this.log('loud'); text = `${say(t.lang).noisy} ${text}`; }
    if (this.loud) interruptible = false;
    const parts = text.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]*\s*/g) || [text];
    parts.forEach((token, i) => this.send({
      type: 'text', token, last: i === parts.length - 1,
      ...(t.lang === 'es' ? { lang: 'es-US' } : {}), ...(interruptible === false ? { interruptible: false } : {}),
    }));
    t.transcript.push({ role: 'agent', text: parts.join('').trim(), at: Date.now(), ...timing });
    this.log('say', JSON.stringify({ ...timing, text }));
    this.armSilence(text);
  }

  // Cut off by a noise, not by words: say the question again, or the goodbye.
  resume() {
    if (!this.ws || this.working) return;
    if (this.t.ending) return this.goodbyeAgain();
    this.noises = (this.noises || 0) + 1;
    this.log('resume', 'cut off, but nobody spoke');
    if (this.noises > 2) return this.armSilence(''); // a loud room: stop talking against it
    this.speak(lastQuestion(this.lastLine));
  }

  // Last words. The call ends when Twilio reports that they have been spoken.
  farewell(text, opts) {
    this.tell = null;
    this.speak(text, opts);
    this.t.ending = true;
    this.quiet();
    this.endReason = this.t.stage;
    this.endTimer = setTimeout(() => this.hangUp(), 4000 + text.split(' ').length * 420);
    return this.save();
  }
  goodbyeAgain() {
    if (!this.endReason) return;
    if (this.cutAfter > HEARD_MS) return this.hangUp();
    this.t.transcript.pop();
    this.farewell(this.lastLine, { interruptible: false });
  }
  hangUp() {
    if (!this.endReason) return;
    clearTimeout(this.endTimer);
    this.send({ type: 'end', handoffData: JSON.stringify({ reason: this.endReason }) });
    this.endReason = null;
  }

  // ConversationRelay is silent while the caller is, so the silence timer is ours. It starts when
  // Twilio says we stopped speaking, or after a guess if that event is missing.
  armSilence(text) {
    this.quiet();
    if (this.t.ending) return;
    this.silence = setTimeout(() => this.onSilence(), SILENCE_MS + text.split(/\s+/).filter(Boolean).length * 400);
  }
  quiet() { clearTimeout(this.silence); this.silence = null; }
  onSilence() {
    const t = this.t, L = say(t.lang);
    if (!this.ws || t.ending || this.working) return;
    this.silences = (this.silences || 0) + 1;
    this.log('silence', this.silences);
    if (this.silences === 1) { this.speak(L.still); return this.save(); }
    this.keepWhatWeHave();
    return this.farewell(L.silentBye(t.web ? null : t.code));
  }
  wrapUp() {
    const t = this.t;
    if (!this.ws || t.ending) return;
    this.keepWhatWeHave();
    this.log('limit', 'longest call reached');
    return this.farewell(say(t.lang).limit(t.web ? null : t.code));
  }
}
