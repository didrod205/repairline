// The page: draws the sheet while someone is on the phone, and places calls from the browser.
// Runs in the browser. The server sends the same JSON for phone calls and browser calls.

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const spaced = (code) => `${code.slice(0, 3)} ${code.slice(3)}`; // 482157 -> 482 157
const DAY = 24 * 3600e3;

const EN = {
  locale: 'en-US',
  sheet: ['Repair request', 'Second repair request', 'Third repair request', 'Repeated repair request'], urgent: 'URGENT', ask: 'asking now',
  problem: 'What is broken', location: 'Where', started: 'Since when', impact: 'How it affects daily life', access: 'When someone can come', before: 'What the landlord was told before',
  first: 'First request', happened: 'What has happened since', now: 'How it is now',
  talk: 'The call', agent: 'RepairLine', caller: 'You', cut: '(you cut in)', mycode: 'Your page code', opens: 'Keep it private. It opens this page for 30 days.', ours: 'Our own sample request. Call again about it, and you get a page of your own.', edit: 'Edit text', edited: 'Done',
  fill: 'Add your details', fillnote: 'They stay in this browser and are never sent to us.', next: 'Add your name and address', name: 'Your name', addr: 'Your address and unit', lord: 'Landlord or property manager',
  copy: 'Copy letter', copied: 'Copied', print: 'Print or PDF', mail: 'Email it',
  blanks: 'Your name and address are still blank in the letter.', paste: 'Paste it into an email, a text message, or your tenant portal.', paper: 'If you hand it over, ask them to sign and date your copy.',
  again: 'Nobody came to fix it?', againtext: 'Call again about this request. RepairLine remembers it, asks what has happened since, and writes another dated letter.', recall: 'Call again about this',
  ordial: (c) => `Or dial +1 (505) 594-5432, say you called before, and give the page code ${c}.`,
  newer: 'You called again about this repair', open: (c) => `Open request ${c}`, earlier: 'Earlier requests',
  keep: (d) => `The transcript is deleted after 24 hours, this page on ${d}.`, del: 'Delete it now', sure: 'Delete this page and its letter now? This cannot be undone.',
  q: { problem: 'What needs fixing?', location: 'Which room is it in?', started: 'When did it start?', impact: 'How is it affecting you day to day?', access: 'What days and times could someone come?', happened: 'What has happened since then?', now: 'Is it the same, or worse now?', code: 'Do you have a page code from an earlier call?' },
  s: {
    dial: ['Calling RepairLine', ''],
    talk: ['', 'Answer in your own words. If the form is wrong, say so.'],
    confirm: ['Did I get that right?', 'Say yes, or say what to change.'],
    done: ['Your letter is ready', 'Nothing has been sent. You decide who gets it.'],
    early: ['The call ended early', 'This is what was saved. Check it before you send it, or call again.'],
    empty: ['The call ended before anything was written down', 'Call again any time.'],
    fixed: ['Glad it is fixed', 'No letter was written.'],
  },
  calling: 'Calling...', onCall: 'On the call', mute: 'Mute', unmute: 'Unmute', finish: 'Finish and get my letter', mic: 'Your mic', noMic: 'Your browser did not allow the microphone. Allow it next to the address bar and try again, or dial the number from a phone.',
  tooMany: 'You have reached the number of browser calls for today. You can still dial the number from a phone.', noCall: 'The call did not go through. Try again, or dial the number from a phone.',
  later: 'The letter can wait until you are safe.', fillLater: 'When you are safe, add your details',
  safety: { gas: 'Possible gas leak. Leave the building now and call 911 from outside.', co: 'Possible carbon monoxide. Get everyone outside to fresh air now and call 911.', fire: 'Possible fire. Leave the building now and call 911 from outside.' },
};
const ES = {
  locale: 'es-US',
  sheet: ['Solicitud de reparación', 'Segunda solicitud de reparación', 'Tercera solicitud de reparación', 'Nueva solicitud de reparación'], urgent: 'URGENTE', ask: 'preguntando',
  problem: 'Qué está dañado', location: 'Dónde', started: 'Desde cuándo', impact: 'Cómo afecta el día a día', access: 'Cuándo puede ir alguien', before: 'Lo que ya sabe el dueño',
  first: 'Primera solicitud', happened: 'Qué ha pasado desde entonces', now: 'Cómo está ahora',
  talk: 'La llamada', agent: 'RepairLine', caller: 'Usted', cut: '(usted interrumpió)', mycode: 'Su código', opens: 'No lo comparta. Abre esta página por 30 días.', ours: 'Es nuestra solicitud de muestra. Llame otra vez por ella y tendrá su propia página.', edit: 'Editar texto', edited: 'Listo',
  fill: 'Agregue sus datos', fillnote: 'Se quedan en este navegador y nunca nos llegan.', next: 'Agregar su nombre y dirección', name: 'Su nombre', addr: 'Su dirección y apartamento', lord: 'Dueño o administrador',
  copy: 'Copiar carta', copied: 'Copiada', print: 'Imprimir o PDF', mail: 'Por correo',
  blanks: 'Su nombre y su dirección todavía están en blanco en la carta.', paste: 'Péguela en un correo, en un mensaje de texto o en el portal del edificio.', paper: 'Si la entrega en persona, pida que firmen y pongan la fecha en su copia.',
  again: '¿Nadie fue a arreglarlo?', againtext: 'Llame otra vez por esta solicitud. RepairLine la recuerda, pregunta qué ha pasado y escribe otra carta con fecha.', recall: 'Llamar otra vez por esto',
  ordial: (c) => `O marque +1 (505) 594-5432, diga que ya llamó antes y dé el código ${c}.`,
  newer: 'Usted llamó otra vez por esta reparación', open: (c) => `Abrir la solicitud ${c}`, earlier: 'Solicitudes anteriores',
  keep: (d) => `Lo que se dijo en la llamada se borra después de 24 horas, y esta página el ${d}.`, del: 'Borrar ahora', sure: '¿Borrar ahora esta página y su carta? No se puede deshacer.',
  q: { problem: '¿Qué hay que arreglar?', location: '¿En qué cuarto está?', started: '¿Desde cuándo está así?', impact: '¿Cómo le afecta en el día a día?', access: '¿Qué días y a qué hora puede ir alguien?', happened: '¿Qué ha pasado desde entonces?', now: '¿Sigue igual, o está peor?', code: '¿Tiene el código de una llamada anterior?' },
  s: {
    dial: ['Llamando a RepairLine', ''],
    talk: ['', 'Conteste con sus propias palabras. Si algo en la hoja está mal, dígalo.'],
    confirm: ['¿Está bien así?', 'Diga que sí, o diga qué hay que cambiar.'],
    done: ['Su carta está lista', 'No se ha enviado nada. Usted decide a quién dársela.'],
    early: ['La llamada terminó antes de tiempo', 'Esto es lo que se guardó. Revíselo antes de enviarlo, o llame otra vez.'],
    empty: ['La llamada terminó sin notas', 'Llame cuando quiera.'],
    fixed: ['Qué bueno que ya lo arreglaron', 'No se escribió ninguna carta.'],
  },
  calling: 'Llamando...', onCall: 'En la llamada', mute: 'Silenciar', unmute: 'Activar', finish: 'Terminar y ver mi carta', mic: 'Su micrófono', noMic: 'Su navegador no permitió el micrófono. Permítalo junto a la barra de direcciones e intente otra vez, o marque el número desde un teléfono.',
  tooMany: 'Ya hizo el máximo de llamadas por navegador de hoy. Todavía puede marcar el número desde un teléfono.', noCall: 'La llamada no se pudo conectar. Intente otra vez, o marque el número desde un teléfono.',
  later: 'La carta puede esperar hasta que esté a salvo.', fillLater: 'Cuando esté a salvo, agregue sus datos',
  safety: { gas: 'Posible fuga de gas. Salga del edificio y llame al 911 desde afuera.', co: 'Posible monóxido de carbono. Salgan todos al aire libre y llame al 911.', fire: 'Posible incendio. Salga del edificio y llame al 911 desde afuera.' },
};
const day = (ms, w, tz) => new Date(ms).toLocaleDateString(w.locale, { dateStyle: 'long', timeZone: tz || 'America/New_York' }); // the date on the letter

