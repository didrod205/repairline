// Twilio pieces: request signatures, TwiML for ConversationRelay, and Voice SDK access tokens.

// Twilio signs the exact URL it requested. For the WebSocket handshake that is the wss:// url
// from the TwiML, which reaches a Worker as https://, so both spellings are tried.
export async function validSignature(token, url, params, signature) {
  if (!signature) return false;
  for (const u of new Set([url, url.replace(/^https:/, 'wss:')])) {
    let data = u;
    for (const k of Object.keys(params).sort()) data += k + params[k];
    if (sameString(await hmac64('SHA-1', token, data), signature)) return true;
  }
  return false;
}

async function hmac(hash, key, data) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data)));
}
export const hmac64 = async (hash, key, data) => btoa(String.fromCharCode(...(await hmac(hash, key, data))));

function sameString(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// The letter carries a date, and that is the date where the caller is. The browser tells us its time
// zone, for a phone call Twilio tells us the state the number belongs to.
const STATES = {
  'America/Chicago': 'AL AR IA IL KS LA MN MO MS ND NE OK SD TN TX WI', 'America/Denver': 'CO ID MT NM UT WY', 'America/Phoenix': 'AZ', 'America/Los_Angeles': 'CA NV OR WA',
  'America/Anchorage': 'AK', 'Pacific/Honolulu': 'HI', 'America/Puerto_Rico': 'PR', 'America/New_York': 'CT DC DE FL GA IN KY MA MD ME MI NC NH NJ NY OH PA RI SC VA VT WV',
};
export function callerZone({ tz, FromState, FromCountry }) {
  if (tz && tz.length < 50) { try { return new Intl.DateTimeFormat('en', { timeZone: tz }).resolvedOptions().timeZone; } catch {} }
  return (FromCountry === 'US' && Object.keys(STATES).find((z) => STATES[z].split(' ').includes(FromState))) || undefined;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const xml = (body) => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<Response>${body}</Response>`, { headers: { 'content-type': 'text/xml' } });
const line = (text) => `<Say voice="Google.en-US-Neural2-J">${esc(text)}</Say>`;
export const spoken = (text) => xml(`${line(text)}<Hangup/>`);
export const askGuest = (host, L) => xml(`<Gather numDigits="6" timeout="6" action="https://${host}/voice">${line(L.full)}</Gather>${line(L.tomorrow)}<Hangup/>`);

// One ElevenLabs v4 voice speaks both languages, so a caller who switches keeps the same agent.
const VOICE = 'UgBBYS2sOqTuMpoF3BR0-v4';
const HINTS = 'stopped working,leaking,clogged,no heat,no hot water,heater,radiator,faucet,mold,landlord,outlet,ceiling,toilet,dishwasher,water heater,mice,roaches';

// How long to wait before it is our turn. speechTimeout is for when Twilio is not sure the caller is
// done: "What needs fixing?" gets long answers with pauses, "is that right?" gets a yes, a code needs
// time to read out. turnMinSilence is the pause after which a complete sentence counts as the answer.
// "Nobody came... He texted me, and then nothing" is a story, and stories go on after a full stop.
const SPEECH_TIMEOUT = { problem: 1100, location: 700, started: 700, impact: 900, access: 800, happened: 1300, now: 1200, code: 1500, confirm: 650 };
const MIN_SILENCE = { happened: 850, now: 750 };
export const patience = (ask) => ({ speechTimeout: SPEECH_TIMEOUT[ask], turnMinSilence: MIN_SILENCE[ask] || 250 });

// Settings: www.twilio.com/docs/voice/twiml/connect/conversationrelay
export function relay({ host, code, greeting, lang, ask = 'problem' }) {
  const { speechTimeout, turnMinSilence } = patience(ask);
  const [first, other] = lang === 'es' ? ['es-US', 'en-US'] : ['en-US', 'es-US']; // both have to be listed, or <Failover> is refused
  return xml(`
  <Connect action="https://${host}/after?code=${code}">
    <ConversationRelay url="wss://${host}/ws?code=${code}"
      welcomeGreeting="${esc(greeting)}" welcomeGreetingInterruptible="none"
      ttsLanguage="${first}" ttsProvider="ElevenLabs" voice="${VOICE}"
      transcriptionLanguage="multi" transcriptionProvider="Deepgram" speechModel="nova-3-general" hints="${HINTS}"
      turnDetection="true" turnMinSilence="${turnMinSilence}" eotThreshold="0.5" speechTimeout="${speechTimeout}" partialPrompts="true"
      interruptible="any" interruptSensitivity="medium" ignoreBackchannel="true" echoPromptFiltering="true"
      dtmfDetection="true" applicationReconnect="true" events="speaker-events config-updated">
      <Language code="multi" ttsProvider="ElevenLabs" voice="${VOICE}" transcriptionProvider="Deepgram" speechModel="nova-3-general"/>
      <Language code="${other}" ttsProvider="ElevenLabs" voice="${VOICE}"/>
      <Failover>
        <Language code="en-US" ttsProvider="Google" voice="en-US-Neural2-J"/>
        <Language code="es-US" ttsProvider="Google" voice="es-US-Neural2-B"/>
      </Failover>
      <Parameter name="code" value="${code}"/>
    </ConversationRelay>
  </Connect>`);
}

const b64u = (x) => btoa(typeof x === 'string' ? x : String.fromCharCode(...x)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Access token for the "call from this browser" button (Twilio Voice JavaScript SDK). It can only
// start a call into our own TwiML app, which uses the same /voice webhook as the phone number.
export async function accessToken(env, identity, seconds = 600) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'HS256', cty: 'twilio-fpa;v=1' }));
  const body = b64u(JSON.stringify({
    jti: `${env.TWILIO_API_KEY}-${now}-${identity}`, iss: env.TWILIO_API_KEY, sub: env.TWILIO_ACCOUNT_SID, iat: now - 5, exp: now + seconds,
    grants: { identity, voice: { outgoing: { application_sid: env.TWILIO_APP_SID } } },
  }));
  return `${head}.${body}.${b64u(await hmac('SHA-256', env.TWILIO_API_SECRET, `${head}.${body}`))}`;
}
