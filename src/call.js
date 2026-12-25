// The interview. One Durable Object per call holds the notes, the transcript and the letter.
//
//   caller is talking     -> partial transcripts -> prepare(): notes and the next line, ahead of time
//   caller stops talking  -> final transcript    -> turn(): the code picks the question, the line is ready
//
// The code decides what to ask and when to stop. The model only listens and phrases.
import {
  PLAN, CODE_LENGTH, say, safetyKind, safetyLine, rules, room, ownWords, grounded, plainYes, unsure, notQuite,
  closing, detail, didNotHear, sayAgain, fixed, hasTime, holdOn, goodbye, noAnswer, noCode, yesInNoise, mentionsBefore, spokenDigits, readOut, inShort, pickLang, heardRight, clock, wrongRoom, putRight, repaired, aboutUs, withoutWhen, whenOnly, newStart, withThe, roomIn, notRepair, plainNo, asksCode, saysYes, place, rooms, toldThem, calm, feels, stems, saidRoom,
} from './lines.js';
import { takeNotes, nextLine, readBackLine, writeLetter } from './brain.js';
import { buildLetter, checked, enough, exactDate, facts, faithful, invented, longDate, meansLandlord, soon, spokenDate } from './letter.js';
import { Phone } from './phone.js';

const DAY = 24 * 3600e3;
const KEEP_WORDS = DAY; // what was said on the call
const KEEP_PAGE = 30 * DAY; // the notes and the letter, so a second call can build on them
const MAX_TURNS = 14;
const PAUSE_MS = 260; // transcript unchanged this long: start preparing an answer
const ALARM_MS = 1500; // gas, CO or fire in a story without a pause: cut in after this long

export class Call extends Phone {
  inbox = []; // caller speech that has not been handled yet
  working = false;
  draftNo = 0;

  async fetch(request) {
    const { pathname: path } = new URL(request.url);
    const t = await this.load();
    if (path === '/init') return t ? new Response('in use', { status: 409 }) : this.init(await request.json());
    if (!t) return Response.json({ found: false }, { status: 404 });
    if (path === '/state') return Response.json(view(t));
    if (path === '/events') return Response.json(t.events);
    if (path === '/again') return this.handOver(await request.json());
    if (path === '/sample') return this.keepAsSample();
    if (path === '/delete') {
      if (t.live || t.sample) return new Response('not this one', { status: 409 });
      await this.erase();
      return Response.json({ deleted: true });
    }
    return request.headers.get('Upgrade') === 'websocket' ? this.accept() : new Response('not found', { status: 404 });
  }

  // `prior` is the request this call is about, when someone calls again from its page.
  async init({ code, web, ai, tz, lang, greeting, prior }) {
    this.t = {
      code, web, ai, tz, greeting, created: Date.now(), callStarted: 0, live: false, ending: false,
      kind: 'first', stage: 'interview', lang, notes: {}, asked: {}, skipped: [], lastAsk: 'problem', turns: 0,
      urgent: false, safety: null, earlier: [], next: null, transcript: [], events: [], letter: null, es: null,
    };
    if (prior) this.continueFrom(prior);
    await this.save();
    await this.state.storage.setAlarm(this.t.created + KEEP_WORDS);
    return new Response('ok');
  }

  // A day later the words go, a month later everything does.
  async alarm() {
    const t = await this.load();
    if (!t || Date.now() >= t.created + KEEP_PAGE - 60e3) return this.erase();
    t.transcript = []; t.events = [];
    await this.save();
    await this.state.storage.setAlarm(t.created + KEEP_PAGE);
  }
  // Our own test call, for people who want to try the second call without making a first one.
  // It stays, nobody can delete it, and whoever calls again about it gets a page of their own.
  async keepAsSample() {
    Object.assign(this.t, { sample: true, next: null });
    await this.state.storage.deleteAlarm();
    await this.save();
    return Response.json({ sample: true });
  }
  async erase() { this.t = null; await this.state.storage.deleteAlarm(); await this.state.storage.deleteAll(); }

  // ---- a second call about the same repair ------------------------------------------------
  // What the next call needs to know about this one.
  async handOver({ code }) {
    const { created, tz, lang, notes, urgent, earlier } = this.t;
    if (!notes.problem) return Response.json({ found: false }, { status: 404 });
    if (!this.t.sample) { this.t.next = code; await this.save(); }
    return Response.json({ code: this.t.code, created, tz, lang, notes, urgent, earlier });
  }

