const STYLE = `
:root{--ink:#1d2330;--muted:#5b6475;--line:#e3e6ec;--bg:#f6f7f9;--accent:#1f6feb;--ok:#18794e;--warn:#b42318}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--ink);background:var(--bg)}
header{padding:20px 24px;border-bottom:1px solid var(--line);background:#fff;display:flex;align-items:center;gap:12px}
header b{font-size:20px}header span{color:var(--muted)}
main{max-width:1080px;margin:0 auto;padding:24px}
.card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:20px;margin-bottom:16px}
h1{font-size:28px;margin:0 0 8px}h2{font-size:16px;margin:0 0 12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}@media(max-width:800px){.grid{grid-template-columns:1fr}}
.pill{display:inline-block;padding:2px 10px;border-radius:99px;font-size:13px;border:1px solid var(--line);color:var(--muted)}
.pill.live{color:#fff;background:var(--warn);border-color:var(--warn)}.pill.done{color:#fff;background:var(--ok);border-color:var(--ok)}
.fields div{display:flex;gap:10px;padding:8px 0;border-bottom:1px dashed var(--line)}.fields div:last-child{border:0}
.fields .k{width:150px;color:var(--muted);flex:none}.fields .v.empty{color:#a0a7b4;font-style:italic}
.tx{max-height:78vh;overflow:auto}.tx p{margin:6px 0;padding:8px 12px;border-radius:10px;max-width:90%}.tx .agent{background:#eef3ff}.tx .caller{background:#f1f1f1;margin-left:auto}
.tx .who{font-size:12px;color:var(--muted);display:block}
pre{white-space:pre-wrap;font:15px/1.6 ui-monospace,Menlo,Consolas,monospace;background:#fbfbfc;border:1px solid var(--line);border-radius:8px;padding:16px;margin:0}
button,a.btn{font:inherit;padding:8px 14px;border-radius:8px;border:1px solid var(--line);background:#fff;cursor:pointer;color:var(--ink);text-decoration:none;display:inline-block}
button.primary{background:var(--accent);color:#fff;border-color:var(--accent)}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.muted{color:var(--muted)}.urgent{color:var(--warn);font-weight:600}
input{font:inherit;font-size:28px;letter-spacing:.3em;width:7em;padding:8px 12px;border:1px solid var(--line);border-radius:8px}
footer{max-width:1080px;margin:0 auto;padding:0 24px 32px;color:var(--muted);font-size:13px}
`;

export const HOME_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RepairLine</title><style>${STYLE}</style></head><body>
<header><b>RepairLine</b><span>Talk for a minute. Get a written repair request.</span></header>
<main>
<div class="card"><h1>Call, describe the problem, get the letter.</h1>
<p>RepairLine is a phone agent for tenants. Call the number below and describe what is broken in your own words. The agent asks short follow up questions, and while you talk it fills in a dated, written repair request you can send to your landlord. At the start of the call it reads you a 4 digit page code. Enter it here to watch the request fill in live.</p>
<p><b>Phone number:</b> <span class="muted">+1 505 594 5432 (US number, final line test in progress)</span></p>
<form onsubmit="event.preventDefault();var c=document.getElementById('c').value.trim();if(/^\\d{4}$/.test(c))location.href='/t/'+c;">
<input id="c" inputmode="numeric" maxlength="4" placeholder="0000" aria-label="Page code"> <button class="primary">Open</button></form></div>
<div class="card"><h2>Privacy</h2><p>The agent never asks for your name, address, or phone number, and the page does not store your phone number. Each page is deleted 24 hours after the call. RepairLine is not legal advice.</p></div>
</main><footer>Open source. Built with Twilio ConversationRelay, Cloudflare Workers, Durable Objects and Workers AI.</footer></body></html>`;

export const PAGE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RepairLine __CODE__</title><style>${STYLE}</style></head><body>
<header><b>RepairLine</b><span>Page code __CODE__</span> <span id="st" class="pill">loading</span> <span id="lat" class="muted"></span></header>
<main>
<div id="nf" class="card" hidden><h1>No call with code __CODE__</h1><p class="muted">The code may be wrong or the page may have expired (pages are deleted 24 hours after the call).</p><a class="btn" href="/">Back</a></div>
<div id="ok" hidden>
<div class="grid">
 <div>
  <div class="card"><h2>Repair request, filling in live</h2><div class="fields" id="fields"></div><p id="urg" class="urgent" hidden></p></div>
  <div class="card"><h2>Your letter</h2><pre id="letter"></pre>
  <div class="row"><button class="primary" id="copy">Copy</button><button onclick="window.print()">Print</button><a class="btn" id="mail" href="#">Email it</a></div>
  <p class="muted">Fill in the parts in square brackets, then keep a copy for your records. RepairLine is not legal advice.</p></div>
 </div>
 <div class="card"><h2>Call transcript</h2><div class="tx" id="tx"></div></div>
</div>
</div>
</main><footer>This page is deleted 24 hours after the call.</footer>
<script>
const LABELS={problem:'Problem',location:'Where',started:'Started',impact:'How it affects you',access:'Best times for access'};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let last='';
async function tick(){
 try{const r=await fetch('/api/t/__CODE__',{cache:'no-store'});
  if(r.status===404){document.getElementById('nf').hidden=false;document.getElementById('ok').hidden=true;document.getElementById('st').textContent='not found';return;}
  const j=await r.json();const s=JSON.stringify(j);if(s===last)return;last=s;
  document.getElementById('ok').hidden=false;
  const st=document.getElementById('st');st.textContent=j.done?'request ready':(j.live?'call in progress':'waiting for call');st.className='pill '+(j.done?'done':(j.live?'live':''));
  document.getElementById('lat').textContent=j.firstTokenMs?('agent started answering '+(j.firstTokenMs/1000).toFixed(1)+' s after the caller stopped'):'';
  document.getElementById('fields').innerHTML=Object.keys(LABELS).map(k=>'<div><span class="k">'+LABELS[k]+'</span><span class="v'+(j.fields[k]?'':' empty')+'">'+(j.fields[k]?esc(j.fields[k]):'listening')+'</span></div>').join('');
  const u=document.getElementById('urg');u.hidden=!j.urgent;u.textContent=j.safety==='gas'?'Possible gas leak reported. Caller was told to leave and call 911 from outside.':(j.urgent?'Marked urgent':'');
  document.getElementById('tx').innerHTML=j.transcript.map(m=>'<p class="'+m.role+'"><span class="who">'+(m.role==='agent'?'RepairLine':'Caller')+(m.interrupted?' (interrupted)':'')+'</span>'+esc(m.text)+'</p>').join('');
  const tx=document.getElementById('tx');tx.scrollTop=tx.scrollHeight;const L=j.letter||'The letter appears here as soon as the call has enough details.';document.getElementById('letter').textContent=L;
  document.getElementById('mail').href='mailto:?subject='+encodeURIComponent('Repair request')+'&body='+encodeURIComponent(L);
 }catch(e){}
}
document.getElementById('copy').onclick=()=>navigator.clipboard.writeText(document.getElementById('letter').textContent);
tick();setInterval(tick,1500);
</script></body></html>`;