// ---- the sheet ----------------------------------------------------------------------------
// One sheet with two faces: notes while the call runs, the letter when it is done.
const BOXES = {
  first: ['problem', 'location', 'started', 'impact', 'before', 'access'],
  again: ['problem', 'location', 'first', 'happened', 'now', 'access'],
};
const HALF = ['location', 'started', 'first'], IF_KNOWN = ['before'];

class Sheet {
  constructor(root) {
    this.root = root;
    root.className = 'sheet';
    root.replaceChildren();
    const head = root.appendChild(el('div', 'head'));
    this.title = head.appendChild(el('h2'));
    const no = this.no = head.appendChild(el('div', 'no'));
    this.stamp = no.appendChild(el('span', 'stamp'));
    this.date = no.appendChild(el('span', 'date'));
    this.boxes = root.appendChild(el('div', 'boxes'));
    this.letter = root.appendChild(el('div', 'letter'));
  }

  layout(kind) {
    this.kind = kind;
    this.box = {};
    this.boxes.replaceChildren(...BOXES[kind].map((f) => {
      const b = el('div', `box${HALF.includes(f) ? '' : ' wide'}`);
      b.dataset.f = f;
      this.box[f] = { b, h: b.appendChild(el('h3')), p: b.appendChild(el('p')), v: '' };
      return b;
    }));
  }