  continueFrom(prior) {
    const t = this.t, { happened, now, ...carried } = prior.notes;
    const reask = !carried.access || soon(carried.access) !== undefined; // "tomorrow" was days ago
    if (reask) delete carried.access;
    Object.assign(t, { kind: 'again', reask, tz: t.tz || prior.tz, lang: prior.lang, notes: carried, urgent: prior.urgent, earlier: [...prior.earlier, { code: prior.code, created: prior.created, tz: prior.tz }], lastAsk: 'happened', asked: { happened: 1 } });
    this.before = null;
    this.early = null;
  }

  // On the phone they say it: "I called you last week and nobody came", or start with the code.
  // Returns true if this answered them.
  async findEarlier(text) {
    const t = this.t;
    if (t.kind !== 'first' || t.notes.problem || t.stage !== 'interview') return false;
    const digits = spokenDigits(text);
    if (digits.length >= CODE_LENGTH) { await this.collect(digits); return true; }
    if (t.lookups || !mentionsBefore(text)) return false;
    t.lookups = 1;
    t.lastAsk = 'code';
    this.speak(say(t.lang).askCode);
    this.waitFor('code');
    return true;
  }

  // Before anything is broken: a hello, "I'm just testing", a landlord on the line, a joke. And
  // "what was the code again?", at any time. Returns true if this answered them.
  aside(text) {
    const t = this.t, L = say(t.lang);
    if (t.kind === 'first' && asksCode(text)) {
      this.speak(`${t.web ? L.codeHere : L.codeIs(t.code)} ${t.stage === 'confirm' ? L.confirm : L.ask[t.lastAsk]}`);
      return true;
    }
    const kind = this.noRepairYet() && (notRepair(text) || (t.asides && plainNo(text) && 'fine'));
    if (!kind) return false;
    this.log('aside', kind);
    if (!['hello', 'vague', 'question'].includes(kind)) t.asides = (t.asides || 0) + 1;
    if (t.asides > (kind === 'fine' ? 1 : 3)) { this.farewell(L.nothing); return true; } // "No, nothing's broken."
    this.speak(kind === 'question' ? L.goAhead : kind === 'else' ? L.onlyRepairs : `${{ hello: this.tell ? '' : L.hello, vague: L.canHelp }[kind] ?? L.tryIt} ${L.ask.problem}`.trim());
    this.waitFor('problem');
    return true;
  }
  noRepairYet() { return this.t.kind === 'first' && this.t.stage === 'interview' && !this.t.notes.problem; }

  // The answer to "do you have the code?". Returns false when they went on to the problem instead.
  async onCode(text) {
    const t = this.t, L = say(t.lang), digits = spokenDigits(text), words = text.split(/\s+/).length;
    if (digits.length > 1 || (digits && (this.digits || words < 3))) await this.collect(digits);
    else if (saysYes(text)) this.speak(L.goAhead);
    else {
      t.lastAsk = 'problem';
      if (words > 5 && !noCode(text)) return false;
      this.speak(L.noCode);
      this.waitFor('problem');
    }
    return true;
  }

  // People read a code out in pieces, or type it one key at a time.
  collect(digits) {
    this.digits = (this.digits || '') + digits;
    if (this.digits.length < CODE_LENGTH) return this.armSilence('');
    const code = this.digits.slice(0, CODE_LENGTH);
    this.digits = '';
    return this.lookUp(code);
  }
  onSilence() {
    if (!this.digits || !this.ws || this.working) return super.onSilence();
    this.speak(say(this.t.lang).moreDigits(this.digits));
    return this.save();
  }

  async lookUp(code) {
    const t = this.t, L = say(t.lang);
    const prior = code === t.code ? null : await priorRequest(this.env, code, t.code);
    t.lookups = (t.lookups || 0) + 1;
    this.log('code', prior ? 'found' : 'not found');
    if (prior) {
      this.continueFrom(prior);
      this.speak(say(t.lang).found(spokenDate(prior.created, t.lang, prior.tz), inShort(prior.notes.problem)));
    } else {
      t.lastAsk = t.lookups > 2 ? 'problem' : 'code';
      this.speak(t.lookups > 2 ? L.notFound : L.codeAgain);
    }
    this.waitFor(t.lastAsk);
    return this.save();
  }

