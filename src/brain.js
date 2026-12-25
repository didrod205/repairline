// Model calls. Small, fast ones during a turn (take notes, say one line, read back) and a larger
// one afterwards (write the letter). Every call has a deadline and returns null when it misses it,
// so whoever asks always has a scripted way to go on.
import { PLAN, loaded, reactAndAsk, say } from './lines.js';

// PhoneLLM is tuned for voice agents and usually answers in a few hundred milliseconds.
export const FAST = '@cf/daily-co/phonellm-mini-alpha-2';
export const WRITER = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
// Stand-ins for when PhoneLLM is slow or out of capacity. The Llama is quicker, the GLM keeps to JSON.
const SPARE_VOICE = '@cf/meta/llama-3.1-8b-instruct-fp8-fast';
const SPARE_NOTES = '@cf/zai-org/glm-4.7-flash';
// Neurons per million tokens [input, output], developers.cloudflare.com/workers-ai/platform/pricing
const RATE = { [FAST]: [5455, 21818], [WRITER]: [26668, 204805], [SPARE_VOICE]: [4119, 34868], [SPARE_NOTES]: [5500, 36400] };

// When PhoneLLM is out of capacity it usually stays that way for a while. Then its stand-in goes first.
const BUSY_MS = 60e3;
let busyUntil = 0;

async function run(env, model, messages, { ms, hedge, spare = model, max_tokens, temperature = 0 }, spent) {
  const ask = (m) => env.AI.run(m, { messages, max_tokens, temperature, ...(m === FAST || m === SPARE_NOTES ? { chat_template_kwargs: { enable_thinking: false } } : {}) }).then((r) => {
    const text = typeof r.response === 'string' ? r.response : r.response ? JSON.stringify(r.response) : r.choices?.[0]?.message?.content || '';
    const u = r.usage || {};
    const inTok = u.prompt_tokens || JSON.stringify(messages).length / 4, outTok = u.completion_tokens || text.length / 4;
    spent?.((inTok * RATE[m][0] + outTok * RATE[m][1]) / 1e6);
    return text;
  });
  // A second model is asked after `hedge` ms, or as soon as the first one fails, and the first
  // answer wins. Past the deadline we go on without a model.
  return new Promise((done) => {
    const plan = model === FAST && spare !== model && Date.now() < busyUntil ? [spare, model, spare] : [model, spare, model];
    let open = 0, timer, deadline;
    const finish = (text) => { clearTimeout(timer); clearTimeout(deadline); done(text); };
    const note = (m, e) => spent?.(0, `${m.split('/').pop()}: ${e}`), from = Date.now();
    const go = () => {
      const m = plan.shift();
      if (!m) return;
      open++;
      ask(m).then(finish, (e) => {
        open--;
        if (m === FAST && /capacity/i.test(e.message)) busyUntil = Date.now() + BUSY_MS;
        note(m, `${e.message} (after ${Date.now() - from} ms)`);
        if (plan.length) go(); else if (!open) finish(null);
      });
    };
    go();
    if (hedge) timer = setTimeout(go, hedge);
    deadline = setTimeout(() => { note(model, `no answer in ${ms} ms`); finish(null); }, ms);
  });
}

export function parseJson(s) {
  if (!s) return null;
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  const body = s.slice(a, b + 1);
  for (const t of [body, body.replace(/:\s*(?=[,}])/g, ': ""').replace(/,\s*([}\]])/g, '$1').replace(/\n/g, ' ')]) {
    try { return JSON.parse(t); } catch {}
  }
  return null;
}

// ---- notes --------------------------------------------------------------------------------
const NOTE = {
  first: {
    problem: 'what is broken or wrong, one or two short factual sentences. Extra facts about it (it is getting worse, water on the floor) belong here too.',
    location: 'the room or part of the home ("kitchen sink" means kitchen). "" if they did not say where.',
    started: 'only the time it started, in their words ("since Monday", "two days ago")',
    impact: 'what it does to the people living there ("can\'t cook", "the kids are cold", "worried about mold"). Water on the floor or a broken cabinet is problem, not impact. "" until the tenant says it.',
    access: 'days and times a repair person can come in, as a short phrase ("weekday mornings before noon")',
    before: 'what they already told the landlord about it, and what the landlord did, if they mention it ("called three times, no answer")',
  },
  again: {
    happened: 'what the landlord did or did not do since the first request, only that',
    now: 'how the problem itself is now, compared with before. "" until they say it.',
    access: 'days and times a repair person can come in, only if they say something new about it',
  },
};
const INTENTS = ['answer', 'correction', 'question', 'repeat', 'unknown', 'finished', 'yes', 'no', 'other'];