  draw(t, w, { face, letter, note = '', added = [] }) {
    if (this.kind !== t.kind) this.layout(t.kind);
    this.title.textContent = w.sheet[Math.min(t.earlier.length, 3)];
    this.stamp.textContent = w.urgent;
    this.stamp.hidden = !t.urgent;
    this.date.textContent = face === 'notes' ? day(t.created, w, t.tz) : note; // the letter has its own date
    this.boxes.hidden = face !== 'notes';
    this.letter.hidden = face !== 'letter';
    const known = { ...t.notes, first: t.earlier[0] && day(t.earlier[0].created, w, t.earlier[0].tz || t.tz) };
    for (const f in this.box) {
      const x = this.box[f], v = known[f] || '', carried = t.kind === 'again' && ['problem', 'location', 'first'].includes(f);
      x.h.textContent = w[f];
      x.h.dataset.ask = w.ask;
      x.b.classList.toggle('ask', t.asking === f);
      x.b.classList.toggle('old', carried);
      x.b.hidden = IF_KNOWN.includes(f) && !v;
      if (v !== x.v) {
        x.v = v;
        x.p.replaceChildren();
        if (v) x.p.append(el('span', carried ? '' : 'new', cap(v)));
      }
    }
    if (face === 'letter' && letter !== this.shown) { this.shown = letter; this.letter.replaceChildren(...letterNodes(letter, added)); }
  }
}