  // The # key means "I'm done", the button on the page sends it too. Digits are an earlier page code.
  onKey(key) {
    const t = this.t;
    if (key === '#') {
      if (Date.now() - (this.digitAt || 0) < 3000) return; // the # after a code
      this.log('dtmf', '#');
      return t.notes.problem ? this.close() : this.farewell(say(t.lang).nothing);
    }
    if (!/\d/.test(key) || t.kind !== 'first' || t.notes.problem) return;
    this.digitAt = Date.now();
    return this.collect(key);
  }

  // ---- one caller turn --------------------------------------------------------------------
  // Partial transcripts arrive about five times a second while the caller talks. When one holds
  // still for a moment we start on the answer. If the caller goes on, that work is thrown away.
  overhear(text, lang) {
    clearTimeout(this.pause);
    text = this.partial = heardRight(text);
    if (this.working || this.t.ending) return;
    if (!this.t.safety && safetyKind(text)) { // the one answer that does not wait for the end of the turn
      this.alarm ||= Date.now();
      this.pause = setTimeout(() => this.hear(text, lang).catch((e) => this.log('error', e.stack || e)), Math.min(PAUSE_MS, this.alarm + ALARM_MS - Date.now()));
      return;
    }
    this.alarm = 0;
    this.pause = setTimeout(() => {
      if (this.working || this.t.lastAsk === 'code' || (this.noRepairYet() && notRepair(text))) return;
      const from = this.start(text);
      if (this.early?.key !== key(from.text)) this.early = this.prepare(from, pickLang(this.t.lang, lang, text));
    }, /[^.][.!?]$/.test(text) ? 0 : PAUSE_MS);
  }

  async hear(text, lang) {
    clearTimeout(this.pause);
    this.alarm = 0;
    text = heardRight(text);
    // Now and then the final transcript loses the last word the partial one had.
    if (this.partial && key(this.partial).startsWith(`${key(text)} `)) { this.log('kept', `"${this.partial}" over "${text}"`); text = this.partial; }
    this.partial = null;
    if (this.t.ending && !this.reopen(text)) return;
    this.inbox.push({ text, lang });
    if (this.working) return; // the turn in progress sees the inbox and drops its reply
    this.working = true;
    try {
      while (this.inbox.length) {
        const batch = this.inbox.splice(0);
        await this.turn(batch.map((b) => b.text).reduce(join), batch.at(-1).lang);
        if (this.inbox.length) this.unheard = 'gone';
      }
    } finally { this.working = false; }
  }

  // Where a turn starts from. Usually that is the present. But if the caller kept talking and never
  // heard our question, it is one turn, not two: go back and take both halves together.
  start(text) {
    const b = this.before;
    if (this.unheard && b && !this.t.safety) return { ...b.state, transcript: this.t.transcript.slice(0, b.lines), text: join(b.text, text), rejoined: true, known: { ...this.t.notes }, cut: this.unheard === 'cut' && this.lastLine };
    return { ...this.t, text };
  }

