// Turns the notes into the letter. A model writes one paragraph, code checks it and builds the rest.
import { calm, feels, grounded, inSentence, inShort, loaded, sinceLabel, sinceWhen, stems, toYou, whenPattern, whole, withoutWhen } from './lines.js';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['january', 'february', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MESES = ['enero', 'febrero', 'abril', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const EN_NUM = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const ES_NUM = ['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];
const count = (w) => (/^\d+$/.test(w) ? Number(w) : /^(a|an|una?)$/.test(w) ? 1 : Math.max(EN_NUM.indexOf(w), ES_NUM.indexOf(w)));

// ---- dates --------------------------------------------------------------------------------
const DAY = 86400000;
const locale = (lang) => (lang === 'es' ? 'es-US' : 'en-US');
const long = (d, lang) => new Intl.DateTimeFormat(locale(lang), { dateStyle: 'long', timeZone: 'UTC' }).format(d);
// `tz` is where the caller is (twilio.js, callerZone). At 10 pm in Los Angeles it is tomorrow in New York.
const HOME = 'America/New_York';
export const longDate = (ms, lang, tz) => long(dayIn(tz || HOME, ms), lang);
export const spokenDate = (ms, lang, tz) => new Intl.DateTimeFormat(locale(lang), { month: 'long', day: 'numeric', timeZone: tz || HOME }).format(ms);
// Between two requests. A date that has been on a letter stays, wherever the next call comes from.
export const daysBetween = (a, b) => Math.max(0, Math.round((dayIn(b.tz || HOME, b.created) - dayIn(a.tz || HOME, a.created)) / DAY));

// The calendar day in a time zone, as a UTC date.
function dayIn(tz, ms) {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(ms)).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

// "Two days ago" means nothing on a letter read next week, so the date is added when it is
// certain: only for phrases with one meaning, and if we do not know where the caller is, only while
// it is the same day from New York to Los Angeles.
export function exactDate(started, ms, lang, tz) {
  const today = dayIn(tz || HOME, ms);
  if (!started || (!tz && +today !== +dayIn('America/Los_Angeles', ms))) return null;
  const s = started.toLowerCase();
  if (/\b(about|around|maybe|or so|think|roughly|like|como|creo|más o menos|alrededor)\b/.test(s)) return null;
  let back = null, m;
  if (/\b(yesterday|last night|ayer|anoche)\b/.test(s)) back = 1;
  else if (/\b(today|this morning|tonight|just now|hoy|esta mañana|ahorita)\b/.test(s)) back = 0;
  else if ((m = s.match(/\b([a-z]+|\d+) (day|week)s? ago\b/))) back = count(m[1]) * (m[2] === 'week' ? 7 : 1) || null;
  else if ((m = s.match(/\bhace ([a-z]+|\d+) (día|semana)s?\b/))) back = count(m[1]) * (m[2] === 'semana' ? 7 : 1) || null;
  else if ((m = s.match(/^(?:(?:it )?(?:started |has been )?(?:since |on )|desde el |el )?([a-záéíóú]+)$/))) {
    const i = Math.max(DAYS.indexOf(m[1]), DIAS.indexOf(m[1]));
    if (i >= 0) back = (today.getUTCDay() - i + 7) % 7 || 7;
  } else if ((m = s.match(/^(?:since |on )?last ([a-z]+)$/) || s.match(/^(?:desde )?(?:el )?([a-záéíóú]+) pasado$/))) {
    // On a Monday there is only one "last Thursday". On a Saturday it could be this week's or the
    // one before, and then it stays as the caller said it.
    const i = Math.max(DAYS.indexOf(m[1]), DIAS.indexOf(m[1])), n = (today.getUTCDay() - i + 7) % 7 || 7;
    if (i >= 0 && [0, 1].every((sunday) => n > (today.getUTCDay() - sunday + 7) % 7)) back = n;
  }
  if (back === null || back < 0 || back > 60) return null;
  return long(new Date(+today - back * DAY), lang);
}

// "Tomorrow afternoon" needs its date too. And on a second call, days later, it is over.
const SOON = [[/\btomorrow\b/i, 1], [/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/i, 0], [/(?:^|, |a partir de |desde )mañana(?!\p{L})/iu, 1], [whole('hoy|esta (?:mañana|tarde|noche)'), 0]];
export const soon = (access) => SOON.find(([re]) => re.test(access || ''))?.[1];
function visitDate(access, ms, lang, tz) {
  const days = soon(access), today = dayIn(tz || HOME, ms);
  return days === undefined || (!tz && +today !== +dayIn('America/Los_Angeles', ms)) ? '' : ` (${long(new Date(+today + days * DAY), lang)})`;
}

// ---- checking what a model wrote ----------------------------------------------------------
export const facts = (notes) => Object.keys(notes).sort().map((k) => notes[k]).filter(Boolean).join(' ');
// With only one or two notes a model has to pad. The notes themselves read better.
export const enough = (notes) => Object.values(notes).filter(Boolean).length >= 4;

// Any number, weekday or month in the text must come from the caller, in either language, as a
// digit or as a word. ("One" is left out: "someone", "one of them".)
const PAIRS = [...DAYS.map((d, i) => [d, DIAS[i]]), ...MONTHS.map((m, i) => [m, MESES[i]]), ...EN_NUM.map((w, i) => [w, ES_NUM[i], String(i)]).slice(2)];
const CLAIM = new RegExp(`\\d+|(?<!\\p{L})(?:${PAIRS.flatMap((p) => p.slice(0, 2)).join('|')})(?!\\p{L})`, 'gu');
export function invented(text, source) {
  const s = source.toLowerCase();
  return (text.toLowerCase().match(CLAIM) || []).some((c) => !(PAIRS.find((p) => p.includes(c)) || [c]).some((w) => s.includes(w)));
}

// "I previously mentioned" is only true if the caller said so.
const TOLD = /[^.!?]*\b(previously|already) (mentioned|told|informed|reported|notified)[^.!?]*[.!?]/gi;
const LEGAL = /\b(law|laws|legal|legally|rights?|code|statute|court|withhold|rent|sue|lawyer|attorney|within \w+ days|deadline)\b/i;
// In the letter "you" is the landlord. So nobody else may become "you": not the plumber who came
// without the part, and not the tenant who runs the dishwasher.
const LANDLORD = whole('landlord|landlady|owner|manager|management|dueñ[oa]|caser[oa]|administrador[a]?|arrendador[a]?');
const SAID = whole('he|she|they|him|them|él|ella|ellos|dijo|dijeron|prometió|prometieron|contestó|contestaron');
const VISITOR = whole('guys?|man|men|woman|lady|plumber|electrician|worker|workers|handyman|maintenance|technician|tech|repairman|contractor|super|some(?:one|body) (?:came|showed|looked|stopped|was)|señor|señora|hombre|muchacho|plomero|electricista|técnico|trabajador|alguien (?:vino|fue|pasó)');
export function meansLandlord({ happened = '', before = '' }) {
  const text = `${happened} ${before}`;
  return LANDLORD.test(text) || (SAID.test(text) && !VISITOR.test(text));
}
const YOU = /\b(you|your|yours|you're|you've)\b/i, USTED = /\b(usted|ustedes)\b/i;
function notYou(text, said) {
  const we = /\bwe\b/i.test(said), swap = { you: we ? 'we' : 'I', your: /\bour\b/i.test(said) ? 'our' : 'my', "you're": we ? "we're" : "I'm", "you've": we ? "we've" : "I've", 'you are': we ? 'we are' : 'I am', 'you were': we ? 'we were' : 'I was' };
  return text.replace(/\byou\b(?= (?:up|at|in|on|to|from|with|for|every|all|and|or)\b|[.,;!?]|$)/gi, we ? 'us' : 'me')
    .replace(/\b(you're|you've|you are|you were|your|you)\b/gi, (w, _, at) => { const x = swap[w.toLowerCase()]; return w[0] === 'Y' ? cap(x) : x; });
}

// Sentences that say nothing.
const EMPTY = [
  /, (which|and this) (affects|is affecting|disrupts|impacts) (our|my) (daily|everyday) (life|lives|routine)/g, /, lo que (afecta|está afectando) (nuestra|mi) vida diaria/g,
  / ?[^.!?]*\b(can be visited|(am|be|are) available|(can|could) come|repair visit|ser visitad[oa]|(estoy|estar) disponibles?|puede (venir|ir) alguien)\b[^.!?]*[.!?]/gi, // the visit has its own line
  / ?(This|It|The)( \w+)? (is|has been) (affecting|causing|impacting|disrupting)[^.]* (daily|everyday) (life|lives|routine)[^.]*\./g, / ?(It|The \w+) is (located )?(in|at) the [^.]*\./g,
];
// Since when is one sentence, always the same, and never the model's. A heater that "stopped
// working. It started two days ago" sounds as if it runs again.
const BEGAN = '(?:start(?:ed|ing)|began|been (?:like this|going on|happening)|empezó|comenzó|así)', DATED = whole(`${BEGAN}|since|desde`);
const CALENDAR = whole([...DAYS, ...DIAS, ...MONTHS, ...MESES, 'march|mayo|may|marzo|days?|weeks?|months?|years?|días?|semanas?|mes|meses|años?|yesterday|ayer|night|morning|afternoon|last|past|about|around'].join('|')).source;
function undate(text, whens) {
  const kept = [];
  for (let s of text.split(/(?<=[.!?])\s+/)) {
    for (const when of whens) {
      s = s.replace(new RegExp(`^(?:it|this) (?:has )?${BEGAN} (?:on |since |about )*${whenPattern(when)}(?:, [\\w ]+ \\d+, \\d{4})?,? (?:and|but) (?:it )?`, 'iu'), 'It ');
      s = s.replace(new RegExp(`^(?:since|on|about|for|desde|hace) ${whenPattern(when)}, (\\p{L})`, 'iu'), (_, x) => x.toUpperCase());
      const b = withoutWhen(s, when);
      if (b !== s) s = /[.!?]$/.test(b) ? b : `${b}.`;
    }
    if (!DATED.test(s) || content(s.replace(new RegExp(CALENDAR, 'giu'), ' ')).length) kept.push(s);
  }
  return kept.join(' ');
}

export function checked(text, source, notes = {}, lang = 'en', startedOn = null, first = null) {
  if (typeof text !== 'string') return null;
  text = undate(calm(text, source), [startedOn && `${notes.started}, ${startedOn}`, notes.started, startedOn].filter(Boolean));
  if (!meansLandlord(notes)) {
    if (notes.happened || lang === 'es') text = text.split(/(?<=[.!?])\s+/).filter((s) => !(lang === 'es' ? USTED : YOU).test(s)).join(' '); // the note goes in as it was said, below
    else text = notYou(text, source);
  }
  const b = [...EMPTY, ...(/\b(told|called|texted|emailed|asked|said|wrote)\b/i.test(source) ? [] : [TOLD])].reduce((s, re) => s.replace(re, ''), text.replace(/\s+/g, ' ')).trim();
  if (b.length < 60 || b.length > 1000 || /[\[\]{}*#_]/.test(b)) return null;
  if (invented(b, source) || (LEGAL.test(b) && !LEGAL.test(source))) return null;
  const kept = onlyNew(b, source), { say } = TEXT[lang];
  if (kept.length < 2) return null;
  // "You said you would come." When? A day or a number the caller gave must not get lost: then the
  // note goes in the way it was said. So does the problem, if the model talked around it.
  for (const [k, words] of [['problem', () => dot(cap(notes.problem.replace(...TEXT[lang].there)))], ...['impact', 'before', 'happened', 'now'].map((x) => [x, () => say[x](x === 'happened' && lang === 'en' && meansLandlord(notes) ? asYou(notes[x]) : notes[x])])]) {
    const have = `${kept.join(' ')} ${['happened', 'now'].includes(k) ? '' : `${notes.started} ${startedOn}`}`; // since when has its own sentence
    if (!notes[k] || !(invented(notes[k], have) || (k === 'problem' && share(notes[k], known(kept.join(' '))) < 0.5) || (k === 'happened' && (share(notes[k], known(kept.join(' '))) < 0.6 || !inOrder(notes[k], kept.join(' ')))))) continue;
    const told = known(notes[k]), same = kept.map((x, i) => i > 0 && share(x, told) >= 0.5), at = same.indexOf(true);
    for (let i = kept.length - 1; i > 0; i--) if (same[i]) kept.splice(i, 1);
    kept.splice(at > 0 ? at : k === 'problem' ? 1 : kept.length, 0, words());
  }
  // "Last week" means something else in a second letter, so there it stays out of the paragraph.
  if (notes.started && (startedOn || !first)) kept.splice(2, 0, TEXT[lang].say.started(notes.started, startedOn));
  // The other way around: a note the model left out goes in the way it was said.
  const told = known(kept.join(' '));
  for (const k in say) if (k !== 'started' && notes[k] && share(notes[k], told) < 0.5) kept.push(say[k](notes[k]));
  return kept.join(' ').replace(/ now, and now\b/g, ', and now');
}

// "Nobody came. He texted me" is not "you texted me and then nobody came". What came first stays first.
function inOrder(note, text) {
  const words = text.toLowerCase().match(/[\p{L}\d']+/gu) || [], parts = note.split(/(?<=[.!?])\s+|,\s+(?=(?:and|but|then|y|pero|luego)(?!\p{L}))/iu).map((s) => content(s)); let at = -1;
  for (const [i, part] of parts.entries()) {
    const own = part.filter((w) => !parts.some((p, k) => k !== i && p.includes(w))), first = words.findIndex((w) => own.some((o) => w.startsWith(o.slice(0, 4))));
    if (first < 0) continue;
    if (first < at) return false;
    at = first;
  }
  return true;
}
// In a letter to him, "he texted me" is "you texted me", as long as the verb stays the same.
const asYou = (text) => (/\b(?:he|she)(?! (?:\w+ed|said|told|got|came|went|left|sent|wrote|never|just|only|did(?:n't)?|would(?:n't)?|will|won't|could(?:n't)?|can(?:'t)?|had(?:n't)?) ?)\b/i.test(text) || /\b(?:him|her)self\b/i.test(text) ? text
  : text.replace(/\b(he|she|him|his)\b/gi, (w) => { const x = /^his$/i.test(w) ? 'your' : 'you'; return w[0] === w[0].toUpperCase() ? cap(x) : x; }));

// How much of a text is made of words we know. "Text" and "texted" are the same word here.
const GENERIC = new Set(['probl', 'issue', 'affec', 'daily', 'life', 'unabl', 'since', 'first', 'reque', 'repai', 'home', 'situa', 'landl', 'curre', 'also', 'still', 'start', 'began', 'like', 'vida', 'diari', 'casa', 'repar', 'afect', 'solic', 'dueño', 'prime', 'empez', 'desde', 'asked']);
const known = (text) => { const all = [...new Set(stems(text))]; return (w) => all.some((s) => s === w || (Math.min(s.length, w.length) > 3 && (s.startsWith(w) || w.startsWith(s)))); };
const content = (text) => [...new Set(stems(text))].filter((w) => !GENERIC.has(w));
const share = (text, has) => { const words = content(text); return words.length ? words.filter(has).length / words.length : 1; };

// Drops sentences that claim more than the caller said ("this is causing issues"), or say it twice.
function onlyNew(text, source) {
  const said = known(source), kept = [];
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const words = content(sentence);
    if (kept.length && (loaded(sentence, source) || !words.length || share(sentence, said) < 0.5 || share(sentence, known(kept.join(' '))) === 1)) continue;
    kept.push(sentence);
  }
  return kept;
}

// Checks a spoken summary of the notes. Sentences about a note we do not have are dropped, and a
// summary with a day, a number or too many words of its own is refused. So is one that leaves
// something out: nobody can correct what they did not hear. In English "we are cold" becomes "you
// are cold", in Spanish a summary that says "we" is refused.
const SELF = whole("i|i'm|i've|we|we're|we've|my|our|yo|tengo|tenemos|puedo|podemos|estoy|estamos|mis?|nuestr[oa]s?|nos");
function leavesOut(summary, notes, keys) {
  const heard = known(summary);
  return keys.some((k) => notes[k] && (['happened', 'now'].includes(k) ? notes[k].split(/(?<=[.!?])\s+/).some((x) => share(x, heard) < 0.5) : ['problem', 'impact', 'before'].includes(k) && share(notes[k], heard) < 0.34));
}
export function faithful(text, notes, keys = []) {
  const s = toYou(calm(text || '', facts(notes))).split(/(?<=[.!?])\s+/).filter((x) => notes.access || !/\b(can|could) (still )?come\b|\bpueden? (ir|venir|pasar)\b/i.test(x)).join(' ');
  return s && !SELF.test(s) && !invented(s, facts(notes)) && grounded(s, facts(notes), 0.5) && !leavesOut(s, notes, keys) ? s : null;
}

// ---- the letter ---------------------------------------------------------------------------
const TEXT = {
  en: {
    to: 'To: [Landlord or property manager]', from: 'From: [Your name], [Your address and unit]', subject: 'Subject',
    title: ['Repair request', 'Second repair request', 'Third repair request', 'Repeated repair request'], urgent: '(urgent)',
    there: [/^(?:an? |the )?((?:strong |bad )?(?:smell|odou?r|leak) (?:of|in|from|under|at)\b)/i, (_, x) => `there is a ${x.toLowerCase()}`],
    open: 'I am writing to ask for a repair at my home.', openAgain: (d) => `I am writing again about the repair I asked for on ${d}.`,
    say: {
      started: (v, on) => (on ? `It has been like this since ${on}.` : sinceWhen.en(v)),
      impact: (v) => feels.en(v) || `How it affects ${/^I(?![\p{L}])/iu.test(v) ? 'me' : 'us'}: ${dot(v)}`, before: (v) => `What I already told you: ${dot(v)}`, happened: (v) => `Since my first request: ${dot(v)}`, now: (v) => `How it is now: ${dot(v)}`,
    },
    where: 'Where', since: 'Since', first: 'First request', access: 'Good times for a repair visit', ago: (n) => (n === 0 ? 'earlier today' : n === 1 ? 'yesterday' : `${n} days ago`), asOf: 'as of',
    blank: { problem: '[describe the problem]', location: '[room or area]', started: '[when it started]', access: '[days and times]' },
    safety: {
      gas: 'I reported a possible gas smell on this call and was told to leave the building and call 911 from outside.',
      co: 'I reported a carbon monoxide alarm on this call and was told to go outside and call 911.',
      fire: 'I reported a possible fire on this call and was told to leave the building and call 911 from outside.',
    },
    close: ['Please reply in writing with the date of the repair visit. I am keeping a copy of this request.', '', 'Thank you,', '[Your name]'],
  },
  es: {
    to: 'Para: [Dueño o administrador]', from: 'De: [Su nombre], [Su dirección y apartamento]', subject: 'Asunto',
    title: ['Solicitud de reparación', 'Segunda solicitud de reparación', 'Tercera solicitud de reparación', 'Nueva solicitud de reparación'], urgent: '(urgente)',
    there: [/^(?:el |un )?(olor a|(?:la |una )?(fuga|escape) (?:de|en))\b/i, (_, x, f) => `hay ${f ? x.toLowerCase().replace(/^(?:la |una )?/, /^f/i.test(f) ? 'una ' : 'un ') : x.toLowerCase()}`],
    open: 'Le escribo para pedir una reparación en mi casa.', openAgain: (d) => `Le escribo otra vez por la reparación que pedí el ${d}.`,
    say: {
      started: (v, on) => (on ? `Está así desde el ${on}.` : sinceWhen.es(v)),
      impact: (v) => feels.es(v) || `Cómo ${/^(?:no )?(?:puedo|tengo|duermo|me)(?!\p{L})/iu.test(v) ? 'me' : 'nos'} afecta: ${dot(v)}`, before: (v) => `Lo que ya le dije: ${dot(v)}`, happened: (v) => `Desde mi primera solicitud: ${dot(v)}`, now: (v) => `Cómo está ahora: ${dot(v)}`,
    },
    where: 'Dónde', since: 'Desde cuándo', first: 'Primera solicitud', access: 'Horarios para la visita', ago: (n) => (n === 0 ? 'hoy más temprano' : n === 1 ? 'ayer' : `hace ${n} días`), asOf: 'dicho el',
    blank: { problem: '[describa el problema]', location: '[cuarto o área]', started: '[cuándo empezó]', access: '[días y horas]' },
    safety: {
      gas: 'En esta llamada avisé de un posible olor a gas y me dijeron que saliera del edificio y llamara al 911 desde afuera.',
      co: 'En esta llamada avisé de una alarma de monóxido de carbono y me dijeron que saliera y llamara al 911.',
      fire: 'En esta llamada avisé de un posible incendio y me dijeron que saliera del edificio y llamara al 911 desde afuera.',
    },
    close: ['Por favor responda por escrito con la fecha de la visita. Guardo una copia de esta solicitud.', '', 'Gracias,', '[Su nombre]'],
  },
};

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dot = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

// The paragraph without a model: the notes, in order. "Smell of gas in the kitchen" is fine on a
// note, in a letter it has to be a sentence.
function plain(notes, w, opening, startedOn) {
  const p = [opening];
  if (notes.problem) p.push(dot(cap(notes.problem.replace(...w.there))));
  for (const k in w.say) if (notes[k]) p.push(w.say[k](notes[k], startedOn));
  return p.join(' ');
}

// The page code is not on it: whoever has the code can open the page, and this goes to the landlord.
// `t` is the ticket. On a second call `t.earlier` lists the requests before this one, oldest first.
export function buildLetter(t, notes, body, lang = 'en') {
  const w = TEXT[lang], first = t.earlier[0], { tz } = t;
  const said = first || t; // when and where "last Thursday" was said
  const startedOn = exactDate(notes.started, said.created, lang, said.tz), asked = first && longDate(first.created, lang, first.tz);
  const v = (k) => (notes[k] ? inSentence(notes[k]) : w.blank[k]);
  const what = notes.problem && inShort(notes.problem), about = what && what.split(' ').length <= 12 ? what : notes.location;
  const subject = `${w.title[Math.min(t.earlier.length, 3)]}${t.urgent ? ` ${w.urgent}` : ''}${about ? `: ${about}` : ''}`;
  const since = sinceLabel(v('started'), lang);
  return {
    subject,
    text: [
      longDate(t.created, lang, tz), '', w.to, w.from, '', `${w.subject}: ${subject}`, '',
      body || plain(first && !startedOn ? { ...notes, started: undefined } : notes, w, first ? w.openAgain(asked) : w.open, startedOn), '',
      `${w.where}: ${v('location')}`,
      `${w.since}: ${first && startedOn ? startedOn : since}${first ? (startedOn || !notes.started ? '' : ` (${w.asOf} ${asked})`) : startedOn ? ` (${startedOn})` : ''}`,
      ...(first ? [`${w.first}: ${asked}, ${w.ago(daysBetween(first, t))}`] : []),
      `${w.access}: ${v('access')}${visitDate(notes.access, t.created, lang, tz)}`, '',
      ...(t.safety ? [w.safety[t.safety], ''] : []), ...w.close,
    ].join('\n'),
  };
}