// "[Your name]" blanks are marked, and so is what a second call `added`. The subject line is bold.
function letterNodes(text, added) {
  const marked = new RegExp(`(\\[[^\\]]+\\]${added.map((s) => `|${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).join('')})`);
  return text.split('\n').flatMap((line, i, all) => {
    const target = /^(Subject|Asunto): /.test(line) ? el('b') : document.createDocumentFragment();
    for (const part of line.split(marked)) if (part) target.append(/^\[/.test(part) ? el('mark', '', part) : added.includes(part) ? el('mark', 'added', part) : part);
    return i < all.length - 1 ? [target, '\n'] : [target];
  });
}

// ---- a request page -----------------------------------------------------------------------
const page = { code: null, t: null, w: EN, sheet: null, lang: 'en', drawn: 0, mine: {}, area: null };

function show(id) { for (const m of ['home', 'ticket', 'gone']) $(m).hidden = m !== id; }

async function openTicket(code) {
  Object.assign(page, { code, t: null, drawn: 0, mine: {}, area: null });
  $('lang').hidden = true; // from here on the page speaks the language of the call
  let misses = 0;
  while (page.code === code) {
    let ms = 700;
    try {
      const r = await fetch(`/api/t/${code}`);
      if (page.code !== code) return;
      if (r.status === 404 || r.status === 429) { if (!page.t && ++misses > (line.call ? 20 : 0)) { show('gone'); return; } } else if (r.ok) {
        const t = await r.json();
        if (!page.t) { // calling again: the first letter stays up until the new page has something to show
          $('lines').replaceChildren();
          page.sheet = new Sheet($('sheet'));
          page.sheet.no.append(editButton);
        }
        const first = !page.t;
        page.t = t;
        drawTicket();
        if (first && line.call) window.scrollTo(0, 0); // where the question is
        const age = Date.now() - (t.transcript.at(-1)?.at || t.created);
        if (!t.live) ms = age < 60000 ? 1500 : age < 600000 ? 5000 : 60000;
      }
    } catch { ms = 2000; }
    await wait(ms);
  }
}

function drawTicket() {
  const { t } = page;
  const w = page.w = t.lang === 'es' ? ES : EN;
  if (w !== home) speakSpanish(w === ES);
  show('ticket');
  const over = t.stage === 'done' || !t.live;
  const face = over && t.letter ? 'letter' : 'notes';
  const s = t.fixed ? 'fixed' : t.live
    ? (t.stage === 'done' ? 'done' : t.stage === 'confirm' ? 'confirm' : 'talk')
    : !t.callStarted ? 'dial' : t.stage === 'done' && t.letter ? 'done' : t.letter ? 'early' : 'empty';
  setText($('status'), t.safety ? [w.safety[t.safety], face === 'letter' ? w.later : ''] : s === 'talk' ? [w.q[t.asking] || w.q.problem, w.s.talk[1]] : w.s[s]);
  $('status').classList.toggle('danger', !!t.safety);
  $('mycode').replaceChildren(w.mycode, el('b', '', spaced(t.code)), t.live ? '' : el('span', '', t.sample ? w.ours : w.opens));
  $('finish').classList.toggle('end', t.stage === 'confirm'); // everything is in, now it is the thing to press
  barText();
  for (const n of document.querySelectorAll('[data-i]')) if (!n.dataset.busy) n.textContent = w[n.dataset.i];
  $('fill').hidden = face !== 'letter';
  $('todo').hidden = face !== 'letter' || !!t.safety;
  $('fill').classList.toggle('turn', !signed() && !t.safety);
  $('copy').classList.toggle('go', !t.safety); // get out first
  if (t.safety) $('fill').querySelector('h2').textContent = w.fillLater;
  $('copynote').textContent = !signed() ? w.blanks : page.printed ? w.paper : w.paste;
  $('next').textContent = signed() ? $('copy').textContent : w.next;
  editButton.hidden = face !== 'letter';
  editButton.textContent = page.area ? w.edited : w.edit;
  $('seg').hidden = !(t.letter && t.es);
  if (!t.es) page.lang = 'en';
  page.sheet.draw(t, w, { face, letter: t.letter ? letterText() : '' });
  if (page.area) page.sheet.letter.hidden = true;
  drawLines(t, w);
  drawAgain(t, w, over && t.callStarted > 0);
}
function setText(node, [big, small]) {
  const key = big + (small || '');
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  node.replaceChildren(big);
  if (small) node.append(el('small', '', small));
}

// What came before this request, and what can come after it.
function drawAgain(t, w, over) {
  const link = (code, text) => { const a = el('a', '', text); a.href = `/t/${code}`; return a; };
  $('again').hidden = !over || t.fixed || !t.letter || !!t.next || !!line.call;
  $('ordial').textContent = w.ordial(spaced(t.code));
  $('newer').hidden = !t.next;
  if (t.next) $('newerlink').replaceChildren(link(t.next, w.open(spaced(t.next))));
  $('earlier').hidden = !t.earlier.length;
  $('earlierlist').replaceChildren(...t.earlier.map((e) => { const li = el('li'); li.append(link(e.code, `${day(e.created, w, e.tz || t.tz)}, no. ${spaced(e.code)}`)); return li; }));
  $('keep').hidden = !over || t.sample;
  $('keeptext').textContent = w.keep(day(t.created + 30 * DAY, w, t.tz));
}

function lineNode(x, w) { const li = el('li', x.role); li.append(el('b', '', w[x.role]), el('p', '', x.text)); return li; }
function drawLines(t, w) {
  const ol = $('lines');
  $('talk').hidden = !t.live && !t.transcript.length;
  const pinned = ol.scrollHeight - ol.scrollTop - ol.clientHeight < 60;
  if (!t.live && page.drawn === t.transcript.length) return;
  while (ol.children.length > t.transcript.length) ol.lastChild.remove();
  t.transcript.forEach((x, i) => {
    const li = ol.children[i] || ol.appendChild(lineNode(x, w));
    const text = x.cut ? `${x.text.replace(/ ?\.\.\.$/, '…')} ${w.cut}` : x.text;
    const p = li.querySelector('p');
    if (p.textContent !== text) p.textContent = text;
  });
  if (t.live && (pinned || page.drawn !== t.transcript.length)) ol.scrollTop = ol.scrollHeight;
  page.drawn = t.transcript.length;
}

// The letter as we wrote it, or as they changed it.
const baseText = () => page.mine[page.lang] ?? (page.lang === 'es' && page.t.es ? page.t.es.text : page.t.letter.text);

// The same with the details typed on this page. All of that only exists in this tab.
function letterText() {
  const v = (id) => $(id).value.trim(), base = baseText();
  const put = (s, keys, val) => (val ? keys.reduce((a, k) => a.replaceAll(k, val), s) : s);
  let s = put(base, ['[Landlord or property manager]', '[Dueño o administrador]'], v('f-lord'));
  s = put(s, ['[Your address and unit]', '[Su dirección y apartamento]'], v('f-addr'));
  return put(s, ['[Your name]', '[Su nombre]'], v('f-name'));
}

const editButton = el('button', 'btn');
function doneEditing() {
  if (!page.area) return;
  page.mine[page.lang] = page.area.value;
  page.area.remove();
  page.area = null;
  drawTicket();
}
editButton.onclick = () => {
  if (page.area) return doneEditing();
  const area = page.area = el('textarea', 'letter');
  const fit = () => { area.style.height = 'auto'; area.style.height = `${area.scrollHeight}px`; };
  area.value = baseText();
  area.oninput = fit;
  area.setAttribute('aria-label', page.sheet.title.textContent);
  page.sheet.root.append(area);
  drawTicket();
  fit();
  area.focus({ preventScroll: true });
  area.setSelectionRange(0, 0);
};

const signed = () => $('f-name').value.trim() && $('f-addr').value.trim();

for (const id of ['f-name', 'f-addr', 'f-lord']) $(id).addEventListener('input', () => page.t && drawTicket());
// On a phone the button at the bottom leads to the form, and is gone once the form is there.
new IntersectionObserver(([e]) => $('todo').classList.toggle('there', e.isIntersecting || e.boundingClientRect.top < 0)).observe($('fill'));
$('next').onclick = () => { if (signed()) return $('copy').click(); $('fill').scrollIntoView({ block: 'start' }); $('f-name').focus({ preventScroll: true }); };
$('print').onclick = () => { doneEditing(); window.print(); page.printed = true; drawTicket(); };
$('mail').onclick = () => {
  doneEditing();
  const text = letterText(), subject = text.match(/^(?:Subject|Asunto): (.*)$/m)?.[1] || page.t.letter.subject;
  location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replace(/\n/g, '\r\n'))}`;
};
$('copy').onclick = async (e) => {
  doneEditing(); page.printed = false;
  await navigator.clipboard.writeText(letterText());
  const b = e.currentTarget || $('copy');
  b.dataset.busy = 1; b.textContent = page.w.copied; drawTicket();
  setTimeout(() => { delete b.dataset.busy; b.textContent = page.w.copy; drawTicket(); }, 1600);
};
for (const lang of ['en', 'es']) $(lang).onclick = () => {
  doneEditing();
  page.lang = lang;
  $('en').classList.toggle('dark', lang === 'en'); $('es').classList.toggle('dark', lang === 'es');
  drawTicket();
};
$('del').onclick = async () => {
  if (!confirm(page.w.sure)) return;
  const r = await fetch(`/api/t/${page.code}`, { method: 'DELETE' });
  if (r.ok) { page.code = null; show('gone'); }
};