  // Starts the model calls for what the caller said: the notes, and the line for the question the
  // rules expect next. Once the notes are in, the line for the real next question too.
  prepare(from, lang) {
    const { kind, stage, text, notes, skipped, transcript } = from, { ai } = this.t;
    const asked = stage === 'interview' ? from.lastAsk : null, keys = keysOf(kind);
    const saidByUs = transcript.filter((x) => x.role === 'agent').map((x) => x.text);
    const heard = `${transcript.filter((x) => x.role === 'caller').map((x) => x.text).join(' ')} ${text} ${kind === 'again' ? facts(notes) : ''}`;
    const blank = asked && unsure(text);
    const guess = blank ? {} : rules(text, asked, notes);
    const soFar = [...new Set(['problem', ...keys])].map((f) => notes[f]).filter(Boolean).join('; ');
    const memo = {}, nothing = Promise.resolve(null);
    const line = (ask) => (memo[ask] ||= ai ? nextLine(this.env, { lang, ask, after: asked, caller: text, soFar, said: [...saidByUs.slice(1), from.cut].filter(Boolean).slice(-3) }, this.spend) : nothing);
    const readBack = (all) => (memo[facts(all)] ||= ai ? readBackLine(this.env, { kind, lang, notes: all }, this.spend) : nothing);
    const likely = asked && !blank && missing(from, guess);
    if (likely) line(likely);

    const start = Date.now();
    const work = async () => {
      if (blank || sayAgain(text)) return { notes: {}, intent: blank ? 'unknown' : 'repeat', urgent: false, ms: 0 };
      if (aboutUs(text) && !ownWords(text)) return { notes: {}, intent: 'question', urgent: false, ms: 0 }; // "Are you a real person?" is not a repair
      if (asked && noAnswer(text)) return { notes: {}, intent: goodbye(text) ? 'finished' : asked !== 'problem' && /^(no|nope|nah|not really)\b/i.test(text) ? 'unknown' : 'none', urgent: false, ms: 0 };
      const out = (ai && await takeNotes(this.env, { kind, about: inShort(notes.problem), lang, notes, agent: saidByUs.at(-1) || '', caller: text }, this.spend)) || scripted(guess, asked, stage === 'confirm' && newStart(text));
      out.ms = Date.now() - start;
      if (out.intent === 'repeat' && !didNotHear(text)) out.intent = 'answer';
      // What happened since the first letter is evidence, so it is written down word for word.
      if (kind === 'again' && asked) { for (const f of ['happened', 'now']) if (guess[f]) guess[f] = repaired(guess[f], out.notes[f]); delete out.notes.happened; delete out.notes.now; if (!['question', 'repeat', 'unknown'].includes(out.intent)) Object.assign(out.notes, guess); }
      const known = new Set(stems(`${heard} ${notes.problem || ''}`));
      for (const f of keys) {
        if (out.notes[f]) out.notes[f] = calm(out.notes[f], heard);
        const v = out.notes[f];
        if (!v || v === notes[f]) continue;
        // What is broken was settled when we asked. Later it only changes in the caller's own words.
        if (f === 'problem' && notes.problem && stems(v).some((w) => !known.has(w))) { (out.dropped ||= {})[f] = v; delete out.notes[f]; continue; }
        if (f === 'location' && room(v) && saidRoom(room(v), heard)) out.notes[f] = roomIn(room(v), lang);
        else if (f === 'location' && (room(v) || !place(v, asked === f))) { (out.dropped ||= {})[f] = v; if (asked === f && guess[f]) out.notes[f] = guess[f]; else delete out.notes[f]; }
        else if (f === 'before' && !toldThem(v)) { (out.dropped ||= {})[f] = v; delete out.notes[f]; }
        else if (!grounded(v, heard) || (f === 'impact' && blames(v) && !blames(heard)) || (f === 'impact' && f !== asked && grounded(v, out.notes.problem || ''))) { // not what they said: their own words, or nothing
          (out.dropped ||= {})[f] = v;
          if (f === asked && !notes[f] && guess[f]) out.notes[f] = guess[f]; else delete out.notes[f];
        }
      }
      // A short answer about daily life says it better than a note about it.
      if (asked === 'impact' && out.notes.impact && guess.impact?.split(' ').length <= 18 && !keys.some((f) => !['impact', 'problem'].includes(f) && out.notes[f] && out.notes[f] !== notes[f])) out.notes.impact = repaired(guess.impact, out.notes.impact);
      // An answer goes in one place, so the effect is not written under the problem as well.
      if (asked === 'impact' && out.notes.impact && out.notes.problem) out.notes.problem = out.notes.problem.split(/(?<=[.!?])\s+/).filter((s) => !grounded(s, out.notes.impact, 0) || grounded(s, notes.problem || '', 0)).join(' ') || notes.problem;
      const before = notes.problem?.replace(/[.\s]+$/, ''); // "Roaches in the kitchen, it's disgusting"
      if (asked === 'impact' && out.notes.impact && before && out.notes.problem?.startsWith(before) && grounded(out.notes.problem.slice(before.length), out.notes.impact, 0)) delete out.notes.problem;
      if (this.loud && !notes.access && out.notes.access && !hasTime(out.notes.access)) delete out.notes.access;
      for (const f of keys) if (out.notes[f]) out.notes[f] = clock(out.notes[f]).replace(/(?<![ap]\.m)([.!?] )(\p{Ll})/gu, (_, end, x) => end + x.toUpperCase());
      for (const f of ['location', 'started', 'access']) if (out.notes[f]) out.notes[f] = out.notes[f].replace(/[.\s]+$/, '');
      for (const f of ['location', 'started']) if (out.notes[f]) out.notes[f] = out.notes[f].replace(/,? (?:not|no) [^,]+$/i, ''); // "Wednesday, not Thursday"
      if (out.notes.started) out.notes.started = whenOnly(out.notes.started, notes.started);
      const extra = kind === 'first' && detail(text), problem = out.notes.problem || notes.problem;
      if (extra && problem && !grounded(extra, facts({ ...notes, ...out.notes }))) out.notes.problem = `${problem.replace(/[.\s]+$/, '')}. ${extra.charAt(0).toUpperCase()}${extra.slice(1)}.`;
      if (!notes.location && !out.notes.location && guess.location) out.notes.location = guess.location; // the toilet is in the bathroom
      if (!notes.started && !out.notes.started && guess.started && text.split(' ').length < 6) out.notes.started = guess.started; // "Yesterday." when we had moved on
      // What we took from the first half still counts. And an answer is never lost: if nothing in it
      // was understood, it goes under the question we asked.
      for (const f of keys) if (from.known?.[f] && !notes[f] && !out.notes[f]) out.notes[f] = from.known[f];
      if (out.intent === 'answer' && ['problem', 'impact'].includes(asked) && !notes[asked] && (guess[asked]?.includes(' ') || (guess[asked] && feels[lang](guess[asked]))) && !keys.some((f) => out.notes[f] && out.notes[f] !== notes[f])) out.notes[asked] = guess[asked];
      // "The ceiling drips, we keep a bucket under it" has the answer to a later question in it.
      if (asked === 'problem' && guess.impact && !notes.impact && out.intent === 'answer') {
        out.notes.impact ||= guess.impact;
        if (!out.notes.problem || !grounded(out.notes.problem, guess.problem, 0)) out.notes.problem = guess.problem; // and not in both places
      }
      if (guess.impact && keys.includes('impact') && !['problem', 'impact'].includes(asked) && !text.includes('?') && !keys.some((f) => out.notes[f] && out.notes[f] !== notes[f])) Object.assign(out, { intent: 'answer' }).notes.impact = guess.impact;
      if (asked === 'problem' && rooms(text)) out.notes.location = rooms(text); // three broken things in three rooms
      const mixUp = kind === 'first' && wrongRoom(text, notes), what = out.notes.problem || notes.problem;
      if (mixUp) { out.notes.location = mixUp.right; if (what) out.notes.problem = putRight(what, mixUp) || what; }
      if (out.notes.problem) out.notes.problem = withoutWhen(out.notes.problem, out.notes.started || notes.started);
      if (out.notes.problem && lang === 'en') out.notes.problem = withThe(out.notes.problem);
      const next = asked && missing(from, out.notes);
      if (next) line(next); else if (asked) readBack({ ...notes, ...out.notes });
      return out;
    };
    return { key: key(text), lang, heard: work(), line, readBack };
  }

