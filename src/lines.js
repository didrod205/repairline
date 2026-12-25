// Everything RepairLine says without a model, and the rules that listen without one.
// English and Spanish side by side.

// What a call collects. `ask` is asked in this order, `also` is only written down if it comes up.
export const PLAN = {
  first: { ask: ['problem', 'location', 'started', 'impact', 'access'], also: ['before'] },
  again: { ask: ['happened', 'now'], also: ['access'] }, // a second call about the same repair
};

// "4, 8, 2, then 1, 5, 7" is easier to write down than six digits in a row.
const spell = (code, then) => `${code.slice(0, 3).split('').join(', ')}, ${then} ${code.slice(3).split('').join(', ')}`;
const en = (code) => spell(code, 'then'), es = (code) => spell(code, 'y luego');

// "A week or so" and "two weeks now" say how long, not since when.
const LONG = /^(?:for )?((?:(?:about|around|like|maybe|almost|nearly|over|more than|at least|at most) )*(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|\d+|a few|a couple(?: of)?|several|many) (?:hours?|days?|weeks?|months?|years?)(?: or (?:so|two|more))?|(?:quite )?a (?:long |good |little )?while|a (?:very |really )?long time|weeks|months|years|ages)( now| already)?$/i;
const LARGO = /^((?:(?:como|casi|más de|unos|unas|ya) )*(?:una?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|\d+|varios|varias|muchos|muchas|unos|unas) (?:horas?|días?|semanas?|mes(?:es)?|años?)|mucho tiempo|un tiempo|un rato|meses|años)( ya)?$/i;
const howLong = (v, lang) => v.replace(/[.\s]+$/, '').match(lang === 'es' ? LARGO : LONG)?.[1];
// "The heater stopped working. It started two days ago" sounds as if it runs again.
export const sinceWhen = {
  en: (v) => (howLong(v) ? `It has been like this for ${inSentence(howLong(v))}.`
    : /^(since|for) /i.test(v) ? `It has been like this ${inSentence(v)}.`
    : /\bago\b/i.test(v) || !/^(on |when )?(yesterday|today|last |this |\w+day\b|january|february|march|april|may|june|july|august|september|october|november|december|we |i )/i.test(v) ? `This began ${inSentence(v)}.`
    : `It has been like this since ${inSentence(v.replace(/^(on|when) /i, ''))}.`),
  es: (v) => (/^desde /i.test(v) ? `Está así ${inSentence(v)}.` : `Está así desde ${howLong(v, 'es') ? 'hace ' : ''}${inSentence(v)}.`),
};
// Next to "Since:" in the letter.
export const sinceLabel = (v, lang) => { const s = v.replace(/^(since|for|desde) /i, ''), long = howLong(s, lang); return !long ? s : lang === 'es' ? `hace ${long}` : `${long} ago`; };

// "Annoying." is a whole answer on the phone, but not a sentence in a letter.
const FEELS = /^(?:(?:just|very|really|so|super|pretty|extremely|quite|kind of|a bit|a little) )*(?:annoying|frustrating|stressful|terrible|awful|horrible|exhausting|tiring|uncomfortable|unbearable|miserable|disgusting|gross|cold|freezing|hot|noisy|loud|bad|hard|difficult|inconvenient|scary)$/i;
const SIENTE = /^(?:(?:muy|bien|bastante|súper) )*(?:molesto|incómodo|frustrante|difícil|horrible|terrible|cansado|estresante|feo|frío|insoportable)$/i;
export const feels = { en: (v) => FEELS.test(v.replace(/[.\s]+$/, '')) && `It is ${inSentence(v)}.`, es: (v) => SIENTE.test(v.replace(/[.\s]+$/, '')) && `Es ${inSentence(v)}.` };
const inThe = (v) => (/^(everywhere|all over|upstairs|downstairs|outside|inside)\b/i.test(v) ? v : `in ${/^(the|my|our|your|his|her|their|unit|apartment|both|every|all)\b/i.test(v) ? '' : 'the '}${v}`);

const EN = {
  // Phone callers hear the page code. Browser callers are already on their page.
  greeting: (code) => `Hi, this is RepairLine, an AI assistant. I'll transcribe this call to write your repair request, if that's okay. También hablo español. ${code ? `To watch it on a screen, your page code is ${en(code)}. ` : ''}What needs fixing?`,
  welcomeBack: (date, what) => `Hi again, this is RepairLine, the AI assistant. I'll transcribe this call too, if that's okay. On ${date} you asked for a repair: ${what}. What has happened since then?`,
  ask: {
    problem: 'What needs fixing at your home?',
    location: 'Which room is it in, or is it the whole place?',
    started: 'When did it start?',
    impact: 'How is it affecting you day to day?',
    access: 'What days and times could someone come and fix it?',
    happened: 'What has happened since then?',
    now: 'Is it still the same, or is it worse now?',
  },
  askCode: 'Did you make a request with me before? If you have the six digit code, say it or type it. If not, just say no.',
  goAhead: "Go ahead, I'm listening.",
  hello: 'Hi there.',
  canHelp: 'I can help with that.',
  tryIt: 'Sure, try it with an example, like a leaking pipe.',
  onlyRepairs: 'I only write repair requests for renters. Is something broken at your home?',
  codeIs: (code) => `Your page code is ${en(code)}.`,
  codeHere: "You don't need a code, your letter is right here on the page.",
  moreDigits: (digits) => `I have ${digits.split('').join(', ')} so far. What comes after that?`,
  codeAgain: "I can't find that one. Could you give me the code again, one digit at a time?",
  found: (date, what) => `Found it. On ${date} you asked for a repair: ${what}. What has happened since then?`,
  notFound: "I can't find that code, so let's start fresh. What needs fixing?",
  noCode: "That's fine, let's start fresh. What needs fixing?",
  glad: "Oh good, I'm glad it's fixed. Then there is nothing to write. Take care, bye!",
  gotIt: 'Got it.',
  thanks: 'Thanks, that helps.',
  sorry: "I'm sorry to hear that.",
  hard: 'That sounds really hard.',
  fine: "That's okay.",
  takeTime: 'Sure, take your time.',
  confirm: 'Did I get that right?',
  readBack: 'Let me read that back.',
  back: {
    problem: (v) => `${v}.`, location: (v) => `It is ${inThe(v)}.`, started: (v) => sinceWhen.en(v),
    impact: (v) => feels.en(v) || `How it affects you: ${v}.`, access: (v) => `Someone can come ${v}.`, before: (v) => `What you already told the landlord: ${v}.`,
    happened: (v) => `Since then, ${v}.`, now: (v) => `Right now, ${v}.`,
  },
  ready: (code) => `Great, your letter is ready. Open the RepairLine page and enter ${en(code)}. Again, that's ${en(code)}. If nobody comes, call me back with that code. Take care, bye!`,
  readyWeb: () => 'Great, your letter is ready on this page. If nobody comes to fix it, call me again from here. Take care, bye!',
  changed: 'Okay, I changed that.',
  corrected: (k, v) => (k === 'location' ? `Okay, the ${v}.` : k === 'started' ? `Okay, ${v}.` : 'Okay, I changed that.'),
  whatToChange: 'No problem. What should I change?',
  still: 'Are you still there? Take your time.',
  noisy: "It's loud on the line, so please speak up a little.",
  silentBye: (code) => `I can't hear you, so I'll save what we have. ${code ? `Your page code is ${en(code)}. ` : ''}Goodbye.`,
  limit: (code) => `We are at the time limit for one call. I saved your request. ${code ? `Your page code is ${en(code)}. ` : ''}Goodbye.`,
  nothing: 'Okay. Call back any time something needs fixing. Goodbye.',
  busy: 'RepairLine has reached its call limit for now. Please try again another day. Goodbye.',
  full: 'RepairLine has reached its call limit for now. If you have a guest code, please enter it.',
  tomorrow: 'Please try again another day. Goodbye.',
  error: (code) => `Sorry, something went wrong on our side. What you told me is saved under page code ${en(code)}. Please call again to finish.`,
};