// ---- calling from the browser -------------------------------------------------------------
// Twilio Voice JavaScript SDK. The call goes to the same /voice webhook as the phone number.
const SDK = 'https://cdn.jsdelivr.net/npm/@twilio/voice-sdk@2.19.2/dist/twilio.min.js';
const SDK_HASH = 'sha384-thJvJ82wD+DqPAmv2BEiCAf7BGrG2q+uaBP+MkzHGg0iTGaeR4SrAgEB+Z7xxds9';
const line = { call: null, since: 0 };

let sdk;
const loadSdk = () => (sdk ||= new Promise((ok, no) => {
  const s = document.createElement('script');
  Object.assign(s, { src: SDK, integrity: SDK_HASH, crossOrigin: 'anonymous', onload: ok, onerror: () => { sdk = null; no(new Error('sdk')); } });
  document.head.append(s);
}));

// `again` is the code of the request this call continues. `?guest=` in the link lets invited people call after the daily limit.
const guest = (new URLSearchParams(location.search).get('guest') || '').replace(/\D/g, '');
async function dial(button, note, again) {
  const label = [...button.childNodes], before = page.code, w = again ? page.w : home;
  const rest = () => { button.disabled = false; delete button.dataset.busy; button.replaceChildren(...label); };
  const fail = (text) => { note.textContent = text; note.hidden = false; $('bar').hidden = true; line.call = null; rest(); };
  note.hidden = true; button.disabled = true; button.dataset.busy = 1; button.textContent = w.calling;
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    mic.getTracks().forEach((x) => x.stop());
  } catch { return fail(w.noMic); }
  try {
    const [r] = await Promise.all([fetch(`/token${guest ? `?guest=${guest}` : ''}`, { method: 'POST' }), loadSdk()]);
    if (r.status === 429) return fail(w.tooMany);
    if (!r.ok) throw new Error('token');
    const { id, token } = await r.json();
    const device = new window.Twilio.Device(token, { codecPreferences: ['opus', 'pcmu'], logLevel: 'error' });
    const call = line.call = await device.connect({ params: { web: id, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, lang: w === ES ? 'es' : 'en', ...(guest && { guest }), ...(again && { again }) } });
    line.since = 0;
    call.on('accept', () => { line.since = Date.now(); });
    call.on('volume', (mic) => { $('lvl').style.width = `${Math.min(100, Math.round(mic * 160))}%`; });
    call.on('disconnect', () => { line.call = null; $('bar').hidden = true; device.destroy(); if (page.t) drawTicket(); });
    call.on('error', (e) => { if (page.code === before) fail(`${w.noCall} (${e.code})`); });
    $('bar').hidden = false;
    if (!again) page.w = w;
    Object.assign(line, { muted: false });
    barText();
    $('finish').disabled = false;
    clock();
    for (let i = 0; i < 80 && line.call; i++) {
      const { code } = await (await fetch(`/api/web/${id}`)).json();
      if (code) { rest(); history.pushState(null, '', `/t/${code}`); openTicket(code); return; }
      await wait(250);
    }
    if (line.call) line.call.disconnect();
    fail(w.noCall);
  } catch { fail(w.noCall); }
}