  async turn(text, detected) {
    const t = this.t;
    if (t.ending) return;
    const at = Date.now();
    const wasEnglish = t.lang !== 'es';
    t.lang = pickLang(t.lang, detected, text);
    this.recordConsent();
    this.log('prompt', `${detected || '-'} ${text}`);
    if (t.lastAsk === 'code' && !safetyKind(text)) {
      this.unheard = this.before = null;
      const last = t.transcript.at(-1), more = this.digits && last.role === 'caller'; // the next piece of a code
      if (more) last.text = `${last.text} ${text}`; else t.transcript.push({ role: 'caller', text, at });
      if (await this.onCode(text)) return this.save();
      if (!more) t.transcript.pop();
    }
    const L = say(t.lang), from = this.start(text), danger = !t.safety && safetyKind(from.text);
    const gone = this.unheard === 'gone', was = { ...t.notes };
    let shown = from.rejoined ? unecho(this.before.text, text) : text; // on the page, nothing twice
    if (gone && from.rejoined) shown = join(this.before.shown, shown);
    this.unheard = false;
    text = from.text;
    this.before = { text, shown, lines: from.transcript.length, state: structuredClone(Object.fromEntries(REWIND.map((k) => [k, from[k]]))) };
    if (from.rejoined) {
      Object.assign(t, structuredClone(this.before.state));
      if (gone) t.transcript.length = from.transcript.length; // nobody heard our line, so it was never said
      else this.before.lines = t.transcript.length;
      this.log('rejoin', text);
    }

    const ready = !danger && this.early?.key === key(text) && this.early.lang === t.lang && this.early;
    this.early = null;
    t.transcript.push({ role: 'caller', text: shown, at });
    t.turns++;
    if (danger) return this.emergency(danger, text);
    if (wasEnglish && t.lang === 'es' && !t.toldInSpanish) this.tell = L.notice; // goes before our first line in Spanish
    if (t.stage === 'confirm' && (plainYes(text) || (this.loud && yesInNoise(text)))) return this.close();
    if (!asksCode(text) && await this.findEarlier(text)) return this.save();
    if (t.kind === 'again' && t.stage === 'interview' && fixed(text)) return this.close(L.glad);
    if (holdOn(text)) { this.silences = -1; this.before = null; this.speak(L.takeTime); return this.save(); }
    if (this.aside(text)) { this.before = null; return this.save(); }

    const work = ready || this.prepare({ ...from, lastAsk: t.lastAsk }, t.lang);
    const heard = await work.heard;
    const notesMs = Date.now() - at;
    const changed = keysOf(t.kind).filter((f) => heard.notes[f] && heard.notes[f] !== t.notes[f]);
    for (const f of changed) t.notes[f] = heard.notes[f];
    t.urgent ||= heard.urgent;
    const fix = ['location', 'started'].find((f) => was[f] && t.notes[f] !== was[f]); // "sorry, the living room"
    this.log('notes', JSON.stringify({ wait: notesMs, model: heard.ms, ready: !!ready, intent: heard.intent, set: Object.fromEntries(changed.map((f) => [f, t.notes[f]])), dropped: heard.dropped }));
    this.save();
    if (this.inbox.length) return; // still talking: answer the whole thought instead

    if (heard.intent === 'repeat' && !changed.length) return this.speak(this.lastLine);
    if (t.stage === 'confirm') return this.afterReadBack(heard.intent, changed, work, text);

    if (heard.intent === 'finished' && !t.notes.problem) return this.farewell(L.nothing);
    if (this.noRepairYet() && heard.intent !== 'question' && (t.asides = (t.asides || 0) + 1) > 3) return this.farewell(L.nothing);
    if (t.notes.problem && (heard.intent === 'unknown' || (heard.intent !== 'question' && t.asked[t.lastAsk] >= 2))) t.skipped.push(t.lastAsk);
    const next = missing(t);
    if (t.turns >= MAX_TURNS && !t.notes.problem) return this.farewell(L.nothing);
    if (!next || heard.intent === 'finished' || t.turns >= MAX_TURNS) return this.readBack({ at, notesMs, work });

    let line;
    if (this.tell) line = L.ask[next];
    else if (heard.intent === 'unknown') line = `${L.fine} ${L.ask[next]}`;
    else if (fix) line = `${L.corrected(fix, inShort(t.notes[fix]))} ${L.ask[next]}`;
    else if (heard.intent === 'none') line = `${L.gotIt} ${L.ask[next]}`;
    else if (aboutUs(text, t.lang)) line = `${aboutUs(text, t.lang)} ${L.ask[next]}`;
    else if (next === 'problem' && !text.includes('?')) line = L.onlyRepairs;
    else line = (await work.line(next)) || `${L.gotIt} ${L.ask[next]}`;
    if (this.inbox.length) return;
    t.lastAsk = next;
    t.asked[next] = (t.asked[next] || 0) + 1;
    this.speak(line, { notesMs, replyMs: Date.now() - at });
    this.waitFor(next);
    return this.save();
  }