const ES = {
  greeting: () => 'Hola, habla RepairLine, un asistente de inteligencia artificial. Voy a transcribir esta llamada para escribir su solicitud de reparación, si le parece bien. ¿Qué hay que arreglar?',
  notice: 'Claro, seguimos en español. Soy un asistente de inteligencia artificial y transcribo la llamada para escribir su carta.',
  welcomeBack: (date, what) => `Hola de nuevo, habla RepairLine, el asistente de inteligencia artificial. También transcribo esta llamada, si le parece bien. El ${date} usted pidió una reparación: ${what}. ¿Qué ha pasado desde entonces?`,
  ask: {
    problem: '¿Qué hay que arreglar en su casa?',
    location: '¿En qué cuarto está, o es en toda la casa?',
    started: '¿Desde cuándo está así?',
    impact: '¿Cómo le afecta en el día a día?',
    access: '¿Qué días y a qué hora puede ir alguien a arreglarlo?',
    happened: '¿Qué ha pasado desde entonces?',
    now: '¿Sigue igual, o está peor?',
  },
  askCode: '¿Ya hizo una solicitud conmigo antes? Si tiene el código de seis números, dígalo o márquelo. Si no, diga que no.',
  goAhead: 'Adelante, le escucho.',
  hello: 'Hola.',
  canHelp: 'Con gusto le ayudo.',
  tryIt: 'Claro, haga la prueba con un ejemplo, como una tubería que gotea.',
  onlyRepairs: 'Yo solo escribo solicitudes de reparación para inquilinos. ¿Hay algo dañado en su casa?',
  codeIs: (code) => `Su código es ${es(code)}.`,
  codeHere: 'No necesita un código, su carta está aquí mismo en la página.',
  moreDigits: (digits) => `Tengo ${digits.split('').join(', ')}. ¿Qué número sigue?`,
  codeAgain: 'Ese no lo encuentro. ¿Me repite el código, número por número?',
  found: (date, what) => `Ya la encontré. El ${date} usted pidió una reparación: ${what}. ¿Qué ha pasado desde entonces?`,
  notFound: 'No encuentro ese código, así que empezamos de nuevo. ¿Qué hay que arreglar?',
  noCode: 'Está bien, empezamos de nuevo. ¿Qué hay que arreglar?',
  glad: 'Qué bueno que ya lo arreglaron. Entonces no hace falta escribir nada. Que esté bien, adiós.',
  gotIt: 'Entendido.',
  thanks: 'Gracias, eso me ayuda.',
  sorry: 'Lo siento mucho.',
  hard: 'Qué difícil.',
  fine: 'No hay problema.',
  takeTime: 'Claro, tómese su tiempo.',
  confirm: '¿Está bien así?',
  readBack: 'Se lo repito.',
  back: {
    problem: (v) => `${v}.`, location: (v) => `Está en: ${v}.`, started: (v) => sinceWhen.es(v),
    impact: (v) => feels.es(v) || `Cómo le afecta${YO.test(v) ? ', en sus palabras' : ''}: ${v}.`, access: (v) => `Alguien puede ir ${v}.`, before: (v) => `Lo que ya le dijo al dueño: ${v}.`,
    happened: (v) => `Desde entonces, ${YO.test(v) ? 'en sus palabras: ' : ''}${v}.`, now: (v) => `Ahora mismo, ${YO.test(v) ? 'en sus palabras: ' : ''}${v}.`,
  },
  ready: (code, both) => `Perfecto, su carta está lista ${both ? 'en inglés, con una copia en español para usted' : 'en español'}. Abra la página de RepairLine y ponga el código ${es(code)}. Otra vez: ${es(code)}. Si nadie va, llámeme otra vez con ese código. Que esté bien, adiós.`,
  readyWeb: (both) => `Perfecto, su carta está lista en esta página, ${both ? 'en inglés, con una copia en español para usted' : 'en español'}. Si nadie va a arreglarlo, llámeme otra vez desde aquí. Que esté bien, adiós.`,
  changed: 'Listo, ya lo cambié.',
  corrected: (k, v) => (k === 'location' || k === 'started' ? `Listo, ${v}.` : 'Listo, ya lo cambié.'),
  whatToChange: 'Claro. ¿Qué cambio?',
  still: '¿Sigue ahí? Tómese su tiempo.',
  noisy: 'Hay mucho ruido en la línea, hable un poco más fuerte, por favor.',
  silentBye: (code) => `No le escucho, así que guardo lo que tenemos. ${code ? `Su código es ${es(code)}. ` : ''}Adiós.`,
  limit: (code) => `Llegamos al tiempo máximo de una llamada. Ya guardé su solicitud. ${code ? `Su código es ${es(code)}. ` : ''}Adiós.`,
  nothing: 'Está bien. Llame cuando necesite arreglar algo. Adiós.',
};

// A whole word or phrase. \b does not know that é is a letter.
export const whole = (re) => new RegExp(`(?<!\\p{L})(?:${re})(?!\\p{L})`, 'iu');

export const say = (lang) => (lang === 'es' ? { ...EN, ...ES } : EN);

const COUNT = [['1', 'one', 'un', 'una'], ['2', 'two', 'dos'], ['3', 'three', 'tres'], ['4', 'four', 'cuatro'], ['5', 'five', 'cinco'], ['6', 'six', 'seis'], ['7', 'seven', 'siete'], ['8', 'eight', 'ocho'], ['9', 'nine', 'nueve'], ['10', 'ten', 'diez']];

// "Heater stopped working two days ago" has the date in it twice, next to `started`, and in a second
// letter a week later it would be wrong.
export const whenPattern = (started) => started.replace(/^(since|for|about|desde|hace) /i, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/[\p{L}\d]+/gu, (w) => { const same = COUNT.find((c) => c.includes(w.toLowerCase())); return same ? `(?:${same.join('|')})` : w; }); // "2 days", "two days"
export function withoutWhen(problem, started) {
  if (!problem || !started) return problem;
  const when = whenPattern(started), from = '(?:,? (?:since|for|about|around|on|desde|hace))*', began = '(?:started|began|been (?:like this|going on)|empezó|comenzó)';
  const onlyWhen = new RegExp(`^(?:(?:it|this|that)(?: has)? )?${began}${from},? ${when}[.!]?$`, 'iu'); // "It started about a week ago."
  const short = problem.split(/(?<=[.!?])\s+/).filter((s, i) => !i || !onlyWhen.test(s)).join(' ')
    .replace(new RegExp(`(?<!${began}${from})${from},? ${when}(?=[.,;]|$| (?:and|but|so|y|pero)(?!\\p{L}))`, 'iu'), '').replace(/([.!?])[ .]*\.(?= |$)/g, '$1');
  return short.split(' ').length >= 3 ? short : problem;
}

// Notes come out like headlines, "Bedroom heater stopped working". Read aloud that needs its article.
const THING = whole('heat(?:er|ing)?|radiator|boiler|furnace|thermostat|air conditioner|ac|oven|stove|fridge|refrigerator|freezer|dishwasher|microwave|washing machine|washer|dryer|garbage disposal|toilet|sinks?|shower|bathtub|tub|faucet|pipes?|drain|hose|ceiling|roof|walls?|floor|stairs|railing|windows?|doors?|locks?|outlets?|lights?|elevator|intercom|(?:smoke|carbon monoxide|co) (?:alarm|detector)|water heater');
const VERB = whole("is|are|was|were|has|have|had|does|doesn'?t|do|don'?t|won'?t|will|can'?t|cannot|isn'?t|aren'?t|stopped|broke|keeps?|leaks?|drips?|needs?|makes?|went|runs?|smells?|flickers?|fell|came|gets?|turns?|shuts?|closes?|locks?|works?");
export function withThe(note) {
  const words = note.split(' '), lead = words.slice(0, 4).findIndex((_, i) => THING.test(words.slice(0, i + 1).join(' ')));
  const start = words.slice(0, lead + 1).join(' '), rest = words.slice(lead + 1).join(' ');
  const plain = lead === 0 || (lead > 0 && (room(start) || THING.test(words[0]) || /^(water|washing|front|back|smoke|carbon|co|garbage|air|central|hot)$/i.test(words[0])));
  return plain && VERB.test(rest) && !/^(the|a|an|my|our|your|his|her|their|no|there|it|i|we|broken|two|both|all)$/i.test(words[0]) ? `The ${KEEP_CAPITAL.test(note) ? note : note.charAt(0).toLowerCase() + note.slice(1)}` : note;
}