function barText() { const { w } = page; $('mute').textContent = line.muted ? w.unmute : w.mute; $('finish').textContent = w.finish; $('mictext').textContent = w.mic; }

function clock() {
  if (!line.call) return;
  const s = line.since ? Math.floor((Date.now() - line.since) / 1000) : 0;
  $('bartext').replaceChildren(...(line.since ? [el('span', '', `${page.w.onCall} `), `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`] : [page.w.calling]));
  setTimeout(clock, 250);
}
$('call').onclick = () => dial($('call'), $('msg'));
$('recall').onclick = () => dial($('recall'), $('recallmsg'), page.code);
for (const id of ['call', 'recall']) $(id).onpointerenter = () => loadSdk().catch(() => {});
// The # key asks for the goodbye. If that gets lost, hang up anyway, the notes are kept either way.
$('finish').onclick = () => { const { call } = line; if (!call) return; call.sendDigits('#'); $('finish').disabled = true; setTimeout(() => call.disconnect(), 15000); };
$('mute').onclick = (e) => { const m = !line.call?.isMuted(); line.call?.mute(m); line.muted = m; e.target.textContent = m ? page.w.unmute : page.w.mute; };

// ---- the test call on the home page -------------------------------------------------------
// Plays the recording and fills the sheet at the moments it was filled during that call.
function replay(demo, sheet) {
  const sound = $('sound'), button = $('play'), wave = $('wave'), cc = $('cc');
  const min = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const state = (playing) => {
    button.classList.toggle('on', playing); wave.classList.toggle('on', playing);
    $('playtext').textContent = playing ? (home === ES ? 'Parar' : 'Stop') : home === ES ? 'Oír la llamada' : 'Hear the call';
    cc.hidden = !playing;
    if (!playing) $('time').textContent = min(demo.length);
  };
  // One bar for every few pixels: up to how loud it was, and who was talking.
  const bars = () => {
    const n = Math.floor(wave.clientWidth / 5), at = (i) => Math.floor((i * demo.wave.length) / n);
    wave.replaceChildren(...Array.from({ length: n }, (_, i) => {
      const v = demo.wave.slice(at(i), Math.max(at(i + 1), at(i) + 1)).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
      const bar = el('i', v > 0 ? 'me' : '');
      bar.style.height = `${Math.max(5, Math.abs(v))}%`;
      return bar;
    }));
  };
  new ResizeObserver(bars).observe(wave);
  const letter = () => { state(false); sheet.draw(demo, EN, { face: 'letter', letter: demo.letter.text, note: 'written right after the call' }); };
  const notes = () => {
    if (sound.paused) return;
    const now = sound.currentTime, line = demo.lines.findLast((x) => x.from <= now);
    $('time').textContent = min(now);
    [...wave.children].forEach((bar, i, all) => bar.classList.toggle('past', i / all.length < now / demo.length));
    sheet.draw({ ...demo, ...(demo.steps.findLast((x) => x.from <= now) || { notes: {}, asking: 'problem' }) }, EN, { face: 'notes' });
    state(true);
    cc.replaceChildren(el('b', '', line ? TEST[line.role] : 'Ringing'), line ? line.text : '');
  };
  // As a blob, because Safari only streams audio from servers that answer range requests.
  fetch('/demo.mp3').then((r) => r.blob()).then((b) => { sound.src = URL.createObjectURL(b); button.disabled = false; });
  sound.ontimeupdate = notes;
  sound.onpause = sound.onended = letter;
  const play = (from) => {
    sheet.root.style.minHeight ||= `${sheet.root.offsetHeight - 74}px`; // the page should not jump
    sound.currentTime = from;
    sound.play();
  };
  button.onclick = () => (sound.paused ? play(0) : sound.pause());
  wave.onclick = (e) => { if (!button.disabled) play((demo.length * (e.clientX - wave.getBoundingClientRect().left)) / wave.clientWidth); };
  letter();
  return () => sound.paused && letter();
}

