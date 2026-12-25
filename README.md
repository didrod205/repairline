# RepairLine

**A phone line for renters. You say what's broken, and it writes the repair request for your landlord.**

Call **+1 (505) 594-5432**, or talk from your browser at **[repairline.elab-studio.com](https://repairline.elab-studio.com)**. English or Spanish, one to two minutes, no account.

![The page during a call. The repair request fills in on the left while the words of the call run down the right.](docs/page.jpg)

Built for the Twilio Voice AI Hackathon, Track 1, The Voice AI Agent.

## Why

In the 2023 American Housing Survey about one in five renter households in the US had a leak, mold, or a heating equipment breakdown that left them cold ([how we counted](#sources)). California's guide for tenants and Arizona's courts give the same advice for getting it fixed: put it in writing, and keep a copy. The guide says why: a dated copy shows "that notice was given and what it said". In Arizona you can even have a small repair done and take it off the rent, but only [after telling the landlord in writing](https://www.azleg.gov/ars/33/01363.htm). RepairLine turns a phone call into that letter, for people who would rather talk than type, and in Spanish too.

## What happens on a call

1. **It asks for five things:** what is broken, where, since when, how it affects you, and when someone can come. If you say three of them in one breath, it asks for the other two.
2. **The page fills in while you talk.** Browser callers are already on it. Phone callers hear a six-digit code and can open it on any screen, during the call or later.
3. **You can interrupt and correct it.** "Oh, sorry, wait. It's the living room, not the bedroom." At the end it reads everything back and asks if it is right.
4. **You get a dated letter.** "Two days ago" has become a date. Your name and address are blanks that you fill in on your own screen. They stay in your browser. You copy, print or email the letter yourself. RepairLine never contacts the landlord.
5. **Nobody came? Call again.** Press "Call again about this" on the page, or dial the number and give the code. It remembers the first request and asks what has happened since. The second letter names the first one, with its date. In Texas that letter can be the one that counts: if the landlord has not made a diligent effort within seven days, [the Attorney General tells renters](https://www.texasattorneygeneral.gov/consumer-protection/home-real-estate-and-travel/renters-rights), "you will need to send a second notice letter", unless the first went by certified or registered mail.

![The first and the second letter side by side. The second one names the first, with its date, and says that nobody came.](docs/letters.png)

**Things to try:** interrupt it, change your mind about the room, switch to Spanish in the middle, ask "are you a real person?", or press `#` to finish early.

**To try the second call without making a first one,** open [our sample request](https://repairline.elab-studio.com/t/322846) and press "Call again about this". On a phone, say you called before and give its code, 322 846. You get a page of your own. The second letter from our own test call is [here](https://repairline.elab-studio.com/t/598213).

## How it works

![Architecture: phone or browser, Twilio, a Cloudflare Worker with one Durable Object per call, Workers AI, and the page.](docs/architecture.png)

### Quick answers

![The first seconds of a test call as two waveforms. The gaps before RepairLine's two replies are 1.1 and 1.5 seconds. The caller cuts in while it is speaking.](docs/turn.png)

RepairLine starts on its answer before the caller has finished. Conversation Relay sends partial transcripts, and when one holds still for a quarter of a second the notes and the next line are prepared. If the caller goes on, that work is thrown away. If not, the reply is ready when the final transcript arrives.

Measured in the recordings of 6 first calls, placed from a browser in Seoul to Twilio in the US, 30 turns, from the end of the caller's voice to the start of RepairLine's: **median 1.15 seconds**, fastest 0.94, slowest 2.10. After "What has happened since then?", in the second call, it waits longer on purpose, because people pause in the middle of a story: about 2 seconds in 4 calls.

### The AI listens and words things, code decides

| Job | Who does it |
| --- | --- |
| Choosing the next question, and when to stop | Code |
| Taking notes from what the caller said | PhoneLLM. A note that is not made of the caller's words is dropped |
| A short human reply before the next question | PhoneLLM. Diagnoses, causes and odd reactions are replaced by a plain line |
| Turning "two days ago" or "Monday" into a date | Code, in the caller's time zone, and only when the phrase has one meaning |
| Reading the notes back | PhoneLLM. Refused if it adds a day, a number or a detail |
| One paragraph of the letter | Llama 3.3 70B. Sentences that claim more than the caller said are removed, and a day or a number that got lost is put back. The rest of the letter is a template |
| Gas, fire, carbon monoxide | Fixed text. No model is involved |

If a caller mentions a gas smell, a fire or a carbon monoxide alarm, it does not wait for the end of the story. It speaks at the first pause, or cuts in if there is none, tells them to leave and call 911 from outside, and hangs up. For gas that is what [New York City's housing department](https://www.nyc.gov/site/hpd/services-and-information/gas.page) tells tenants to do. RepairLine is not an emergency line, and the site says so.

### What it uses from Twilio

| Feature | What for |
| --- | --- |
| `partialPrompts` | Starting on the answer while the caller is still talking |
| `interrupt` messages | The transcript keeps only the words the caller heard. A question that was cut off is asked again |
| `events="speaker-events"` | The silence timer starts when the agent has really stopped speaking, and the call ends only after the goodbye has been heard |
| `config` messages | `speechTimeout` and `turnMinSilence` change with the question. "What has happened since then?" gets a story with pauses in it, so it gets patience. "Is that right?" gets a quick answer |
| `transcriptionLanguage="multi"` | The caller can speak English or Spanish at any point, and the same voice answers in both |
| `ignoreBackchannel`, `echoPromptFiltering` | "Uh-huh" and the agent's own voice do not interrupt it |
| `<Failover>` | A second voice provider if the first one fails |
| `applicationReconnect` | A dropped WebSocket reconnects to the same Durable Object, and the call goes on |
| `dtmfDetection` | `#` finishes the request, digits enter a page code |
| Voice JavaScript SDK | "Call from this browser" uses the same webhook as the phone number |
| Request signatures | `/voice`, `/ws` and `/after` refuse anything Twilio did not sign |

### When things go wrong

- **Silence:** it asks once if you are still there, then saves what it has and says goodbye.
- **A noisy room:** after two false interruptions it asks you to speak up and stops letting noise cut it off.
- **It is not a repair:** a landlord on the line, a joke, or "I'm just testing" gets a straight answer from code, not "I'm sorry to hear that".
- **A slow or failing model:** each request has a deadline, a stand-in (GLM 4.7 Flash for notes, Llama 3.1 8B for short lines), and a scripted line after that. With every model switched off, all 23 test conversations below still pass.
- **Our server is down:** the number falls back to a short message that says so.
- **Cost:** 4.5 minutes per call, 45 minutes and 8,000 Workers AI neurons per day, 12 calls per phone and 8 per browser visitor, and a stop when less than $12 of Twilio credit is left. Past the neuron limit the call goes on without a model. Past the other limits, people you invited can still get in with a guest code on the keypad.

## Privacy

The call never asks for a name, an address or a phone number. The greeting says it is an AI and that it transcribes the call. RepairLine does not record audio. The transcript is deleted after 24 hours, and the page after 30 days or as soon as the caller presses delete. Only our own sample request stays. The number a call comes from is only used as a keyed hash, for the daily limit, and the state it belongs to sets the date on the letter.

## Tests

- `node --test test/unit.test.mjs`: 46 tests for the rules, dates, checks, letters and limits. No network, no keys.
- `TWILIO_AUTH_TOKEN=... node test/simulate.mjs https://your-worker.workers.dev`: plays Conversation Relay against a deployed Worker with signed requests, partial transcripts, interruptions, silence, reconnects and key presses. 23 conversations, from a clear request to a caller who answers with one word at a time.
- Real calls through Twilio, placed from a browser. The caller in the video and on the home page is a computer voice from ElevenLabs, playing recorded lines into the microphone of the normal web page.

**Not tested yet:** a call to the number from a US mobile phone. Every call so far came through the browser.

## Run your own

You need a Cloudflare account, a Twilio account with a voice number, Python 3 and Node 22.

1. Deploy: `CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... WORKER_NAME=repairline python3 deploy.py`. The token needs permission to edit Workers scripts. There is no build step.
2. Add the secret `TWILIO_AUTH_TOKEN` to the Worker. Without it, signatures are not checked.
3. In the Twilio Console, accept the AI features addendum under Voice settings, which Conversation Relay requires, and set the number's voice webhook to `https://<your-worker>/voice` (POST).
4. For browser calls, create a TwiML App with the same webhook and an API key, and add `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY`, `TWILIO_API_SECRET` and `TWILIO_APP_SID` as secrets.
5. Optional secrets: with `ADMIN_KEY`, `GET /api/log/<code>` returns the timings of a call, and `POST /api/t/<code>` keeps a test call of yours as a sample that does not expire. `GUEST_CODE` is six digits that let a caller in after the daily limit, on the keypad or as `?guest=` in the link.

| File | |
| --- | --- |
| `src/worker.js` | Routes, webhook, page access |
| `src/twilio.js` | Signatures, TwiML, access tokens, time zones |
| `src/phone.js` | One Conversation Relay WebSocket: events, timers, goodbyes |
| `src/call.js` | The interview, one Durable Object per call |
| `src/lines.js` | Everything it says and understands without a model, in two languages |
| `src/brain.js` | Model requests, prompts, deadlines |
| `src/letter.js` | Dates, checks, the letter |
| `src/budget.js` | Daily limits and the consent log |
| `public/` | The page, plain HTML, CSS and JavaScript |

## Limits

US English and Spanish. It writes a request, it does not give legal advice, and it does not know the rules of your state or your lease. The letter is a draft: read it before you send it.

## How this was made

RepairLine was researched, designed, written and tested by Claude, an AI model by Anthropic, working for Kyoungchan Yang, who approved the direction and the submission. The voice agent runs on [PhoneLLM mini](https://developers.cloudflare.com/workers-ai/models/phonellm-mini-alpha-2/) and Llama 3.3 70B through Cloudflare Workers AI.

## Sources

- **One in five:** our own count from the [2023 American Housing Survey](https://www.census.gov/programs-surveys/ahs/data/2023/ahs-2023-public-use-file--puf-/ahs-2023-national-public-use-file--puf-.html), national public use file v1.1. Of 46.4 million occupied rental homes, 9.6 million (20.6%) reported a water leak from inside or outside in the last 12 months, a patch of mold at least the size of a sheet of paper in the last 12 months, or a home that was uncomfortably cold for 24 hours or more last winter because the main heating equipment broke down.
- **In writing, with a copy:** California Department of Real Estate, [*California Tenants*](https://www.dre.ca.gov/publications/ResourceGuidebook/2026_Landlord_Tenant_Guide.pdf), 2026 edition, page 57. Arizona Judicial Branch, landlord and tenant questions, "Keep a copy of your request for repairs".
- **A second letter:** Office of the Attorney General of Texas, [Renter's Rights](https://www.texasattorneygeneral.gov/consumer-protection/home-real-estate-and-travel/renters-rights), "If You Have Problems", step 2. The law behind it is [Texas Property Code 92.056(b)(3)](https://statutes.capitol.texas.gov/Docs/PR/htm/PR.92.htm#92.056), "a subsequent written notice to repair or remedy the condition".

## License

[MIT](LICENSE)