  // ---- finishing --------------------------------------------------------------------------
  // Most callers cannot see the page, so they hear what the letter will say before it is final.
  async readBack({ at = Date.now(), notesMs, work, only }) {
    const t = this.t, L = say(t.lang);
    t.stage = 'confirm';
    this.draft();
    let summary;
    if (only) summary = `${L.changed} ${readOut(L, t.notes, only)}`;
    else {
      const said = await work.readBack(t.notes);
      if (this.inbox.length) return;
      // This is where a wrong word does the most harm, so the model's version is checked first.
      const good = faithful(said, t.notes, keysOf(t.kind));
      if (said && !good) this.log('refused', said);
      summary = `${L.readBack} ${good || readOut(L, t.notes, keysOf(t.kind))}`;
    }
    this.speak(`${summary} ${L.confirm}`, { notesMs, replyMs: Date.now() - at });
    this.waitFor('confirm');
    return this.save();
  }

  async afterReadBack(intent, changed, work, text) {
    const t = this.t, L = say(t.lang);
    if (changed.length) return this.readBack({ only: changed.includes('problem') ? ['problem'] : changed });
    t.unsure = (t.unsure || 0) + 1;
    let line = L.whatToChange;
    if (intent !== 'no' && !notQuite(text)) {
      if (!aboutUs(text) && (intent === 'yes' || intent === 'finished' || t.unsure > 2)) return this.close();
      const answer = aboutUs(text, t.lang), reply = !answer && intent === 'question' && await work.line('confirm');
      line = answer ? `${answer} ${L.confirm}` : reply && reply.split(' ').length < 32 ? reply : L.confirm;
    }
    if (this.inbox.length) return;
    this.speak(line);
    return this.save();
  }