// The part of the second letter that differs from the first, with the new sentences marked.
function secondLetter(first, second) {
  const [date, , subject, body, details] = second.letter.text.split('\n\n');
  const isNew = (s) => /first request|asked for on/i.test(s) || (body.indexOf(s) > body.indexOf('Since my first request') && !first.letter.text.includes(s));
  const added = details.split('\n').filter(isNew);
  body.split(/(?<=[.!?])\s+/).forEach((s, i, all) => { if (isNew(s)) added.push(i && isNew(all[i - 1]) ? `${added.pop()} ${s}` : s); });
  return { letter: [date, subject, body, details].join('\n\n'), added };
}
const TEST = { ...EN, caller: 'Caller' };

// ---- start --------------------------------------------------------------------------------
// The start page in Spanish. The words are in index.html, next to the English ones.
let home = EN, redraw = () => {};
function speakSpanish(on) {
  home = on ? ES : EN;
  document.documentElement.lang = on ? 'es' : 'en';
  for (const n of document.querySelectorAll('[data-es]')) { n.dataset.en ??= n.textContent; n.textContent = on ? n.dataset.es : n.dataset.en; }
  $('lang').textContent = on ? 'View in English' : 'Ver en español';
  $('lang').lang = on ? 'en' : 'es';
  redraw();
}
$('lang').onclick = () => speakSpanish(home === EN);
if (/^es\b/i.test(navigator.language)) speakSpanish(true);

$('open').onsubmit = (e) => { e.preventDefault(); const c = $('code').value.replace(/\D/g, ''); if (c.length === 6) location.href = `/t/${c}`; else $('code').focus(); };
window.onpopstate = () => location.reload();
const m = location.pathname.match(/^\/t\/(\d{6})$/);
if (m) openTicket(m[1]);
else {
  show('home');
  const { first, second } = await (await fetch('/demo.json')).json();
  const rest = replay(first, new Sheet($('sample')));
  new Sheet($('sample2')).draw(second, EN, { face: 'letter', ...secondLetter(first, second) });
  $('lines2').append(...second.lines.map((x) => lineNode(x, TEST)));
  $('try').href = `/t/${first.code}`;
  const days = Math.round((second.created - first.created) / DAY);
  redraw = () => {
    rest();
    $('later').textContent = home === ES
      ? `La misma voz de prueba, ${days > 1 ? `${days} días después` : 'más tarde'}. En amarillo, lo que agregó la segunda llamada.`
      : `The same test caller, ${days > 1 ? `${days} days later` : 'later on'}. Yellow is what the second call added.`;
  };
  redraw();
}
