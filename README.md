# RepairLine

**Call a phone number, describe a home repair problem for about a minute, and get a dated, written repair request for your landlord.**

Built for the Twilio Voice AI Hackathon (Track 1: The Voice AI Agent).

![Live page during a call](docs/page.jpg)

## Try it

- Phone number: **+1 505 594 5432** (US number, final line test in progress, no real call has been completed yet)
- Live page: https://voice-agent-hack.gdode2080.workers.dev

1. Call the number. RepairLine reads you a 4 digit page code.
2. Describe the problem in your own words ("the pipe under my kitchen sink is leaking").
3. Open the live page and enter the code. While you talk, the request fills in field by field: problem, where, when it started, how it affects you, best times for a repair visit.
4. When the five details are known, the agent tells you the letter is ready. Copy it, print it, or open it in your email app.

Press `#` at any time to finish right away. You can interrupt the agent while it speaks.

## What makes it more than a chatbot

- **It produces a real artifact during the call.** The result is a written, dated request, not just a conversation.
- **Live page.** The caller (or a helper on a laptop) watches the request fill in while talking.
- **Safety first, without the AI.** If the caller mentions a gas smell or fire, a fixed safety message is spoken immediately (no model call): leave the building, call 911 from outside. The message cannot be interrupted and the call ends right after it. Wording follows public guidance from NYC HPD (https://www.nyc.gov/site/hpd/services-and-information/gas.page) and the Pennsylvania PUC (https://www.puc.pa.gov/pipeline-safety/gas-emergencies).
- **No personal data.** The agent never asks for a name, address, or phone number, the caller's number is never stored in readable form, and each page is deleted 24 hours after the call. The letter keeps `[Your name]` and `[Your address]` blanks for the caller to fill in.
- **Says what it is.** The greeting tells the caller that they are talking to an AI assistant and that what they say is transcribed.
- **No legal advice.** The agent is told never to state laws, rights, deadlines, or prices.

## How it works

```
Caller ── phone ──> Twilio number
                     │ Voice webhook (POST /voice)
                     ▼
              Cloudflare Worker  ── returns TwiML <Connect><ConversationRelay url="wss://.../ws?code=1234">
                     │
Twilio ConversationRelay (speech to text, text to speech, barge-in)
                     │ WebSocket JSON: setup, prompt, interrupt, dtmf  ->   <- text tokens, end
                     ▼
              Durable Object "Call" (one per page code)
                ├─ Workers AI: @cf/meta/llama-3.3-70b-instruct-fp8-fast (streamed)
                ├─ state: fields, transcript, letter (SQLite storage, deleted after 24 h)
                └─ GET /api/t/<code>  ->  live page /t/<code> (polls every 1.5 s)
              Durable Object "Budget" (daily AI usage cap)
```

- `src/worker.js`: `/voice` TwiML endpoint, `/ws` WebSocket, Durable Objects, prompt, letter template.
- `src/pages.js`: home page and live request page.
- `deploy.py`: deploys with the Cloudflare REST API (multipart upload, no wrangler needed).
- `test/fake_call.mjs`: simulates ConversationRelay end to end (webhook, setup, prompts, interrupt) against the deployed Worker and prints timings.

### Low latency streaming

The model writes one hidden line (`NEED: <field>`, which field it will ask about next), then the spoken sentence, then `@@` and a JSON object with the updated fields. The Worker streams the spoken part to ConversationRelay word by word as it arrives and parses the JSON after the stream ends. In simulated calls the first spoken token left the Worker 0.5 to 1.0 seconds after the final caller prompt arrived (Twilio speech recognition and speech synthesis add their own time on a real call).

### Interruptions

ConversationRelay sends an `interrupt` message with `utteranceUntilInterrupt` when the caller talks over the agent. RepairLine trims the stored agent turn to what was actually heard, so the next model turn sees the real conversation.

### Call handling settings

All values below come from the `<ConversationRelay>` reference (https://www.twilio.com/docs/voice/twiml/connect/conversationrelay) and the best practices page (https://www.twilio.com/docs/voice/conversationrelay/best-practices). They are starting values, to be tuned after real calls.

| Attribute | Value | Why |
| --- | --- | --- |
| `speechTimeout` | `800` | wait 0.8 s after speech ends so one sentence with a pause is not split into two turns (allowed 600 to 5000) |
| `ignoreBackchannel` | `true` | "yeah", "uh-huh", "okay" do not cut the agent off |
| `echoPromptFiltering` | `true` | the agent's own voice leaking into the caller's microphone is not treated as caller speech |
| `interruptSensitivity` | `medium` | fewer false barge-ins on noisy lines (default is `high`) |
| `applicationReconnect` | `true` | if the WebSocket drops, Twilio keeps the call, reconnects and replays buffered events |
| `welcomeGreetingInterruptible` | `none` | the caller always hears the page code |
| `events` | `speaker-events` | exact start and end of speech, used for the silence timer and for ending the call after the goodbye |
| `dtmfDetection` | `true` | `#` finishes the request right away |

### Reconnects and silence

- **Reconnect.** All call state lives in a Durable Object keyed by the page code in the WebSocket URL. When Twilio reconnects and sends `setup` with `connectionType: "reconnect"`, the new socket attaches to the same object and the conversation continues where it stopped. `test/fake_call.mjs ... reconnect` drops the socket mid-call and checks this.
- **Silence.** ConversationRelay sends nothing while the caller is silent, so RepairLine runs its own timer after each reply (7 s plus an estimate of the reply's speaking time). The timer starts when ConversationRelay reports that the agent stopped speaking (`events="speaker-events"`), with the estimate as a fallback. First it asks "Are you still there?", the second time it saves what it has, repeats the page code and ends the call.

### Not asking twice

Three layers keep the agent from asking for something it already heard:
1. Plain rules fill obvious details from the caller's words before the model runs (room names like "upstairs bathroom", times like "since last weekend" or "two days ago", and the first description as the problem).
2. The prompt lists which fields are still empty.
3. The model names the field it will ask about (`NEED:`) before it speaks. If that field is already filled, the Worker stops the stream before any word is spoken and asks the model again with an explicit "do not ask about these" note.

### Twilio signature check

The deployed Worker has the account's auth token as a `TWILIO_AUTH_TOKEN` secret, so `/voice` and the `/ws` handshake require a valid `X-Twilio-Signature` (HMAC-SHA1 of the URL plus sorted POST parameters, compared in constant time). The WebSocket URL is checked in both its `wss://` and `https://` form. Checked against the deployed Worker: an unsigned webhook gets 403, and a correctly signed simulated call goes through end to end.

### Cost guard

A single call wraps up after 4.5 minutes, the line takes up to 45 call minutes a day, and one caller can call 12 times a day. A normal call is expected to take one to two minutes. The caller's number is only used as a keyed one way hash for that counter, and the counter resets every UTC day.

Workers AI includes 10,000 neurons per day for free (https://developers.cloudflare.com/workers-ai/platform/pricing/). The Budget Durable Object adds up usage from the token counts and stops calling the model at 8,000 neurons per day. After that, RepairLine switches to a scripted interview with the same five questions, so the line keeps working at no cost.

## Deploy your own

1. `CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... python3 deploy.py` (token with Workers Scripts Edit; Workers AI and Durable Objects bindings are created by the script).
2. Optional: add a `TWILIO_AUTH_TOKEN` secret to the Worker to turn on `X-Twilio-Signature` validation for `/voice` and `/ws`.
3. In the Twilio Console, set your number's Voice webhook ("A call comes in") to `https://<your-worker>/voice` (HTTP POST).
4. Test without a phone: `node test/fake_call.mjs https://<your-worker> leak` (other scenarios: `gas`, `interrupt`, `oneshot`).

## How this was made (AI use)

The idea, plan, code, and this README were produced by Claude (an AI agent by Anthropic) working on behalf of the participant, Kyoungchan Yang, who reviewed and approved the work. The phone agent itself uses Meta Llama 3.3 70B on Cloudflare Workers AI at run time.

## License

MIT, see [LICENSE](LICENSE).