  close(line) {
    const t = this.t, L = say(t.lang);
    t.stage = 'done';
    if (line) t.fixed = true; // nothing left to write
    else if (!t.letter) this.draft();
    this.log('done', line ? 'already fixed' : 'letter ready');
    return this.farewell(line || (t.web ? L.readyWeb(!!t.es) : L.ready(t.code, !!t.es)));
  }

  // They talked over our goodbye. "Perfect, thanks" needs no answer, "wait, it was Wednesday" does.
  reopen(text) {
    const last = this.t.transcript.findLast((x) => x.role === 'caller');
    if (this.t.safety && last && key(text).startsWith(key(last.text))) { // the rest of the sentence we cut into, if they finished it
      if (/[.!?]$/.test(text)) last.text = text;
      return false;
    }
    if (this.cutAfter === undefined) return false;
    if (this.t.safety || closing(text)) {
      if (last) last.text = join(key(text).startsWith(key(last.text.split(' ').at(-1))) ? last.text.replace(/ ?\S+$/, '') : last.text, text).trim(); // "Yes. Per" "Perfect, thank you."
      this.goodbyeAgain();
      return false;
    }
    this.log('reopen', text);
    Object.assign(this.t, { ending: false, stage: this.t.fixed ? 'interview' : 'confirm', fixed: false });
    this.endReason = null; this.cutAfter = undefined; this.before = null;
    return true;
  }

  async emergency(kind, text) {
    const t = this.t, main = t.kind === 'again' ? 'now' : 'problem', had = { ...t.notes };
    t.safety = kind; t.urgent = true; t.stage = 'done';
    t.notes[main] ||= ownWords(text) || text;
    if (room(text)) t.notes.location ||= room(text);
    if (t.lang === 'en') t.notes.problem = withThe(t.notes.problem);
    this.log('safety', `${kind}: fixed message, no model`);
    this.farewell(safetyLine(kind, t.lang), { interruptible: false });
    this.draft();
    setTimeout(() => this.afterwards(text, main, had).catch((e) => this.log('error', e.stack || e)), 1200);
    return this.save();
  }
  // Tidier notes for the page, while the caller is on the way out, and with the end of the sentence we cut into.
  async afterwards(text, main, had) {
    const t = this.t, said = t.transcript.findLast((x) => x.role === 'caller').text;
    if (key(said).startsWith(key(text))) text = said;
    if (!had[main]) t.notes[main] = ownWords(text) || text;
    if (room(text)) t.notes.location ||= room(text);
    const tidy = t.ai ? await takeNotes(this.env, { kind: t.kind, about: inShort(t.notes.problem), lang: t.lang, notes: {}, agent: '', caller: text }, this.spend) : null;
    for (const f of keysOf(t.kind)) if (!had[f] && tidy?.notes[f] && grounded(tidy.notes[f], text) && !/\bnow\b|ahora/i.test(f === 'started' && tidy.notes[f])) t.notes[f] = tidy.notes[f];
    if (t.lang === 'en') t.notes.problem = withThe(t.notes.problem);
    this.draft();
    return this.save();
  }

  // Hung up early, went silent, or ran out of time: write what we have.
  onHangup() { if (this.t.notes.problem && !this.t.letter && !this.t.fixed) this.draft(); }
  keepWhatWeHave() { if (this.t.notes.problem) { this.t.stage = 'done'; this.draft(); } }