// Reads one caller turn and returns the updated notes, in the language of the call.
export async function takeNotes(env, { kind, about, lang, notes, agent, caller }, spent) {
  const keys = Object.keys(NOTE[kind]);
  const now = JSON.stringify(Object.fromEntries(keys.map((k) => [k, notes[k] || ''])));
  const out = await run(env, FAST, [
    { role: 'system', content: `You keep the notes while a tenant talks on the phone with an agent about ${kind === 'again' ? `a home repair they already asked for (${about})` : 'a home repair they need'}. Update the notes with what the tenant just said.

Notes:
${keys.map((k) => `- ${k}: ${NOTE[kind][k]}`).join('\n')}

Rules:
- Write the notes in ${lang === 'es' ? 'Spanish, because the tenant speaks Spanish' : 'English'}.
- Keep what is already noted unless the tenant corrects it. If they correct something, fix it everywhere${kind === 'first' ? ', also inside problem' : ''}.
- Use the tenant's own words. Never guess, never add risks, causes, or damage they did not mention. Use "" for anything they have not said.
- urgent is true only for danger: sparks, water near electricity, no heat in freezing weather, sewage, a door that cannot be locked.
- intent is one word: answer (they gave information), correction (they fixed something noted before), question (they asked the agent something), repeat (they did not hear, or ask to repeat), unknown (they do not know or do not want to say), finished (they want to end: that's all, bye), yes, no, other.

Answer with one line of JSON only:
{${keys.map((k) => `"${k}":""`).join(',')},"urgent":false,"intent":"answer"}` },
    { role: 'user', content: `Notes so far: ${now}\nAgent said: "${agent}"\nTenant said: "${caller}"\nJSON:` },
  ], { ms: 1800, hedge: 600, spare: SPARE_NOTES, max_tokens: 280 }, spent);
  const j = parseJson(out);
  return j && { notes: clean(j, keys), urgent: j.urgent === true, intent: INTENTS.includes(j.intent) ? j.intent : 'answer' };
}

const BLANK = /^(unknown|none|n\/a|desconocido|no especificado|not (specified|mentioned|said|provided|given).*)$/i;
function clean(j, keys) {
  const out = {};
  for (const k of keys) {
    const v = typeof j?.[k] === 'string' ? j[k].replace(/\s+/g, ' ').trim() : '';
    if (v && v.length < 400 && !BLANK.test(v)) out[k] = v;
  }
  return out;
}

// ---- speaking -----------------------------------------------------------------------------
const TOPIC = {
  problem: 'what needs fixing at their home',
  location: 'which room it is in, or if it is the whole home',
  started: 'when it started',
  impact: 'how it is affecting their day to day life',
  access: 'what days and times someone could come and fix it',
  happened: 'what has happened since their first request, if anyone came or called',
  now: 'if the problem is still the same or worse now',
  confirm: 'whether the notes you just read back are right',
};
const EXAMPLES = {
  en: `Caller: "It started last Thursday, and it gets worse when we run the dishwasher." Ask: ${TOPIC.impact}
You: Ugh, that sounds stressful. How is it affecting you day to day?
Caller: "The ceiling in my bathroom is dripping." Ask: ${TOPIC.started}
You: Oh no, I'm sorry to hear that. When did it start?
Caller: "We've been sleeping in the living room because of the cold." Ask: ${TOPIC.access}
You: That sounds really hard. What days and times could someone come and fix it?
Caller: "My daughter has asthma, so I'm really worried." Ask: ${TOPIC.access}
You: That would worry me too. What days and times could someone come and fix it?
Caller: "Are you a real person?" Ask: ${TOPIC.started}
You: No, I'm an AI assistant that writes repair requests. When did the problem start?
Caller: "Can he evict me for this?" Ask: ${TOPIC.access}
You: I can't give legal advice, I only write the request. What days and times could someone come and fix it?`,
  es: `Caller: "Empezó el jueves y cada vez es peor." Ask: ${TOPIC.impact}
You: Ay, qué pena. ¿Cómo le afecta en el día a día?
Caller: "El techo del baño está goteando." Ask: ${TOPIC.started}
You: Lo siento mucho. ¿Desde cuándo está así?
Caller: "Estamos durmiendo en la sala por el frío." Ask: ${TOPIC.access}
You: Qué difícil, lo siento. ¿Qué días y a qué hora puede ir alguien a arreglarlo?
Caller: "Mi hija tiene asma y me preocupa mucho." Ask: ${TOPIC.access}
You: A mí también me preocuparía. ¿Qué días y a qué hora puede ir alguien a arreglarlo?
Caller: "¿Usted es una persona?" Ask: ${TOPIC.started}
You: No, soy un asistente de inteligencia artificial. ¿Desde cuándo está así el problema?
Caller: "¿Me pueden echar por esto?" Ask: ${TOPIC.access}
You: No puedo dar consejos legales, solo escribo la solicitud. ¿Qué días y a qué hora puede ir alguien a arreglarlo?`,
};