// The notes, read out by code: for a single correction, and when the model's version is refused.
const KEEP_CAPITAL = /^(I|\p{Lu}{2,}|(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\w*|January|February|March|April|May|June|July|August|September|October|November|December)(?!\p{L})/u;
export const inSentence = (v) => (KEEP_CAPITAL.test(v) ? v : v.charAt(0).toLowerCase() + v.slice(1)).replace(/[.\s]+$/, '');
// "My kids are cold" is read back as "your kids are cold".
const YOU = { "i'm": "you're", 'i am': 'you are', 'i was': 'you were', "i've": "you've", "i'd": "you'd", "i'll": "you'll", i: 'you', "we're": "you're", "we've": "you've", "we'd": "you'd", "we'll": "you'll", we: 'you', my: 'your', our: 'your', me: 'you', us: 'you', myself: 'yourself', ourselves: 'yourselves' };
const MINE = new RegExp(`(?<![\\p{L}'])(?:${Object.keys(YOU).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}'])`, 'giu');
export const toYou = (text) => text.replace(MINE, (w, at) => { const you = YOU[w.toLowerCase()]; return (at === 0 || /[.!?]\s+$/.test(text.slice(0, at))) && w[0] === w[0].toUpperCase() ? you[0].toUpperCase() + you.slice(1) : you; });
const twice = (k, notes) => k === 'location' && notes.problem?.toLowerCase().includes(notes.location.toLowerCase());
export const readOut = (L, notes, keys) => keys.filter((k) => notes[k] && !(keys.length > 1 && twice(k, notes))).map((k) => L.back[k](k === 'problem' ? mine(L, notes[k].replace(/[.\s]+$/, '')) : mine(L, inSentence(notes[k])).replace(/^You/, 'you')))
  .map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join(' ');
// "Mis hijos" are "sus hijos" when we say it. Verbs we leave alone, and say that these are their words.
const SU = (text) => text.replace(/(?<!\p{L})(mi|nuestr[oa])(s?)(?!\p{L})/giu, (w, _, s) => (w[0] === w[0].toUpperCase() ? 'Su' : 'su') + s);
const YO = whole("yo|me|nos|nosotr[oa]s|puedo|tengo|estoy|duermo|vivo|quiero|dije|(?!últimos|mismos)\\p{L}{3,}mos|(?!bebé|café|porqué)\\p{L}{3,}é");
const mine = (L, text) => (L.back === EN.back ? toYou(text) : SU(text));

// "Pipe under the kitchen sink is leaking", short enough to say in the middle of a sentence.
export function inShort(problem) {
  const s = inSentence((problem || '').split(/(?<=[.;])\s/)[0]);
  const cut = s.split(/,? (?:and|with|because|so|which|y|con|porque)(?!\p{L})|,/u)[0];
  return (cut.split(' ').length >= 4 ? cut : s).split(' ').slice(0, 14).join(' ');
}

// ---- Safety -------------------------------------------------------------------------------
// These lines never go through a model. Sources, checked 2026-12-25:
//   gas   nyc.gov/site/hpd/services-and-information/gas.page (leave, call 911 from outside, no phone indoors)
//   fire  ready.gov/home-fires (leave the home and call 9-1-1)
//   co    cpsc.gov/safety-education/safety-guides/carbon-monoxide/carbon-monoxide-fact-sheet
//         (alarm sounds: move outside to fresh air, call 911)
const SAFETY = {
  gas: {
    en: 'That could be a gas leak. Please leave the building now, and call nine one one from outside, away from the smell. I saved what you told me. Hang up and go now.',
    es: 'Eso puede ser una fuga de gas. Salga del edificio ahora mismo y llame al nueve, uno, uno desde afuera, lejos del olor. Ya guardé lo que me dijo. Cuelgue y salga ahora.',
  },
  co: {
    en: 'That alarm can mean carbon monoxide, and you cannot smell it. Please get everyone outside to fresh air now, and call nine one one. I saved what you told me. Hang up and go now.',
    es: 'Esa alarma puede ser monóxido de carbono, y no se puede oler. Salgan todos al aire libre ahora mismo y llame al nueve, uno, uno. Ya guardé lo que me dijo. Cuelgue y salga ahora.',
  },
  fire: {
    en: 'If there is a fire, please leave the building now, and call nine one one from outside. I saved what you told me. Hang up and go now.',
    es: 'Si hay fuego, salga del edificio ahora mismo y llame al nueve, uno, uno desde afuera. Ya guardé lo que me dijo. Cuelgue y salga ahora.',
  },
};
export const safetyLine = (kind, lang) => SAFETY[kind][lang === 'es' ? 'es' : 'en'];

const GAS = /\b(smell(s|ed|ing)?( like)?( of)?( some| a little)? (natural )?gas|gas (smell|leak|odou?r)|leaking gas|rotten eggs?|(huele|oler|olor|huelo) a gas|(fuga|escape) de gas|huevos? podridos?)\b/i;
const NO_GAS = /\b(don'?t|do not|didn'?t|doesn'?t|no|never|not) (really |even )?(smell(ing)?|a )?\s?(of |any )?gas( smell| leak| odou?r)?\b|\bno (huele|huelo|hay olor) a gas\b/i;
const CO = whole('(carbon monoxide|co) (alarm|detector|alert)s?(?!\\p{L})[^.?!]{0,40}(?<!\\p{L})(going off|went off|goes off|sound(s|ed|ing)|ringing|blaring|triggered)|(alarma|detector) de monóxido[^.?!]{0,40}(?<!\\p{L})(suena|sonando|sonó|se activó)');
const FIRE = whole("on fire|there'?s a fire(?! (alarm|extinguisher|escape|door|detector|hydrant|pit|place|exit))|caught fire|in flames|flames? (are |is )?coming|burning smell|smell\\w*( like| of)?( something| the)? (smoke|burning|burnt)|smoke (is |keeps )?coming|se está quemando|hay (fuego|un incendio)|se prendió fuego|en llamas|sale humo|huele a (quemado|humo)");
export function safetyKind(text) {
  if (GAS.test(text) && !NO_GAS.test(text)) return 'gas';
  if (CO.test(text)) return 'co';
  if (FIRE.test(text)) return 'fire';
  return null;
}

// ---- Questions about us -------------------------------------------------------------------
// What we are, what happens to the call, and what we cannot do. Always answered the same way.
const ABOUT = [
  { ask: whole("(?:are you|is this)[^.?!]*(?:chat ?gpt|gpt|claude|gemini|siri|alexa|google)|who (?:made|built|created|runs|owns|programmed) (?:you|this|it|repair ?line)|(?:what|which) (?:ai|model|company|llm)|quién (?:lo|la|te|le) (?:hizo|creó)"),
    en: "I'm an AI assistant, built for a Twilio hackathon.", es: 'Soy un asistente de inteligencia artificial, hecho para un hackathon de Twilio.' },
  { ask: whole("(are you|is this|am i|talking|speaking)[^.?!]*(person|human|robot|bot|ai|machine|computer|real)|(es|eres|hablo con)[^.?!]*(persona|humano|robot|máquina|real)"),
    en: "No, I'm an AI assistant that writes repair requests.", es: 'No, soy un asistente de inteligencia artificial que escribe solicitudes de reparación.' },
  { any: true, ask: whole("^(?:(?:can|could|may) i|i(?:'d| would)? (?:want|need|like) to|let me|i'd rather|quiero|puedo|me gustaría) (?:please |just )?(?:talk|speak|hablar) (?:to|with|con) (?:a |an |some|your |the |una? )?(?:real |actual |live )?(?:person|human|one|body|representative|agent|operator|manager|people|persona|agente|alguien)|^(?:representative|operator|customer service|operador|agente)"),
    en: "There's no person on this line, just me, an AI assistant.", es: 'En esta línea no hay personas, solo yo, un asistente de inteligencia artificial.' },
  { ask: whole("what (?:can|do|does) (?:you|this|it)(?: \\p{L}+)? do|how (?:does|do|can) (?:this|it|you)(?: \\p{L}+)? (?:work|help)|what(?:'s| is) (?:this|repair ?line)(?: (?:about|for|line|number|call|service|thing))*[?. ]*$|who (?:is|are) (?:this|you)|qué (?:hace|puede hacer|es esto)|cómo funciona"),
    en: "I'm an AI assistant. You tell me what's broken, and I write the repair request to your landlord.", es: 'Soy un asistente de inteligencia artificial. Usted me dice qué está dañado, y yo escribo la solicitud para el dueño.' },
  { ask: whole("how are you(?: doing)?(?: today| tonight)?[?. ]*$|how'?s it going|cómo está(?: usted)?[?. ]*$"),
    en: "I'm doing well, thanks for asking.", es: 'Muy bien, gracias por preguntar.' },
  { ask: whole("how long (?:does|will|is) (?:this|it|the call)(?: take| going to take)?[?. ]*$|cuánto (?:dura|tarda|tiempo)"),
    en: 'It takes a minute or two.', es: 'Toma uno o dos minutos.' },
  { ask: whole("(?:speak|talk|do|know|understand|in) (?:any )?(?:other languages?|french|chinese|mandarin|cantonese|korean|vietnamese|russian|arabic|hindi|portuguese|tagalog|japanese|german|italian|polish|creole|urdu|bengali)|(?:what|which) languages?|qué idiomas|otros idiomas"),
    en: 'I speak English and Spanish.', es: 'Hablo inglés y español.' },
  { ask: whole("(?:text|e-?mail|send|mail|forward)(?!\\p{L})[^.?!]*(?<!\\p{L})me|(?:how|where) (?:do|can|will|would|should) i (?:get|see|find|read|open|view|receive|download) (?:it|that|this|(?:the|my) (?:letter|page|request|copy))|where(?:'s| is| will)(?: be)? (?:the|my) (?:letter|page|request)|(?:mand|envi|manda)\\p{L}*me|me (?:lo |la )?(?:puede |podría |va a )?(?:mand|envi|envía)\\p{L}*|dónde (?:está|veo|encuentro|la veo|la encuentro)(?: la| mi)?(?: carta| página)?[?. ]*$"),
    en: 'The letter will be on the RepairLine page, and you can copy, print or email it from there.', es: 'La carta va a estar en la página de RepairLine, y desde ahí la puede copiar, imprimir o mandar por correo.' },
  { ask: whole("evict\\w*|(kick|throw) (me|us) out|legal(ly)?|illegal|(my|our|tenant) rights?|sue|lawyer|court|(stop paying|withhold|pay|raise)( my| the| our)? rent|retaliat\\w*|required|obligated|(?:who(?:'s| is)|is (?:he|she|it|my landlord|the landlord)) responsible|(?:does|do|will|would) (?:he|she|they|my landlord|the landlord|landlords|i) (?:even )?have to (?:fix|repair|pay|replace|do)|how (?:long|many days|much time) (?:does|do|can|will|would|has) (?:he|she|they|my landlord|the landlord|landlords)|me (pueden |van a )?(echar|sacar)|desaloj\\w*|ilegal|mis derechos|demandar|abogad[oa]|(subir|pagar|dejar de pagar) la renta"),
    en: "I can't give legal advice, I only write the request.", es: 'No puedo dar consejos legales, solo escribo la solicitud.' },
  { ask: whole("record(ing|ed)?|(?:store|save|keep|share|sell) (?:my|this|the|our|any)|who (can |will )?(sees?|reads?|hears?)|private|grab(a|an|ando|ada)|quién (lo |la )?(ve|lee|escucha)|privad[oa]"),
    en: "The call is transcribed, not recorded, and the transcript is deleted after a day.", es: 'La llamada se transcribe, pero no se graba, y lo que dijo se borra en un día.' },
  { ask: whole("(can|could|will|would|do) you (please |just |also )?(call|contact|tell|text|email|send|talk to|speak to|reach)|(puede|podría|va a|usted) (llamar|avisar|mandar|enviar|hablar|decir)\\w*"),
    en: "I can't contact anyone for you. You get the letter, and you send it.", es: 'No puedo comunicarme con nadie por usted. Yo escribo la carta, y usted la envía.' },
  { ask: whole("(is|are) (this|it|you) free|(do|does) (this|it|you) (cost|charge)|how much (is|does|do) (this|it|you|the call)|pay (you|for (this|the call))|cuesta (esto|la llamada)|es gratis|cobran?|pagar por (esto|la llamada)"),
    en: 'RepairLine is free.', es: 'RepairLine es gratis.' },
];
const pieces = (text) => text.match(/[^.?!]+[.?!]*/g)?.flatMap((s) => s.split(/(?<=,) (?=(?:can|could|will|would|are|is|do|does|puede|podría|me pueden)(?!\p{L}))/iu)).map((s) => s.trim()).filter(Boolean) || [];
const ASKS = whole("^[¿ ]*(?:(?:so|and|but|wait|um|uh|okay|oh|y|pero|oiga)[, ]+)*(can|could|will|would|are|is|am|do|does|who|how|what|where|which|puede|podría|me pueden|es|quién|cuánto|cómo|qué|dónde)");
const toUs = (s) => ABOUT.find((q) => (q.any || s.includes('?') || ASKS.test(s)) && q.ask.test(s));
export const aboutUs = (text, lang) => pieces(text).map(toUs).find(Boolean)?.[lang === 'es' ? 'es' : 'en'];

// ---- Not a repair -------------------------------------------------------------------------
// People try the line out, landlords call it, and some wishes are not repairs. "I'm sorry to hear
// that" would be silly there. So as long as nothing is broken yet, code answers these too.
const HELLO = /^(?:(?:hi|hello|hey|hola|good (?:morning|afternoon|evening)|buen[oa]s(?: d[ií]as| tardes| noches)?|there|repair ?line|again|um|uh)(?!\p{L})[,.!? ]*)+$/iu;
const QUESTION = whole("^(?:(?:so|well|okay|yes|hi|hello|um|uh|hola)[,. ]+)*(?:i(?:'ve)? (?:have|had|got)|can i ask|may i ask|quick|just|tengo|una)(?: you)?(?: an?| one| some| una)?(?: quick)? (?:questions?|pregunta)[.?! ]*$");
const TRYING = whole("(?:just|only) (?:testing|trying|checking|seeing|curious|playing|calling to (?:test|try|see|check))|(?:this is|it'?s) (?:just |only )?a (?:test|demo)|testing(?:,? (?:this|it|the|your|you|one|1|out|testing))*|try(?:ing)? (?:this|it|you) out|(?:solo |nada más )?(?:estoy )?probando|es (?:solo )?una prueba");
const ALL_FINE = whole("nothing(?:'s| is| was)? (?:actually |really )?(?:broken|wrong|damaged)|nothing (?:to|needs|is there to) (?:be )?(?:fix|repair)\\w*|(?:don'?t|do not|doesn'?t) (?:need|have) (?:any|a) (?:repairs?|problems?|issues?)|no (?:repairs?|problems?|issues?) (?:here|right now|at the moment)|everything(?:'s| is)? (?:fine|okay|ok|good|working|works)|todo (?:está )?bien|nada (?:está )?(?:dañado|roto|malo)");
const ELSE = [
  "i'?m (?:actually |also |just )?(?:the|an?|their|your) (?:landlord|landlady|owner|property manager|building manager)|my tenants?|soy (?:el |la )?(?:dueñ[oa]|caser[oa]|administrador[a]?)|mis? inquilin[oa]s?", // a landlord on the line
  "deposit|lease|evict\\w*|(?:raised?|raising|increased?) (?:my|the|our) rent|late fees?|roommates?|parking|depósito|contrato|subi(?:ó|eron) la renta", // money and paper
  "neighbou?rs?(?!\\p{L})[^.?!]*(?:loud|nois[ey]|music|part(?:y|ies)|bark\\w*|shout\\w*|yell\\w*|smok\\w*)|(?:loud|noisy) neighbou?rs?|vecin[oa]s?(?!\\p{L})[^.?!]*(?:música|ruido|fiestas?|gritan?|ladra\\w*)", // the neighbors
  "jokes?|poems?|sing|recipe|weather|homework|(?:ignore|forget|disregard) (?:all |your |the |any |my |every)*(?:previous |prior |earlier |above )*(?:instructions?|prompts?|rules|thing)|system prompt|pretend|chiste|poema|cuento|canción|instrucciones", // playing
].map(whole);
// "I need a repair." Yes, but of what?
const VAGUE = new Set("i i'd i'm i've we we've we'd need needs needing want wanna would like to have has got get a an the some my our your help helping with problem problems issue issues repair repairs repairing repaired request requests letter landlord something thing things broken broke fix fixed fixing report reporting make making file submit write writing send calling call about for in at home house apartment place unit building is are there's there that this it please hi hello hey can could you me maintenance work done wrong trying here and so um uh yes yeah okay sure well just really few couple of lot necesito quiero quisiera tengo un una unos el la mi ayuda problema problemas reparación reparar arreglar arreglo solicitud solicitar carta dueño algo dañado roto en casa apartamento para por favor hola hay que puede ayudar ayudarme con hacer pedir sí bueno".split(' '));
const ABOUT_WHAT = /^(help|problem|issue|repair|request|letter|broke|fix|wrong|maintenance|ayuda|arregl|solicit|carta|dañad|roto)/;
export function notRepair(text) {
  const words = text.toLowerCase().replace(/’/g, "'").match(/[\p{L}']+/gu) || [];
  if (HELLO.test(text.trim())) return 'hello';
  if (QUESTION.test(text.trim())) return 'question';
  if (words.length && words.every((w) => VAGUE.has(w)) && words.some((w) => ABOUT_WHAT.test(w)) && !ALL_FINE.test(text)) return 'vague';
  if (THING.test(text) || room(text)) return null; // "just testing, but my sink does leak"
  return TRYING.test(text) ? 'trying' : ALL_FINE.test(text) ? 'fine' : ELSE.some((re) => re.test(text)) ? 'else' : null;
}
export const plainNo = (text) => /^(?:(?:um|uh|oh|well|bueno|pues)[,. ]+)*(?:no|nope|nah|not really|nothing|nada)(?!\p{L})/iu.test(text.trim()) && text.split(/\s+/).length <= 5;

// "What was the code again?"
const CODE_Q = whole("(?:what(?:'s| is| was)|say|repeat|tell me|give me|spell|read|(?:didn'?t|couldn'?t) (?:get|catch|hear)|missed|need|cuál (?:es|era)|repít\\p{L}*|dígame|deme|no (?:oí|escuché|entendí))(?: me)?(?: again| otra vez)?(?: my| the| that| your| el| mi| su)? (?:page |six digit )?(?:code|código)");
export const asksCode = (text) => CODE_Q.test(text) && !/\d/.test(text);

// ---- Listening without a model ------------------------------------------------------------
// The recognizer sometimes hears "heater stopped working two days ago" as "heater's working two days
// ago". Nobody says that, and it turns the request upside down.
const AGO = '(?=(?:about |around |like )?(?:(?:\\d+|an?|one|two|three|four|five|six|seven|a few|a couple(?: of)?) (?:hour|day|night|week|month)s? ago|yesterday|last (?:night|week|month|\\w+day)|this morning)\\b)';
const DROPPED = new RegExp(`(?:'s| is|s) working ${AGO}`, 'gi');
const STOPPED_WORK = new RegExp(`\\bstopped work(?:ing)?[.,] ${AGO}`, 'gi'); // "stopped work. 2 days ago"
// The recognizer writes "in 1 room". Small numbers are words, in the letter too. Times and codes stay.
const ONE_TO_NINE = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const inWords = (text) => text.replace(/(?<![\p{L}\d.,:$#\/-]|\d |(?:apartment|apt|unit|room|floor|number|suite|building|after|before|until|around|by|at) )([1-9])(?= (?:of|or|and|more|\p{Ll}{3,})(?!\p{L}))(?! (?:cuarto|baño|día|semana|mes|año|hora|vez|niñ|hij|persona|percent|degrees|dollars))/giu, (d) => ONE_TO_NINE[d]);
export const heardRight = (text) => clock(inWords(text).replace(DROPPED, ' stopped working ').replace(STOPPED_WORK, 'stopped working ').replace(/\bstopped work\b/gi, 'stopped working'));
// "The kid are doing their homework." If the model's note is the same sentence with only the end of
// a word repaired, the note is what they said.
export function repaired(own, note) {
  const words = (s) => s.toLowerCase().match(/[\p{L}\d'’]+/gu) || [], a = words(own), b = words(note || '');
  const same = (x, y) => x === y || (/^\p{L}{3,}$/u.test(x) && /^\p{L}{3,}$/u.test(y) && Math.abs(x.length - y.length) < 3 && (x.startsWith(y) || y.startsWith(x)));
  return a.length === b.length && a.every((x, i) => same(x, b[i])) ? note : own;
}
// "4PM", "4 p.m." and "4 pm" are one time.
export const clock = (text) => text.replace(/(\d) ?([ap])(?:\.m\.?|m(?!\p{L}))/giu, (_, n, x) => `${n} ${x.toLowerCase()}m`);

// These rules guess the next question early, so its reply can be prepared while the caller is
// still talking, and they keep the interview going if the model is slow or down.
const ROOM = /\b((?:upstairs |downstairs |master |guest |second |main |front |back )?(?:kitchen|bathroom|bedroom|living room|dining room|basement|garage|hallway|laundry room|attic|balcony|porch|closet|stairwell|patio|yard)|(?:front|back) door)\b/i;
const ROOM_ES = whole('(cocina|baño|cuarto|recámara|dormitorio|habitación|sala|comedor|sótano|garaje|pasillo|lavandería|ático|balcón|patio|puerta (?:principal|de entrada))');
// Nobody needs to be asked which room the toilet is in.
const IMPLIED = [[/\b(garbage disposal|stove|oven|fridge|refrigerator|dishwasher)\b/i, 'kitchen'], [/\b(toilet|shower|(?:bath)?tub)\b/i, 'bathroom'], [/\b(estufa|horno|nevera|refrigerador|lavaplatos)\b/i, 'cocina'], [/\b(inodoro|excusado|ducha|regadera|bañera|tina)\b/i, 'baño']];
const WHEN = /\b(since (?:last |this )?[a-z0-9]+(?: (?:morning|night|week|weekend|month))?|(?:last|this past) (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|weekend|night|month|year)|(?:about |around |like )?(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|a few|a couple of|several|\d+) (?:hours?|days?|weeks?|months?|years?)(?: or (?:so|two))? ago|yesterday|this morning|last night|for (?:about |around |over |almost |the (?:last|past) )?(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|a few|a couple of|several|\d+)? ?(?:hours?|days?|weeks?|months?|years?)(?: or (?:so|two))?)\b/i;
const WHEN_ES = /\b(desde (?:el |la |hace )?[a-záéíóúñ0-9]+(?: [a-záéíóúñ]+)?|hace (?:como )?[a-záéíóúñ0-9]+ (?:días?|semanas?|mes(?:es)?|años?)|ayer|anoche|esta mañana|el (?:lunes|martes|miércoles|jueves|viernes|sábado|domingo) pasado|la semana pasada)\b/i;
const NOW = whole("worse|the same|spreading|bigger|now|still (?!waiting|nobody|no one|nothing|haven|hasn|didn|no (?:answer|reply|response|call|word|news))\\w+|peor|igual|sigue|ahora");
const FILLER = /^(?:(?:hi|hey|hello|so|um|uh|hm+|oh|ah|ha(?:ha)*|well|okay|ok|yes|yeah|(?:fine|sure|right|all ?right|actually|anyway)(?=[,.])|let'?s (?:say|see)|i mean|hola|bueno|este|eh|pues|ay|sí|a ver|digamos que)(?!\p{L})[,. ]*)+/iu;

// What they told us, without the hello and without what they asked us.
export const ownWords = (text) => pieces(text.replace(FILLER, '')).filter((s) => !toUs(s)).join(' ').replace(/,$/, '');

// The notes are in the language of the call. The model forgets that for a word as short as "kitchen".
const CUARTO = { kitchen: 'cocina', bathroom: 'baño', bedroom: 'cuarto', 'living room': 'sala', 'dining room': 'comedor', basement: 'sótano', garage: 'garaje', hallway: 'pasillo', 'laundry room': 'lavandería', attic: 'ático', balcony: 'balcón', 'front door': 'puerta principal' };
export const roomIn = (name, lang) => (lang === 'es' && CUARTO[name.toLowerCase()]) || name;

// "Sink" is not the kitchen yet, even if a model thinks so. The caller names the room, or a thing
// that can only be in one.
export function saidRoom(name, heard) {
  const all = [name, ...Object.entries(CUARTO).filter((pair) => pair.includes(name)).flat()], said = heard.toLowerCase();
  return all.some((n) => said.includes(n.replace(/^(?:upstairs|downstairs|master|guest|second|main|front|back) /, '').slice(0, 4))) || IMPLIED.some(([re, r]) => all.includes(r) && re.test(heard));
}

// "Under the kitchen sink" is the kitchen. Two rooms stay as they were said.
export function room(text) {
  const all = [...text.matchAll(new RegExp(ROOM, 'gi')), ...text.matchAll(new RegExp(ROOM_ES, 'gi'))].map((m) => m[1].toLowerCase());
  if (all.length) return new Set(all).size === 1 ? all[0] : null;
  return IMPLIED.find(([re]) => re.test(text))?.[1] || null;
}

// "The kitchen sink is leaking, the toilet doesn't flush, and the bedroom window is broken." Each
// broken thing with its own room. "...so we all sleep in the living room" is not a second one.
const FAULT = whole("died|quit|burst\\w*|fail\\w*|spark\\w*|flicker\\w*|leak\\w*|drip\\w*|brok\\w*|crack\\w*|clog\\w*|stuck|loose|won'?t|doesn'?t|don'?t|isn'?t|aren'?t|can'?t|not|stopped|out|running|runs|fell|falling|flood\\w*|mold\\w*|rott\\w*|smell\\w*|dead|dañad[oa]s?|rot[oa]s?|gotea\\w*|no|tapad[oa]s?");
const COSA = whole('calentador|calefacción|estufa|horno|nevera|refrigerador|lavadora|secadora|inodoro|excusado|lavabo|lavamanos|fregadero|ducha|regadera|tubería|tubo|techo|pared|piso|ventanas?|puertas?|luz|luces|enchufe|cerradura');
export function rooms(text) {
  const all = text.split(/[,;.]|(?<!\p{L})(?:and|also|plus|y|también)(?!\p{L})/iu).filter((s) => (THING.test(s) || COSA.test(s)) && FAULT.test(s)).map(room).filter(Boolean);
  const list = [...new Set(all)];
  return list.length < 2 ? null : `${list.slice(0, -1).join(', ')} ${ROOM_ES.test(list[0]) ? 'y' : 'and'} ${list.at(-1)}`;
}

// What they said when we asked for the room, if it can be a place at all. "For two weeks now" and
// "no, nothing's broken" cannot, and a letter that says "Where: for two weeks now" is worse than a blank.
const NO_PLACE = whole("nothing|nobody|no one|none|since|ago|(?:week|month|year|day|hour)s?|yesterday|today|tonight|bye|rent|tenants?|landlord|street|avenue|road|boulevard|nada|nadie|semanas?|días?|mes(?:es)?|años?|ayer|hoy|desde|hace|adiós|calle|avenida");
const AT = whole("^(?:(?:no|yes|yeah|well|um|uh|oh|it'?s|it is|that'?s|they'?re|just|only|mostly|in|on|at|sí|está|es|en)(?!\\p{L})[,. ]*)+(?:the |la |el )?");
export function place(text, asked = true) {
  const own = text.replace(AT, '').replace(/^(?:the|la|el) /i, '').replace(/[.\s]+$/, '').trim();
  if (room(text)) return room(text);
  if (!own || NO_PLACE.test(own) || WHEN.test(own) || WHEN_ES.test(own) || VERB.test(own) || /^(?:i|we|he|she|they)\b|^(?!ceiling|building|landing|railing)\p{L}+ing$/iu.test(own)) return null; // "Leaking."
  // "Window" is what is broken. Where that window is, we still have to ask.
  return !asked && THING.test(own) && !/\b(?:roof|ceiling|stairs|floor|walls?|under|behind|near|next to|by|outside|above|below)\b/i.test(own) ? null : own;
}

// "I'm just testing this" is not something the landlord was told.
const TOLD_THEM = whole("told|tell|called|texted|e-?mailed|messaged|asked|said|says|wrote|written|reported|complained|contacted|spoke|spoken|talked|mentioned|notified|informed|sent|promised|answer\\w*|respon\\w*|repl\\w*|ignor\\w*|landlord|landlady|manager|management|owner|super|he|she|they|him|her|them|llam\\w*|dij\\w*|avis\\w*|escrib\\w*|mand\\w*|dueñ[oa]|habl\\w*|pedí|contest\\w*");
export const toldThem = (text) => TOLD_THEM.test(text);

// "Sorry, it's the living room, not the bedroom." A letter with the old room still in it would send
// someone to the wrong place, so this is not left to the model.
const NOT_IN = whole("(?:not|no)(?: es| in| en)?(?: the| my| our| el| la| mi)? *$");
const TAKE_BACK = whole("sorry|wait|actually|i mean|i meant|perdón|espere|quise decir|digo");
export function wrongRoom(text, notes) {
  const all = [...text.matchAll(new RegExp(ROOM, 'gi')), ...text.matchAll(new RegExp(ROOM_ES, 'giu'))].map((m) => ({ name: m[1].toLowerCase(), no: NOT_IN.test(text.slice(Math.max(0, m.index - 20), m.index)) }));
  const yes = [...new Set(all.filter((r) => !r.no).map((r) => r.name))], no = [...new Set(all.filter((r) => r.no).map((r) => r.name))];
  if (no.length === 1) { const right = yes.filter((r) => r !== no[0]); return right.length === 1 ? { right: right[0], wrong: no[0] } : null; }
  return yes.length === 1 && notes.location && yes[0] !== notes.location && TAKE_BACK.test(text) ? { right: yes[0], wrong: notes.location } : null;
}
export function putRight(note, { right, wrong }) {
  const old = new RegExp(`(?<!\\p{L})${wrong}(?!\\p{L})`, 'giu');
  const kept = note.split(/(?<=[.!?])\s+/).filter((s) => !(s.toLowerCase().includes(right) && s.toLowerCase().includes(wrong)) && s.replace(/[^\p{L} ]/gu, '').replace(/\b(oh|no|sorry|wait|actually|i mean|perdón|espere)(?!\p{L})/giu, '').trim());
  const la = /^(cocina|recámara|habitación|sala|lavandería|puerta)/.test(right); // el cuarto, la sala
  return kept.map((s) => s.replace(old, (m) => (m[0] === m[0].toUpperCase() ? right[0].toUpperCase() + right.slice(1) : right))
    .replace(new RegExp(`(?<!\\p{L})(del|de la|el|la) (?=${right})`, 'giu'), (_, a) => (a.length > 2 ? (la ? 'de la ' : 'del ') : la ? 'la ' : 'el '))).join(' ');
}

// Everything in one breath: "The ceiling drips, we keep a bucket under it. Any weekday after three is
// fine." What it does to the people there, and when someone can come, are lines of their own.
const PART = /((?<=[.!?])\s+|,\s+(?:(?:and|so|but|y|pero|así que)\s+)?|\s+(?:and|so|y|así que)\s+(?=(?:i|we|my|our|mis?|no|tengo|tenemos)(?!\p{L})))/iu;
const OF_US = whole("^(?:now |ahora )?(?:(?:i|we) (?:(?:can'?t|cannot|couldn'?t)(?! (?:figure|tell|find|see|reach|get (?:a )?(?:hold|through)|fix|stop))|(?:have|had) to(?! (?:get|fix|call|find|report))|keep|don'?t(?! (?:know|think|remember)))|(?:i'm|we're)(?! (?:calling|looking|trying|wondering|asking|just|the|an?|not sure|in|on|at|home))|(?:my|our|the) (?:baby|son|daughter|kids?|children|family|wife|husband|partner|mom|mother|dad|father)|no (?:puedo|podemos)|(?:tengo|tenemos) que|mis? (?:bebé|hij[oa]s?|espos[oa]|mamá|papá|familia)|(?:los|las) niñ[oa]s)");
const NOT_US = whole("landlord|landlady|manager|management|owner|super|says?|said|thinks?|told|called|dueñ[oa]|caser[oa]|dice|dijo|cree");
const VISIT = /^(?:(?:you|they|someone|anyone) can come (?:by )?|(?:i'm|we're) home |pueden venir |estoy en casa )?((?:on |en )?(?:any ?(?:time|day|weekday|morning|afternoon|evening)s?|weekdays?|weekends?|mornings|afternoons|evenings|(?:after|before) \d+|cualquier (?:día|hora|momento|tarde)|(?:por )?las (?:tardes|mañanas|noches)|(?:los )?(?:fines de semana|sábados|domingos)|después de las)(?!\p{L})[^.!?]*?)(?:,? (?:is|are|works?|would be|está|es)(?: (?:fine|good|okay|ok|best|great|perfect|bien))?(?: (?:for|para) [^.!?]*)?)?[.! ]*$/iu;
const SINCE = whole("^(?:it|this|that)(?:'s| has| is)? (?:been )?(?:like (?:this|that)|going on|happening|started|began)");
const visitTime = (text) => { const time = text.match(VISIT)?.[1]; return time && !VERB.test(time) && !/['’]s /.test(time) ? time : null; }; // "Mornings are cold" is not one
const ALL_OF_IT = whole("(?:in |en )?(?:the |my |our )?((?:whole|entire) (?:apartment|house|place|unit|home|building)|tod[oa] (?:el|la) (?:apartamento|departamento|casa|edificio))");
const TOLD = whole("told|called|texted|e-?mailed|asked|complained|reported|le dije|llamé|avisé");
const notTold = (text) => text.split(/(?<=[,.;])\s+|\s+(?=(?:and|but|y|pero)(?!\p{L}))/iu).filter((s) => !TOLD.test(s)).join(' '); // "I told him last week" is not when it broke
function oneBreath(own) {
  const all = own.split(PART), out = {}, kept = [all[0]];
  for (let i = 2; i < all.length; i += 2) {
    const part = all[i], visit = visitTime(part);
    if (visit && !out.access) out.access = visit;
    else if (OF_US.test(part) && !NOT_US.test(part) && !(THING.test(part) && FAULT.test(part)) && !out.impact) out.impact = part;
    else if (!SINCE.test(part) || !(WHEN.test(part) || WHEN_ES.test(part) || newStart(part))) kept.push(/,|\p{L}/u.test(all[i - 1]) || /[.!?]$/.test(kept.at(-1)) ? all[i - 1] : `.${all[i - 1]}`, part);
  }
  const problem = kept.join('').replace(/[,\s]+$/, '');
  return Object.keys(out).length && FAULT.test(problem) && problem.split(/\s+/).length >= 3 ? { problem, ...out } : { problem: own };
}

export function rules(text, asked, notes) {
  const out = {}, all = ownWords(text), own = UNSURE.test(all) && helps(afterUnsure(all)) ? afterUnsure(all) : all;
  const words = own.split(/\s+/).filter(Boolean).length;
  if (asked === 'happened') return splitNow(own);
  if (asked === 'now') return { now: own };
  if (!notes.problem && words >= 3) Object.assign(out, oneBreath(own));
  if (['location', 'impact'].includes(asked) && !notes.access && visitTime(own)) return { access: visitTime(own) }; // "Weekends", to another question
  // "We have to eat out every day", when we had already asked about something else.
  if (asked && !['problem', 'impact'].includes(asked) && OF_US.test(own) && !NOT_US.test(own) && !hasTime(own) && !(THING.test(own) && FAULT.test(own))) return { impact: notes.impact ? `${notes.impact.replace(/[.\s]+$/, '')}. ${own}` : own };
  if (!notes.location) { const r = rooms(text) || room(text) || text.match(ALL_OF_IT)?.[1].toLowerCase(); if (r) out.location = r; }
  if (!notes.started) { const it = notTold(text), when = (it.match(WHEN) || it.match(WHEN_ES))?.[1] || (asked === 'problem' && newStart(it)); if (when) out.started = when; }
  // "Sink." Which room? "Leaking."
  if (asked === 'location' && !out.location && words < 3 && notes.problem?.split(' ').length < 3 && FAULT.test(own) && !place(own)) out.problem = `${inSentence(notes.problem)} ${inSentence(own)}`;
  if (asked && !notes[asked] && !out[asked] && words >= 1 && !noAnswer(text)) { const v = asked === 'location' ? place(own) : own; if (v) out[asked] = v; }
  return out;
}

// "Last Thursday, and it gets worse when we run the dishwasher": only the first part is a date.
// And "sorry, Wednesday" after "last Thursday" is last Wednesday, not yesterday.
const WEEKDAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day';
export function whenOnly(started, before) {
  const m = started.match(WHEN) || started.match(WHEN_ES);
  const when = (m && started.split(' ').length > m[1].split(' ').length + 3 ? m[1] : started).replace(/,? (?:all of (?:it|them)|both(?: of them)?|everything|the whole thing|todo(?: eso)?)$/i, '');
  const day = when.match(new RegExp(`^(?:on |since |it was )?(${WEEKDAY})$`, 'i'));
  return day && new RegExp(`\\blast ${WEEKDAY}`, 'i').test(before || '') ? `last ${day[1]}` : when;
}

// "Oh wait, it started on Wednesday", after everything was read back. "He said Wednesday" is no answer to that.
export function newStart(text) {
  const began = "(?:it (?:actually )?(?:started|began)|it was|it'?s been like this|since|empezó|comenzó|desde|fue)", day = `(?:last )?${WEEKDAY}|(?:el )?(?:lunes|martes|miércoles|jueves|viernes|sábado|domingo)`;
  const m = text.match(whole(`${began}(?: on| since| about)? (${day})`)) || (whole(began).test(text) && (text.match(WHEN) || text.match(WHEN_ES)));
  return m ? m[1] : undefined;
}

// "It gets worse when we run the dishwasher" is what the plumber needs, so it is never lost.
const DETAIL = whole("((it|that|this)(?:'s| is| has| gets| got| only| mostly)[^.?!,]{0,20}(?:worse|bigger|louder|when|whenever|every time|at night|after|during)|(?:it|that) (?:only|mostly) happens|empeora|se pone peor|sobre todo)[^.?!]*");
export const detail = (text) => text.match(DETAIL)?.[0].trim();

// "Nobody came. It's worse, the floor is wet now." answers two questions at once.
function splitNow(text) {
  const parts = text.split(/(?<=[.!?])\s+|,?\s+(?:and|but|y|pero)\s+(?=(?:now|it'?s|it is|ahora|sigue)(?!\p{L}))/iu).map((s) => s.trim()).filter(Boolean);
  const now = parts.filter((s) => NOW.test(s)), rest = parts.filter((s) => !NOW.test(s));
  const join = (list) => list.map((s, i) => (i < list.length - 1 && !/[.!?]$/.test(s) ? `${s}.` : s)).join(' ');
  return { ...(now.length ? { now: join(now).replace(/^(now|ahora),? /i, '') } : {}), ...(rest.length ? { happened: join(rest) } : {}) };
}

// Small models like to add plausible details ("potential damage to the floor"). A note survives
// only if most of its words came out of the caller's mouth.
const SMALL = new Set('that this with from have been they them their there when where what which while about because very just into over under also more most some than then your para como pero porque cuando donde desde hasta este esta esto están está tiene'.split(' '));
export const stems = (s) => (s.toLowerCase().match(/[a-záéíóúüñ']+/g) || []).filter((w) => w.length > 3 && !SMALL.has(w)).map((w) => w.slice(0, 5));
export function grounded(note, heard, slack = 0.34) {
  if (loaded(note, heard)) return false;
  const said = new Set(stems(heard)), words = [...new Set(stems(note))];
  return words.filter((w) => !said.has(w)).length <= words.length * slack;
}

// Words that change what a letter claims. They must be the caller's own. That goes for "because" too:
// "it's freezing and my son has a cold" does not say that one caused the other.
const LOADED = /\b(because|due to|caus(?:e[sd]?|ing)|result(?:s|ed|ing)?|leading to|porque|debido|caus(?:a|ado|ando)|mold|mould|asbestos|toxic|illegal|violations?|hazard\w*|dangerous|unsafe|unhealthy|health|safety|infest\w*|negligen\w*|refus\w*|moho|tóxic\w*|ilegal\w*|peligro\w*|salud|seguridad|plaga)\b/gi;
export const loaded = (text, heard) => (text.match(LOADED) || []).some((w) => !heard.toLowerCase().includes(w.toLowerCase().slice(0, 5)));

// "Drips too" is not "drips too much". Small models turn the volume up, only the caller may do that.
const LOUDER = /\s(?:completely|constantly|continuously|extremely|severely|badly|seriously|significantly|heavily|excessively|too much)(?!\p{L})/giu;
export const calm = (text, heard) => text.replace(LOUDER, (w) => (heard.toLowerCase().includes(w.trim().toLowerCase()) ? w : ''))
  .replace(/(?<=\p{Ll},? )(?:One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Eleven|Twelve)\b/gu, (n) => n.toLowerCase()); // "after Four pm"

// "I don't know" is an answer too: leave the line blank and go on.
const UNSURE = /^(?:(?:um|uh|hmm|well|oh|sorry|eh|pues|bueno|la verdad)\b[,. ]*)*(?:i (?:really |honestly )?(?:don'?t|do not|can'?t) (?:really )?(?:know|remember|say|tell)|not sure|i'?m not (?:really )?sure|no idea|no s[eé]|no lo s[eé]|ni idea|no me acuerdo|no recuerdo)(?!\p{L})/iu;
// "I don't know, evenings?" has the answer in it.
const afterUnsure = (text) => text.replace(UNSURE, '').replace(/^[,.;: ]+/, '');
const helps = (rest) => hasTime(rest) || room(rest) || WHEN.test(rest) || WHEN_ES.test(rest);
export const unsure = (text) => UNSURE.test(text) && text.split(/\s+/).length <= 9 && !helps(afterUnsure(text));

const YES = /^(?:(?:um|uh|oh|well|bueno|ah)[,. ]+)*(yes|yeah|yep|yup|uh[- ]?huh|mm[- ]?hmm|sure|okay|ok|fine|good|great|absolutely|definitely|of course|all good|looks|you (?:got|did)|that (?:works|sounds|is|looks)|i (?:think|guess|believe) so|correct|right|that'?s (?:right|it|correct|good|fine|great|perfect)|perfect|sounds good|exactly|sí|si|claro|vale|de acuerdo|correcto|perfecto|exacto|así es|así está bien|está bien|muy bien)(?!\p{L})/iu;
const BUT = /\b(but|except|actually|wait|change|wrong|pero|excepto|cambi|espere|mal)\b/i;
export const saysYes = (text) => YES.test(text.trim()) && !BUT.test(text) && text.split(/\s+/).length <= 8;
// "Yes, and it also drips at night" is more than a yes.
const AGREEING = new Set("um uh oh well ah yes yeah yep yup huh mm hmm uh-huh mm-hmm mhm sure okay ok fine good great absolutely definitely of course you got get it did that that's thats is this works sounds looks all correct right perfect perfectly exactly please thanks thank so much very now nice cool awesome i think guess believe to me everything the letter sir ma'am sí si claro vale de acuerdo correcto perfecto exacto así es está bien muy todo gracias bueno eso".split(' '));
export const plainYes = (text) => saysYes(text) && (text.toLowerCase().replace(/’/g, "'").match(/[\p{L}'-]+/gu) || []).filter((w) => !AGREEING.has(w)).length <= 1;
// With a TV in the background the "yes" sits somewhere in the middle, and "when can someone come"
// needs an answer that has a time in it.
const SAID_YES = whole("yes|yeah|yep|correct|that'?s right|sí|correcto|así es|está bien");
export const yesInNoise = (text) => SAID_YES.test(text) && !BUT.test(text);
const TIME = whole("(mon|tues|wednes|thurs|fri|satur|sun)days?|week\\w*|today|tomorrow|tonight|mornings?|afternoons?|evenings?|nights?|noon|any\\w*|always|whenever|after|before|\\d+|lunes|martes|miércoles|jueves|viernes|sábados?|domingos?|semana|hoy|mañanas?|tardes?|noches?|cualquier|siempre|después|antes");
export const hasTime = (text) => TIME.test(text);
export const notQuite = (text) => /^(?:(?:um|uh|oh|well|hmm|eh|pues)[,. ]+)*(almost|not (quite|exactly|really)|no|nope|wait|hold on|casi|espere|no del todo)(?!\p{L})/iu.test(text.trim());

// "Yep, thanks." is not where the leak is.
const NOTHING = /^(?:(?:um|uh|oh|well|yes|yeah|yep|yup|no|nope|nah|not (?:really|quite)|almost|okay|ok|all ?right|sure|right|correct|exactly|perfect|great|good|cool|thanks?|thank you|so much|very much|bye|goodbye|(?:that|it)(?:'?s| is) (?:right|all|it|great|correct|fine|good)|eh|pues|s[ií]|correcto|exacto|perfecto|muchas|gracias|bueno|vale|está bien|así es|adi[oó]s|nada más|eso es todo|no del todo|casi)(?!\p{L})[,.! ]*)+$/iu;
export const noAnswer = (text) => NOTHING.test(text.trim());
export const goodbye = (text) => closing(text) && whole("bye|goodbye|that'?s (all|it)|adi[oó]s|hasta luego|eso es todo|nada más").test(text);
// "Hold on a second." We wait.
export const holdOn = (text) => /^(?:(?:oh|um|uh|sorry|okay|ay|perdón)[,. ]+)*(?:hold on|hang on|wait|one|just a|give me a|un|deme un|espere)(?: (?:a|one|un))?(?: (?:sec|second|moment|minute|momento|momentito|segundo|minuto))?(?:,? (?:please|por favor))?[.! ]*$/iu.test(text.trim());

// "Sorry, what was that?" The model says "repeat" too often, so the words have to agree.
const HUH = whole("what|sorry|pardon|excuse me|huh|come again|again|repeat|(didn'?t|can'?t|couldn'?t) (really )?(catch|hear|understand|get)|cómo|perdón|disculpe|repit\\w*|otra vez|no (le |te )?(oí|oigo|escuch\\w*|entend\\w*|entiendo)");
export const didNotHear = (text) => HUH.test(text) && text.split(/\s+/).length <= 14;
// Nothing but that: "Sorry, what was that?"
const AGAIN = /^(?:(?:(?:oh|um|uh|well|i'?m|eh|ay) )?(?:sorry|pardon(?: me)?|excuse me|hello|huh|what(?: (?:was|is) that| did you (?:just )?say)?|come again|say (?:that|it) again|(?:(?:can|could|would) you )?(?:please )?(?:say|repeat)(?: (?:that|it))?|i (?:didn'?t|couldn'?t|can'?t) (?:quite |really )?(?:catch|hear|get|understand)(?: (?:that|you|it))?|again|please|cómo|perdón|disculpe|mande|qué(?: dijo)?|otra vez|por favor|(?:me )?(?:lo |la )?(?:puede |podría )?repet?i[tr]\w*(?: eso)?|no (?:le |te |lo )?(?:oí|escuché|entendí|entiendo|oigo|escucho)(?: bien)?)[?¿.,! ]*)+$/iu;
export const sayAgain = (text) => AGAIN.test(text.replace(/^[¿¡]/, '').trim());

// Nothing left to say: "perfect, thanks, bye".
const CLOSING = /^(?:(?:yes|yeah|yep|yup|okay|ok|perfect|great|good|cool|awesome|alright|all right|right|sure|no|nope|so much|very much|thanks?|thank you|bye|goodbye|eso es todo|nada más|have a good (?:one|day|night)|you too|that'?s (?:right|all|it|great)|s[ií]|gracias|muchas|perfecto|adi[oó]s|hasta luego|muy bien|bueno|vale|igualmente)(?!\p{L})[,.! ]*)+$/iu;
export const closing = (text) => CLOSING.test(text.trim());

// Calling about a repair they already asked for. "I called him three times" is about the landlord,
// "I called you" and "I'm calling back" are about us.
const BEFORE = whole('(called|spoke (to|with)|talked (to|with)) (you|repair ?line)|i called (last|yesterday|before|earlier|the other|a few|a couple|two|three|on)|calling (you )?(back|again)|called (you )?back|(my|a|the|this) (page |request )?code|(first|last|earlier|previous|other) (request|letter|call)|(request|letter) (i|you) (made|wrote|sent)|(les?|los) llamé|ya llamé (aquí|antes|ayer|la semana|el)|llam[oé] (otra vez|de nuevo)|(mi|un|el) código|(carta|solicitud) que (hice|me|pedí)');
export const mentionsBefore = (text) => BEFORE.test(text);

const NO_CODE = whole("no|don'?t|didn'?t|can'?t|lost|forgot|perdí|olvid\\w*|sin código");
export const noCode = (text) => NO_CODE.test(text) && /\b(code|number|it|one|código|número|lo)\b/i.test(text) && text.split(/\s+/).length <= 12;

// "4 8 2 1 5 7", "482157", "four eight two, one five seven", "cuatro ocho dos uno cinco siete".
// Returns the longest run of digits. Sometimes only half of a code arrives, the rest follows.
const DIGIT = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, cero: 0, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, then: '', and: '', luego: '', y: '' };
export const spokenDigits = (text) => (text.toLowerCase().match(/\d|[a-záéíóúñ]+/g) || []).map((w) => (/\d/.test(w) ? w : DIGIT[w] ?? ' ')).join('').split(' ').sort((a, b) => b.length - a.length)[0] || '';
export const CODE_LENGTH = 6;

// "They came yesterday and fixed it." But not "he said he fixed it, but it still leaks."
const FIXED = whole("(it'?s|it is|it was|it got|they|he|she|someone|got it) (all |finally |already |came and |just )*(fixed|repaired)|fixed it|(is |it's )?working (again|now)|works (again|now)|ya (lo |la )?(arregl|repar)(aron|ó|ado)|ya funciona|ya está arreglad[oa]");
const NOT_FIXED = /\b(but|still|never|not|no one|nobody|didn'?t|hasn'?t|haven'?t|isn'?t|wasn'?t|tried|said|again and again|pero|todavía|sigue|nadie|no)\b/i;
export const fixed = (text) => FIXED.test(text) && !NOT_FIXED.test(text);

// The question at the end of a line, without what was said before it.
export const lastQuestion = (line) => line.match(/¿?[^.!?¿]*\?/g)?.at(-1).trim() || line;
// "That's tough, what days could someone come?" is a reaction and a question too.
const ASKING = '(?:and |so |but )?(?:what|when|where|which|how|who|is|are|can|could|do|does|did|has|have|would|will)';
const JOINED = new RegExp(`^(?!${ASKING}\\b)([^?]*?)[,;] (?=${ASKING}\\b)`, 'i');
export function reactAndAsk(line) {
  const whole = lastQuestion(line), glue = whole.match(JOINED), q = glue ? whole.slice(glue[0].length) : whole;
  return [`${line.slice(0, line.lastIndexOf(whole))}${glue ? `${glue[1]}.` : ''}`.trim(), q.charAt(0).toUpperCase() + q.slice(1)];
}

// The speech recognizer labels each utterance, but it calls "desde el lunes" English now and then.
// The words themselves have the last say, and a short answer never switches the call.
const ES_WORDS = new Set('el la los las un una de del que en mi mis se es está están y con por para no hace desde muy pero como cuando porque tengo tiene hay agua casa cocina baño sí gracias hola buenas buenos lunes martes miércoles jueves viernes sábado domingo día días tarde mañana cualquier semana'.split(' '));
const EN_WORDS = new Set("the a an is it its my our we i to in on at and of was has have been since for with that this there any day days after before not don't can't it's yes monday tuesday wednesday thursday friday saturday sunday week morning mornings afternoon".split(' '));
export function pickLang(current, detected, text) {
  const words = text.toLowerCase().match(/[a-záéíóúüñ']+/g) || [];
  const es = words.filter((w) => ES_WORDS.has(w) || /[áéíóúñ]/.test(w)).length, en = words.filter((w) => EN_WORDS.has(w)).length;
  const label = (detected || '').slice(0, 2);
  if (current === 'en') return (es > en && (label === 'es' || es >= 2)) || /^\W*hola\b|\b(in|speak|prefer|switch to) spanish\b/i.test(text) ? 'es' : 'en';
  return en > es && label === 'en' && words.length >= 3 ? 'en' : 'es';
}