  // The template version is there at once. The better written one replaces it a moment later.
  // Landlords get English. A Spanish call keeps Spanish notes and gets them translated here. Until
  // that has worked there is one letter, in Spanish: better than one that is half and half.
  draft() {
    const t = this.t, { kind, notes } = t, mine = ++this.draftNo, spanish = t.lang === 'es';
    t.letter = buildLetter(t, notes, null, spanish ? 'es' : 'en');
    t.es = null;
    if (!t.ai || (!spanish && (t.safety || !enough(notes)))) return; // little to say: keep it literal
    const first = t.earlier[0], said = first || t;
    const callerWords = t.transcript.filter((x) => x.role === 'caller').map((x) => x.text).join('\n');
    const dated = (lang) => exactDate(notes.started, said.created, lang, said.tz);
    const startedOn = dated('en'), firstAsked = first && longDate(first.created, 'en', first.tz);
    const source = [facts(notes), callerWords, startedOn, firstAsked, dated('es'), first && longDate(first.created, 'es', first.tz)].filter(Boolean).join(' ');
    this.state.waitUntil(writeLetter(this.env, { kind, lang: t.lang, notes, firstAsked, callerWords, you: meansLandlord(notes) }, this.spend).then((w) => {
      if (!w || mine !== this.draftNo) return;
      const english = { ...notes };
      if (spanish) {
        for (const f in w.en) if (!invented(w.en[f], source)) english[f] = w.en[f];
        if (english.problem === notes.problem) return this.log('letter', 'not translated'); // stays in Spanish
      }
      const body = checked(w.body, `${source} ${facts(english)}`, english, 'en', startedOn, first);
      t.letter = buildLetter(t, english, body);
      if (spanish) t.es = buildLetter(t, notes, checked(w.es, source, notes, 'es', dated('es'), first), 'es');
      this.log('letter', `written, model text ${body ? 'used' : 'refused'}`);
      return this.save();
    }));
  }
}

// Finds a request by its page code and tells it which call continues it.
export async function priorRequest(env, code, next) {
  const r = await env.CALLS.get(env.CALLS.idFromName(code), { locationHint: 'enam' }).fetch('https://call/again', { method: 'POST', body: JSON.stringify({ code: next }) });
  return r.ok ? r.json() : null;
}

const REWIND = ['kind', 'reask', 'notes', 'asked', 'skipped', 'lastAsk', 'stage', 'urgent'];
const keysOf = (kind) => [...PLAN[kind].ask, ...PLAN[kind].also];
const missing = ({ kind, notes, skipped, reask }, extra = {}) => [...PLAN[kind].ask, ...(reask ? ['access'] : [])].find((f) => !notes[f] && !extra[f] && !skipped.includes(f));

// Without a model: what the rules caught.
const scripted = (guess, asked, started) => ({ notes: asked ? { ...guess } : started ? { started } : {}, intent: 'answer', urgent: false });

// "A cold from the cold nights."
const blames = (s) => /\b(from|por)\b/i.test(s);

// The same words, however the speech recognizer spells and punctuates them this time.
const key = (s) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
// Two pieces of one utterance. The second piece sometimes repeats the end of the first, or all of it.
function join(a, b) {
  if (key(b).startsWith(key(a))) return b;
  const head = a.split(/\s+/), tail = b.split(/\s+/);
  for (let n = Math.min(4, head.length, tail.length); n; n--) if (key(head.slice(-n).join(' ')) === key(tail.slice(0, n).join(' '))) return [...head, ...tail.slice(n)].join(' ');
  return `${a} ${b}`;
}

// "... two days ago." "Ago. Oh, sorry, wait." The second piece without the word it repeats.
function unecho(a, b) {
  const joined = join(a, b).split(/\s+/), n = a.split(/\s+/).length;
  return joined.slice(n).join(' ') || b;
}

// What the page may see.
function view(t) {
  const { code, kind, created, tz, callStarted, live, stage, lang, urgent, safety, fixed: done, notes, transcript, letter, es, earlier, next, sample } = t;
  return { found: true, code, kind, created, tz, callStarted, live, stage, lang, urgent, safety, fixed: done, notes, transcript, letter, es, earlier, next, sample, asking: live && stage === 'interview' ? t.lastAsk : null };
}