// One spoken line: a short human reaction, then exactly one question, chosen by the code.
// `after` is what the caller just answered, `said` the last things we said.
export async function nextLine(env, { lang, ask, after, caller, soFar, said }, spent) {
  const es = lang === 'es', L = say(lang);
  const out = await run(env, FAST, [
    { role: 'system', content: `You are the voice of RepairLine, an AI phone assistant that writes repair requests for tenants. You sound like a kind, practical neighbor.
Say one short reply in ${es ? 'Latin American Spanish, always with "usted", never "tú"' : 'English'}: first react to what the caller just said in 2 to 7 of your own words, then ask one short question about the topic after "Ask".
They call because something at home is broken, so nothing they say is good news.
A plain fact, like a day or a time, only needs a small "${es ? 'Entendido' : 'Okay'}". Bad news deserves a kind word. Never name a cause, a risk, or a diagnosis.
Only if the caller asked you a question: answer it in one short sentence instead of reacting. What is true: you are an AI, a call takes a minute or two and is free, the call is transcribed but not recorded, the finished letter is on the RepairLine page, the caller sends it to the landlord. You cannot contact or call anyone, promise a repair, or give legal, medical, or price advice.
Under 24 words. Do not repeat their whole sentence. Do not say "noted", "impact", "detail", or "topic". No symbols, no lists.

Examples:
${EXAMPLES[es ? 'es' : 'en']}` },
    { role: 'user', content: `${soFar ? `Already known: ${soFar}\n` : ''}${said.length ? `You already said: ${said.map((x) => `"${x}"`).join(' ')} Open differently this time.\n` : ''}Caller: "${caller}" Ask: ${TOPIC[ask]}\nYou:` },
  ], { ms: 1500, hedge: 500, spare: SPARE_VOICE, max_tokens: 90, temperature: 0.4 }, spent);
  const line = speakable(out);
  if (!line?.includes('?')) return null;
  let [react, q] = reactAndAsk(line);
  if (!ON_TOPIC[ask].test(q) || (es && INFORMAL.test(q))) q = L.ask[ask] || L[ask];
  // Saying "that sounds like mold" would be a diagnosis, "that is a relief" is just wrong.
  const odd = loaded(react, `${soFar} ${caller}`) || (es && INFORMAL.test(react)) || (!caller.includes('?') && !KIND[es ? 'es' : 'en'].test(react));
  if (ask === 'problem' && SORRY.test(react)) return q; // nothing is broken yet
  const plain = after === 'impact' ? [L.hard, L.sorry, L.gotIt] : after === 'problem' ? [L.sorry, L.hard, L.gotIt] : [L.gotIt, L.thanks];
  return `${caller.includes('?') && !odd ? react : fresh(odd ? plain[0] : shorten(react), said, plain)} ${q}`.trim();
}
const INFORMAL = /\b(te|tu|tus|ti|tienes|puedes|estás|llevas|lleves|necesitas|quieres)\b/i;
const ON_TOPIC = {
  problem: /fix|broken|wrong|problem|going on|happen|arregl|dañad|problema|pasa/i, location: /where|which|room|whole|dónde|cuarto|parte/i, started: /when|how long|since|cuándo|cuánto/i,
  impact: /affect|day to day|daily|afecta|día a día/i, access: /day|time|when|come|días|hora|cuándo/i, happened: /since|happen|anyone|come|pasado|desde/i, now: /same|worse|still|now|igual|peor|sigue/i, confirm: /right|correct|bien|correcto/i,
};
// How a kind neighbor reacts to bad news. Anything else the model comes up with is replaced.
const HARD = "hard|rough|tough|stressful|frustrating|uncomfortable|unsettling|cold|freezing|chilly|miserable|scary|awful|exhausting|difficult|worrying|upsetting|unpleasant|annoying|gross|messy|overwhelming|tiring|terrible|horrible|sad|a lot|a pain|a mess|a (?:real |big )?(?:pain|hassle|headache|mess|worry)";
const KIND = {
  en: new RegExp(`^(oh,? (no|wow|dear)|ugh|(i'?m |i am )?(so |really |very )*sorry|(oh,? )?that (must|sounds?|would|has to|is|feels?)( be| feel| worry| like)*( really| so| pretty| very| incredibly| quite)*( (?:${HARD})| me too)|(oh,? )?that's( really| so| pretty| very| quite)* (${HARD})|what a (pain|mess|hassle|headache)|got it|okay|ok|alright|all right|thanks|thank you|understood|i understand|i hear you|no (problem|worries))\\b`, 'i'),
  es: /^(?:(?:ay|uy|oh),? )?(?:qué (?:pena|difícil|feo|frío|incómodo|molesto|frustrante|mal|problema|lástima)|lo siento|lamento|(?:eso )?(?:suena|debe(?: de)? (?:ser|estar)|es|a mí también)(?: muy| bien| tan)? (?:difícil|duro|frustrante|incómodo|molesto|cansado|agotador|feo|triste|estresante|preocupante|me preocuparía)|entendido|gracias|claro|de acuerdo|está bien|comprendo|entiendo|me imagino)(?!\p{L})/iu,
};
const SORRY = /sorry|sounds|hard|tough|rough|frustrat|stress|oh no|ugh|lo siento|lamento|pena|difícil/i;
// "That's been going on since Thursday, and it gets worse when..." One clause of that is enough.
function shorten(react) {
  if (react.split(' ').length <= 11) return react;
  const clause = react.split(/[.!,;]|\b(?:and|y)\b/)[0].trim();
  return clause.split(' ').length >= 3 ? `${clause}.` : '';
}
// "That sounds frustrating" is kind once and robotic twice.
function fresh(react, said, plain) {
  const open = (s) => s.toLowerCase().replace(/[^\p{L}' ]/gu, '').split(' ').slice(0, 2).join(' ');
  if (!react || !said.some((x) => open(x) === open(react))) return react;
  return plain.find((p) => !said.some((x) => open(x) === open(p))) || plain.at(-1);
}

// Reads the notes back in a few natural sentences. The caller of this function checks the result
// (letter.js, faithful) because an invented detail here would end up in the letter.
const LABEL = { problem: 'problem', location: 'where', started: 'since', impact: 'effect', access: 'visit', before: 'already told landlord', happened: 'since the first request', now: 'now' };
const READ = {
  first: {
    en: [
      ['problem: Washing machine hose drips, worse during a wash\nwhere: laundry room\nsince: Sunday\neffect: can\'t do laundry; worried about the floor\nvisit: Tuesday or Thursday after 3 pm', 'The hose on your washing machine has been dripping since Sunday, and it is worse during a wash. You can\'t do laundry, and you\'re worried about the floor. Someone can come Tuesday or Thursday after three p.m.'],
      ['problem: Window will not close\nwhere: bedroom\neffect: cold at night, hard to sleep\nvisit: any weekday\nalready told landlord: texted him twice', 'Your bedroom window won\'t close. It gets cold at night, and it\'s hard to sleep. You already texted your landlord twice. Someone can come any weekday.'],
    ],
    es: [
      ['problem: La manguera de la lavadora gotea\nwhere: lavandería\nsince: desde el domingo\neffect: no puedo lavar ropa\nvisit: martes o jueves después de las 3', 'La manguera de su lavadora gotea desde el domingo. Usted no puede lavar ropa. Alguien puede ir el martes o el jueves después de las tres.'],
      ['problem: La ventana no cierra\nwhere: cuarto\neffect: hace frío de noche\nvisit: cualquier día', 'La ventana de su cuarto no cierra. Hace frío de noche. Alguien puede ir cualquier día.'],
    ],
  },
  again: {
    en: [
      ['since the first request: he said Monday but did not come\nnow: worse, the wall is wet too\nvisit: any weekday', 'He said Monday, but he didn\'t come. It\'s worse now, and the wall is wet too. Someone can still come any weekday.'],
      ['since the first request: nobody answered\nnow: the same\nvisit: weekends', 'Nobody answered, and it\'s still the same. Someone can still come on weekends.'],
    ],
    es: [['since the first request: nadie contestó\nnow: peor, la pared está mojada\nvisit: cualquier día', 'Nadie contestó, y ahora está peor, la pared está mojada. Alguien todavía puede ir cualquier día.']],
  },
};
export async function readBackLine(env, { kind, lang, notes }, spent) {
  const es = lang === 'es';
  const keys = [...PLAN[kind].ask, ...PLAN[kind].also].filter((k) => notes[k]);
  const out = await run(env, FAST, [
    { role: 'system', content: `You read a tenant's repair notes back to them on the phone, in ${es ? 'Latin American Spanish, with "usted"' : 'English, as "you"'}. Two or three short plain sentences, under 45 words. Use every note, and only the notes. Never add a day, a time, or a detail that is not there. Write numbers and times as words.` },
    ...READ[kind][es ? 'es' : 'en'].flatMap(([q, a]) => [{ role: 'user', content: q }, { role: 'assistant', content: a }]),
    { role: 'user', content: keys.map((k) => `${LABEL[k]}: ${notes[k]}`).join('\n') },
  ], { ms: 1800, hedge: 700, spare: SPARE_VOICE, max_tokens: 140, temperature: 0.1 }, spent);
  return speakable(out);
}

function speakable(out) {
  if (!out) return null;
  const s = out.replace(/^\s*(you|agent|repairline)\s*:\s*/i, '').split('\n')[0].replace(/["*#_`~\[\]{}]/g, '').replace(/\bday to day (life|lives|routine)/g, 'day-to-day $1').replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/\s+/g, ' ').trim();
  return s.length < 8 || s.length > 420 ? null : s;
}

// ---- the letter ---------------------------------------------------------------------------
// Writes the paragraph (checked in letter.js). A Spanish call also gets its notes translated for
// the landlord, and a paragraph the caller can read.
const STYLE = {
  first: { en: "The hose on the washing machine drips, and it gets worse during a wash. I can't do laundry, and I'm worried about the floor.", es: 'La manguera de la lavadora gotea, y empeora durante el lavado. No puedo lavar ropa, y me preocupa el piso.' },
  again: { en: "The hose on the washing machine drips. Since my first request, a man looked at it for five minutes and left. It is worse now, and the floor is wet too. I still can't do laundry.", es: 'La manguera de la lavadora gotea. Desde mi primera solicitud, un señor la miró cinco minutos y se fue. Ahora está peor, y el piso también está mojado. Sigo sin poder lavar ropa.' },
};
export async function writeLetter(env, { kind, lang, notes, firstAsked, callerWords, you }, spent) {
  const es = lang === 'es', again = kind === 'again';
  const open = again ? `I am writing again about the repair I asked for on ${firstAsked}.` : 'I am writing to ask for a repair at my home.';
  const abrir = again ? 'Le escribo otra vez por la reparación que pedí el' : 'Le escribo para pedir una reparación en mi casa.';
  const keys = Object.keys(LABEL).filter((k) => notes[k]);
  const order = [
    'what is broken, with the details they gave', notes.happened && 'what has happened since the first request',
    notes.now && 'how it is now', notes.impact && 'what it does to the people living there', notes.before && 'what the landlord was already told',
  ].filter(Boolean);
  const messages = [
    { role: 'system', content: `You write the main paragraph of a tenant's ${again ? 'second repair request' : 'repair request'} to a landlord, from notes taken on a phone call.
- In this order: ${[`"${open}"`, ...order].map((x, i) => `(${i + 1}) ${x}`).join(' ')}
${notes.happened ? '- What has happened since is evidence. Tell all of it, in the order the tenant told it.\n' : ''}- Write like a person: first person, short plain sentences, polite and calm. Say each thing once, then stop. No sentence about "this situation" or "this issue".
- The letter speaks to the landlord. ${you ? `Where the notes say "he", "she" or "the landlord" and mean the landlord, write "you"${es ? ' (in Spanish "usted")' : ''}.` : 'Nobody in the notes is the landlord, so never write "you" or "your". Keep "he", "she", "they", "we" and "I" as they are.'}
- Use only facts in the notes. Do not add causes, dates, names, laws, rights, deadlines, or demands. Do not mention visit times or when it started, those are listed separately.
- This is the style, for a different problem: "${STYLE[kind].en}"
Answer with JSON only: ${es ? `{"en":{${keys.map((k) => `"${k}":""`).join(',')}},"body":"","es":""}
"en" is each note translated to plain English. "body" is the paragraph in English. "es" is the same paragraph in simple Spanish, starting with "${abrir}", in this style: "${STYLE[kind].es}"` : '{"body":""}'}` },
    { role: 'user', content: `Notes:\n${keys.map((k) => `${k} (${LABEL[k]}): ${notes[k]}`).join('\n')}\n\nWhat the tenant said, word for word:\n${callerWords}` },
  ];
  for (const [model, ms] of [[WRITER, 9000], [FAST, 5000]]) {
    const j = parseJson(await run(env, model, messages, { ms, max_tokens: es ? 900 : 360, temperature: 0.2 }, spent));
    if (j?.body) return { body: j.body, es: j.es, en: clean(j.en, keys) };
  }
  return null;
}
