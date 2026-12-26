/** Pagina GUI (HTML + CSS + JS inline, un singur fișier; scriptul poartă nonce-ul CSP). */

import { MASCOT, MASCOT_CSS } from './mascot.js';

const I18N = {
  en: {
    sub: 'Your AI agent ↔ your Telegram. Local, private, no database.',
    st_needs_token: 'Needs a bot token', st_starting: 'Starting…', st_running: 'Running', st_error: 'Error', st_stopped: 'Stopped',
    say_needs_token: 'Paste your bot token and I will get to work.', say_starting: 'Warming up…',
    say_running_wait: 'I am up! Send /start to your bot in Telegram.', say_running: 'All set. Your agent can reach you now!',
    say_error: 'Something went wrong. Check the message below.', say_stopped: 'Zzz… I am stopped.',
    c_bot: 'Telegram bot', token_label: 'Bot token (from @BotFather)', token_ph: '123456789:AAF…', save: 'Save & start',
    change_token: 'Change token', token_hint: 'The token is stored locally (0600) and never shown again.',
    token_set: 'Token', bot: 'Bot', owner: 'Owner', owner_yes: 'claimed ✔', owner_no: 'not yet — send /start to your bot',
    open_tg: 'Open in Telegram', send_test: 'Send test message', test_ok: 'Test message sent ✔', test_no: 'Send /start to your bot first.',
    restart: 'Restart',
    c_connect: 'Connect your AI client', url: 'MCP URL', key: 'Access key', show: 'Show', hide: 'Hide', copy: 'Copy', copied: 'Copied ✔',
    t_claude: 'Claude Code', t_json: 'Cursor / VS Code / generic', t_desktop: 'Claude Desktop', stdio_note: 'stdio mode: your AI client starts the process itself — no URL or key.',
    c_auto: 'Autostart', auto_on: 'Starts automatically', auto_off: 'Not installed', enable: 'Enable autostart', disable: 'Disable autostart',
    auto_note_linux: 'systemd user service (starts at boot with linger).', auto_note_darwin: 'LaunchAgent (starts at login).', auto_note_win32: 'Scheduled Task (starts at logon).',
    auto_confirm_on: 'Install as a service? This app will hand over to the background service.', auto_confirm_off: 'Remove autostart? The background service will stop.',
    auto_busy: 'Working… this page reconnects when the service is up.', auto_gone: 'Stopped. Start heyhuman-local again to open this page.',
    c_info: 'Details', version: 'Version', uptime: 'Uptime', data: 'Data folder', footer: 'Prefer not to run it yourself?', hosted: 'Use the free hosted version',
    e_invalid_format: 'That does not look like a bot token (123456:ABC…).', e_unauthorized: 'Telegram rejected this token.', e_telegram_error: 'Could not reach Telegram.', e_too_many: 'Too many attempts — wait a minute.',
    gui_local: 'This page is only reachable from this computer.',
    c_net: 'Network access', net_mode: 'MCP listens on', net_local: 'This computer only (127.0.0.1) — safest', net_all: 'All interfaces (0.0.0.0) — other machines, e.g. over VPN', net_ip: 'One address (e.g. your VPN IP)',
    net_ip_ph: '10.8.0.1', net_gui: 'Also expose this admin page (asks for the access key)', net_apply: 'Apply & restart',
    net_warn: '⚠ Reachable from other machines. Use it behind a VPN or firewall — it is plain HTTP and the key travels with every request.',
    net_now: 'Currently', net_bad: 'That address does not exist on this machine.', net_done: 'Applied ✔', net_urls: 'Reach it at',
    login_title: 'Enter your access key', login_key: 'Access key', login_btn: 'Sign in', login_hint: 'The key printed at first start, or the contents of mcp-api-key in the data folder.',
    e_bad_key: 'Wrong key.', e_login_required: 'Sign in first.',
  },
  ro: {
    sub: 'Agentul tău AI ↔ Telegram-ul tău. Local, privat, fără bază de date.',
    st_needs_token: 'Are nevoie de token', st_starting: 'Pornește…', st_running: 'Rulează', st_error: 'Eroare', st_stopped: 'Oprit',
    say_needs_token: 'Lipește token-ul botului și mă pun pe treabă.', say_starting: 'Mă încălzesc…',
    say_running_wait: 'Sunt pe fază! Trimite /start botului în Telegram.', say_running: 'Gata. Agentul tău te poate găsi acum!',
    say_error: 'Ceva nu a mers. Vezi mesajul de mai jos.', say_stopped: 'Zzz… sunt oprit.',
    c_bot: 'Bot Telegram', token_label: 'Token bot (de la @BotFather)', token_ph: '123456789:AAF…', save: 'Salvează și pornește',
    change_token: 'Schimbă token-ul', token_hint: 'Token-ul se păstrează local (0600) și nu mai e afișat niciodată.',
    token_set: 'Token', bot: 'Bot', owner: 'Owner', owner_yes: 'revendicat ✔', owner_no: 'încă nu — trimite /start botului',
    open_tg: 'Deschide în Telegram', send_test: 'Trimite mesaj de test', test_ok: 'Mesaj de test trimis ✔', test_no: 'Trimite mai întâi /start botului.',
    restart: 'Repornește',
    c_connect: 'Conectează clientul AI', url: 'URL MCP', key: 'Cheie de acces', show: 'Arată', hide: 'Ascunde', copy: 'Copiază', copied: 'Copiat ✔',
    t_claude: 'Claude Code', t_json: 'Cursor / VS Code / generic', t_desktop: 'Claude Desktop', stdio_note: 'Mod stdio: clientul AI pornește singur procesul — fără URL sau cheie.',
    c_auto: 'Autostart', auto_on: 'Pornește automat', auto_off: 'Neinstalat', enable: 'Activează autostart', disable: 'Dezactivează autostart',
    auto_note_linux: 'Serviciu systemd de utilizator (la boot, cu linger).', auto_note_darwin: 'LaunchAgent (la login).', auto_note_win32: 'Scheduled Task (la logon).',
    auto_confirm_on: 'Instalez ca serviciu? Aplicația predă controlul serviciului din fundal.', auto_confirm_off: 'Scot autostartul? Serviciul din fundal se oprește.',
    auto_busy: 'Lucrez… pagina se reconectează când serviciul e pornit.', auto_gone: 'Oprit. Pornește din nou heyhuman-local ca să deschizi pagina.',
    c_info: 'Detalii', version: 'Versiune', uptime: 'Uptime', data: 'Director date', footer: 'Nu vrei să-l rulezi singur?', hosted: 'Folosește varianta gratuită găzduită',
    e_invalid_format: 'Nu seamănă cu un token de bot (123456:ABC…).', e_unauthorized: 'Telegram a respins acest token.', e_telegram_error: 'Nu am putut contacta Telegram.', e_too_many: 'Prea multe încercări — așteaptă un minut.',
    gui_local: 'Pagina e accesibilă doar de pe acest calculator.',
    c_net: 'Acces din rețea', net_mode: 'MCP ascultă pe', net_local: 'Doar acest calculator (127.0.0.1) — cel mai sigur', net_all: 'Toate interfețele (0.0.0.0) — alte mașini, ex. prin VPN', net_ip: 'O adresă anume (ex. IP-ul tău de VPN)',
    net_ip_ph: '10.8.0.1', net_gui: 'Expune și această pagină de administrare (cere cheia de acces)', net_apply: 'Aplică și repornește',
    net_warn: '⚠ Accesibil de pe alte mașini. Folosește-l în spatele unui VPN sau firewall — e HTTP simplu, iar cheia circulă la fiecare cerere.',
    net_now: 'Acum', net_bad: 'Adresa nu există pe această mașină.', net_done: 'Aplicat ✔', net_urls: 'Îl găsești la',
    login_title: 'Introdu cheia de acces', login_key: 'Cheie de acces', login_btn: 'Intră', login_hint: 'Cheia afișată la prima pornire sau conținutul fișierului mcp-api-key din directorul de date.',
    e_bad_key: 'Cheie greșită.', e_login_required: 'Autentifică-te mai întâi.',
  },
};

const CSS = `
:root{color-scheme:light;--bg1:#d9f4e8;--bg2:#b4e4cf;--glow:#effcf6;--ink:#1f3029;--muted:#587a6c;--green:#2a9a77;--green-ink:#fff;--caramel:#b8692e;--brown:#8c4a1f;--card:#ffffffd9;--field:#fff;--line:#cfe6dc;--err:#c0392b;--shadow:#2f9e7c26;--bubble:#fff}
[data-theme=dark]{color-scheme:dark;--bg1:#13251f;--bg2:#0d1814;--glow:#1d3a2f;--ink:#e6f4ee;--muted:#93b4a6;--green:#3cc79f;--green-ink:#06241b;--caramel:#e0a15d;--brown:#e0a15d;--card:#1a2d26d9;--field:#12211b;--line:#2c4a3f;--err:#ff7b6b;--shadow:#00000055;--bubble:#22382f}
*{box-sizing:border-box}
body{margin:0;font:16px/1.55 ui-rounded,"Segoe UI Variable","Segoe UI",system-ui,-apple-system,Roboto,sans-serif;color:var(--ink);background:radial-gradient(1100px 560px at 12% -10%,var(--glow) 0,transparent 62%),linear-gradient(180deg,var(--bg1),var(--bg2));background-attachment:fixed;min-height:100vh}
.wrap{max-width:940px;margin:0 auto;padding:26px 18px 64px}
header{display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.avatar{width:84px;height:84px;border-radius:50%;object-fit:cover;border:4px solid var(--card);box-shadow:0 8px 22px var(--shadow),0 0 0 3px var(--caramel)}
h1{margin:0;font-size:30px;letter-spacing:-.8px;line-height:1.1}
.sub{color:var(--muted);margin:3px 0 0}
.spacer{flex:1}
.lang{display:flex;gap:6px}
.lang button{background:var(--card);color:var(--ink);border:1px solid var(--line);padding:5px 12px;border-radius:999px;cursor:pointer;font:inherit;font-size:13px;font-weight:700}
.theme{display:inline-flex;align-items:center;justify-content:center;background:var(--card);color:var(--ink);border:1px solid var(--line);width:34px;height:30px;padding:0;border-radius:999px;cursor:pointer;font-size:15px;margin-left:6px}
.lang button.on{background:var(--green);color:var(--green-ink);border-color:var(--green)}
.hero{display:grid;grid-template-columns:210px 1fr;gap:22px;align-items:center;background:var(--card);border-radius:28px;padding:20px 26px;margin:24px 0;box-shadow:0 14px 40px var(--shadow);border:1px solid var(--line);backdrop-filter:blur(8px)}
.mascot svg{width:100%;height:auto;display:block;filter:drop-shadow(0 8px 10px #0003)}
.bubble{position:relative;background:var(--bubble);border:2px solid var(--line);border-radius:20px;padding:15px 20px;font-size:20px;font-weight:700;letter-spacing:-.2px}
.bubble:before{content:"";position:absolute;left:-13px;top:36px;border:10px solid transparent;border-right-color:var(--line);border-left:0}
.pill{display:inline-flex;align-items:center;gap:8px;padding:5px 14px;border-radius:999px;font-size:14px;font-weight:800;margin-top:12px;background:var(--bubble);border:1px solid var(--line)}
.dot{width:10px;height:10px;border-radius:50%;background:#999}
.s-running .dot{background:#25c26e;box-shadow:0 0 0 4px #25c26e44}.s-error .dot{background:var(--err)}.s-starting .dot,.s-needs_token .dot{background:#e4a63a;box-shadow:0 0 0 4px #e4a63a44}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:20px 22px;box-shadow:0 8px 26px var(--shadow);backdrop-filter:blur(8px)}
.card.wide{grid-column:1/-1}
h2{margin:0 0 12px;font-size:18px;letter-spacing:-.2px;display:flex;align-items:center;gap:8px}
h2:before{content:"";width:8px;height:20px;border-radius:4px;background:linear-gradient(var(--caramel),var(--green))}
label{display:block;font-size:14px;color:var(--muted);margin:8px 0 4px}
input[type=password],input[type=text],select{width:100%;padding:11px 13px;border-radius:14px;border:1.5px solid var(--line);font:inherit;background:var(--field);color:var(--ink)}
input[type=checkbox]{accent-color:var(--green);width:18px;height:18px}
input:focus,select:focus{outline:3px solid #3cc79f55;border-color:var(--green)}
.btn{font:inherit;font-weight:800;border:0;border-radius:14px;padding:10px 18px;cursor:pointer;background:linear-gradient(180deg,var(--green),color-mix(in srgb,var(--green) 82%,#000));color:var(--green-ink);box-shadow:0 4px 12px var(--shadow);transition:transform .08s,filter .15s}
.btn:hover{filter:brightness(1.06)}.btn:active{transform:translateY(1px)}
.btn.alt{background:var(--field);color:var(--caramel);border:1.5px solid var(--line);box-shadow:none}
.btn.danger{background:var(--field);color:var(--err);border:1.5px solid color-mix(in srgb,var(--err) 40%,transparent);box-shadow:none}
.btn:disabled{opacity:.5;cursor:default}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:12px}
.kv{display:grid;grid-template-columns:auto 1fr;gap:5px 16px;font-size:15px;margin:0}.kv dt{color:var(--muted)}.kv dd{margin:0;word-break:break-all}
.msg{margin-top:8px;font-size:14px;min-height:20px}.msg.err{color:var(--err)}.msg.ok{color:var(--green)}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}.tabs button{border:1px solid var(--line);background:var(--field);color:var(--ink);border-radius:999px;padding:6px 14px;cursor:pointer;font:inherit;font-size:14px;font-weight:700}.tabs button.on{background:var(--caramel);color:#fff;border-color:var(--caramel)}
pre{background:#14231d;color:#d7f7e8;border-radius:16px;padding:16px;overflow:auto;font:13px/1.55 ui-monospace,"Cascadia Code",Menlo,Consolas,monospace;margin:0;white-space:pre-wrap;word-break:break-all;border:1px solid #2c4a3f}
code{font-family:ui-monospace,"Cascadia Code",Menlo,Consolas,monospace}
.keyrow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.keyrow code{background:var(--field);border:1px solid var(--line);border-radius:12px;padding:7px 12px;font-size:14px;word-break:break-all}
footer{text-align:center;color:var(--muted);margin-top:28px;font-size:14px}footer a{color:var(--caramel);font-weight:700}
.hidden{display:none!important}
@media(max-width:720px){.hero{grid-template-columns:1fr;text-align:center}.mascot{max-width:200px;margin:0 auto}.bubble:before{display:none}.grid{grid-template-columns:1fr}h1{font-size:26px}}
`;

function clientScript(csrf) {
  return `
const T=${JSON.stringify(I18N)};const MASCOT=${JSON.stringify(MASCOT)};const CSRF=${JSON.stringify(csrf)};
let lang=localStorage.getItem('hh-lang')||((navigator.language||'en').toLowerCase().startsWith('ro')?'ro':'en');
const $=id=>document.getElementById(id);const t=k=>(T[lang][k]??T.en[k]??k);
let S=null,netInit=false,urlSel=0,tab='claude',keyShown=false,realKey=null,busy=false,lastPose='';
async function api(path,body){const o={headers:{'X-HH-Token':CSRF}};if(body!==undefined){o.method='POST';o.headers['Content-Type']='application/json';o.body=JSON.stringify(body)}
 const r=await fetch(path,o);const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(j.error||'error'),{code:j.error,status:r.status});return j}
function applyLang(){document.documentElement.lang=lang;document.querySelectorAll('[data-t]').forEach(e=>e.textContent=t(e.dataset.t));
 document.querySelectorAll('[data-ph]').forEach(e=>e.placeholder=t(e.dataset.ph));document.querySelectorAll('.lang button').forEach(b=>b.classList.toggle('on',b.dataset.l===lang));if(S)render()}
function pose(){if(!S)return['wave','say_starting'];
 switch(S.state){case'needs_token':return['ask','say_needs_token'];case'error':return['error','say_error'];case'stopped':return['sleep','say_stopped'];
 case'running':return S.ownerClaimed?['party','say_running']:['wave','say_running_wait'];default:return['wave','say_starting']}}
function curUrl(){const u=(S.mcpUrls&&S.mcpUrls.length)?S.mcpUrls:[S.mcpUrl];return u[Math.min(urlSel,u.length-1)]||'http://127.0.0.1:3000/mcp'}
function code(){const url=curUrl();const k=keyShown&&realKey?realKey:'YOUR_ACCESS_KEY';
 if(tab==='claude')return 'claude mcp add --transport http heyhuman '+url+' \\\\\\n  --header "Authorization: Bearer '+k+'"';
 if(tab==='json')return JSON.stringify({mcpServers:{heyhuman:{url,headers:{Authorization:'Bearer '+k}}}},null,2);
 return JSON.stringify({mcpServers:{heyhuman:{command:'npx',args:['-y','mcp-remote',url,'--header','Authorization: Bearer '+k]}}},null,2)}
async function getKey(){if(realKey)return realKey;try{realKey=(await api('/api/key',{})).key}catch{realKey=null}return realKey}
function render(){const s=S;const [p,say]=pose();
 if(p!==lastPose){$('mascot').innerHTML=MASCOT[p];lastPose=p}
 $('say').textContent=t(say);$('pill').className='pill s-'+s.state;$('pilltxt').textContent=t('st_'+s.state);
 $('err').textContent=s.error||'';$('err').classList.toggle('hidden',!s.error);
 $('setup').classList.toggle('hidden',s.tokenSet&&!$('chg').dataset.open);$('botinfo').classList.toggle('hidden',!s.tokenSet);
 $('chg').classList.toggle('hidden',!s.tokenSet);
 $('b_hint').textContent=s.tokenHint||'';
 $('b_name').textContent=s.bot.username?'@'+s.bot.username:'—';
 $('b_owner').textContent=s.ownerClaimed?t('owner_yes'):t('owner_no');
 const tg=$('opentg');tg.classList.toggle('hidden',!s.bot.username);if(s.bot.username)tg.href='https://t.me/'+encodeURIComponent(s.bot.username);
 const http=s.transport==='http';$('conn_http').classList.toggle('hidden',!http);$('conn_stdio').classList.toggle('hidden',http);
 if(http){const us=s.mcpUrls||[];$('urlpick').classList.toggle('hidden',us.length<2);const sel=$('urlsel');if(sel.options.length!==us.length||[...sel.options].some((o,i)=>o.value!==us[i])){sel.innerHTML='';us.forEach((u,i)=>{const o=document.createElement('option');o.value=u;o.textContent=u;sel.appendChild(o)});sel.selectedIndex=Math.min(urlSel,us.length-1)}$('url').textContent=curUrl();$('keytxt').textContent=keyShown&&realKey?realKey:'••••••••••••••••••••••••';$('showkey').textContent=t(keyShown?'hide':'show');$('code').textContent=code();
  document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.k===tab))}
 const n=s.network;if(n&&!netInit){netInit=true;const wide=n.host==='0.0.0.0'||n.host==='::';$('netmode').value=n.host==='127.0.0.1'||n.host==='::1'||n.host==='localhost'?'local':(wide?'all':'ip');$('netip').value=(!wide&&$('netmode').value==='ip')?n.host:'';$('netgui').checked=n.guiHost!=='127.0.0.1'&&n.guiHost!=='::1';const dl=$('netaddrs');dl.innerHTML='';(n.addresses||[]).forEach(a=>{const o=document.createElement('option');o.value=a;dl.appendChild(o)});netUi()}
 const a=s.autostart||{};$('a_state').textContent=a.installed?t('auto_on'):t('auto_off');$('a_note').textContent=t('auto_note_'+(a.platform||'linux'))||'';
 $('a_btn').textContent=t(a.installed?'disable':'enable');$('a_btn').className='btn '+(a.installed?'danger':'');$('a_btn').disabled=busy||!s.tokenSet;
 $('i_ver').textContent=s.version;$('i_up').textContent=s.uptimeS?Math.floor(s.uptimeS/60)+' min':'—';$('i_dir').textContent=s.dataDir;
 const fav=document.querySelector('link[rel=icon]');}
function netUi(){const m=$('netmode').value;$('netip').classList.toggle('hidden',m!=='ip');$('netwarn').classList.toggle('hidden',m==='local'&&!$('netgui').checked)}
$('netmode').addEventListener('change',netUi);$('netgui').addEventListener('change',netUi);
$('urlsel').addEventListener('change',()=>{urlSel=$('urlsel').selectedIndex;render()});
$('netapply').addEventListener('click',async()=>{const m=$('netmode').value;const host=m==='local'?'127.0.0.1':m==='all'?'0.0.0.0':$('netip').value.trim();
 try{await api('/api/network',{host,guiExposed:$('netgui').checked});flash('netmsg','net_done','ok');netInit=false;setTimeout(()=>{refresh()},2500)}catch(e){flash('netmsg','e_'+(e.code==='bad_host'?'net_bad':e.code||'x'),'err',e.code==='bad_host'?t('net_bad'):e.message)}});
async function refresh(){try{S=await api('/api/status');render()}catch(e){if(busy)return;S=null}}
function flash(id,key,cls,raw){const e=$(id);e.className='msg '+cls;e.textContent=raw||t(key);}
$('saveform').addEventListener('submit',async ev=>{ev.preventDefault();const b=$('savebtn');b.disabled=true;flash('tokmsg','', '','');
 try{await api('/api/token',{token:$('token').value.trim()});$('token').value='';delete $('chg').dataset.open;flash('tokmsg','','ok','✔');await refresh()}
 catch(e){flash('tokmsg','e_'+(e.code||'telegram_error'),'err')}b.disabled=false});
$('chg').addEventListener('click',()=>{$('chg').dataset.open='1';render()});
$('restart').addEventListener('click',async()=>{await api('/api/restart',{}).catch(()=>{});refresh()});
$('test').addEventListener('click',async()=>{try{await api('/api/test',{});flash('testmsg','test_ok','ok')}catch{flash('testmsg','test_no','err')}});
$('showkey').addEventListener('click',async()=>{if(!keyShown)await getKey();keyShown=!keyShown;render()});
$('copykey').addEventListener('click',async()=>{const k=await getKey();if(k){await navigator.clipboard.writeText(k);flash('copymsg','copied','ok')}});
$('copycode').addEventListener('click',async()=>{const k=await getKey();const old=keyShown;keyShown=true;realKey=k;const c=code();keyShown=old;await navigator.clipboard.writeText(c);flash('copymsg','copied','ok')});
document.querySelectorAll('#tabs button').forEach(b=>b.addEventListener('click',()=>{tab=b.dataset.k;render()}));
document.querySelectorAll('.lang button').forEach(b=>b.addEventListener('click',()=>{lang=b.dataset.l;localStorage.setItem('hh-lang',lang);applyLang()}));
$('a_btn').addEventListener('click',async()=>{const on=!(S.autostart&&S.autostart.installed);if(!confirm(t(on?'auto_confirm_on':'auto_confirm_off')))return;
 busy=true;flash('a_msg','auto_busy','ok');$('a_btn').disabled=true;try{await api('/api/autostart',{enable:on})}catch(e){busy=false;flash('a_msg','','err',e.message);return}
 let tries=0;const poll=setInterval(async()=>{tries++;try{const s=await api('/api/status');if(s&&s.autostart&&s.autostart.installed===on){clearInterval(poll);busy=false;flash('a_msg','','ok','✔');S=s;render()}}catch{ if(tries>40){clearInterval(poll);busy=false;flash('a_msg','auto_gone','ok')}}},1500)});
$('theme').addEventListener('click',()=>{const d=document.documentElement.dataset.theme!=='dark';document.documentElement.dataset.theme=d?'dark':'light';localStorage.setItem('hh-theme',d?'dark':'light')});
applyLang();refresh();setInterval(refresh,3000);
`;
}

export function renderPage({ nonce, csrf }) {
  if (!csrf) return renderLogin({ nonce });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>HeyHuman Local</title><link rel="icon" href="/assets/favicon.png"><meta name="robots" content="noindex">
<style>${CSS}${MASCOT_CSS}</style><script nonce="${nonce}">(function(){var q=new URLSearchParams(location.search),m=q.get('theme')||localStorage.getItem('hh-theme');if(q.get('lang'))localStorage.setItem('hh-lang',q.get('lang'));var d=m==='dark'||(m!=='light'&&matchMedia('(prefers-color-scheme:dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'})()</script></head><body><div class="wrap">
<header><img class="avatar" src="/assets/avatar.jpg" alt=""><div><h1>HeyHuman <span style="color:var(--brown)">Local</span></h1><p class="sub" data-t="sub"></p></div><div class="spacer"></div>
<div class="lang"><button data-l="en">EN</button><button data-l="ro">RO</button><button class="theme" id="theme" aria-label="theme"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 1.5a6.5 6.5 0 0 0 0 13z" fill="currentColor"/></svg></button></div></header>

<section class="hero"><div class="mascot" id="mascot"></div><div><div class="bubble" id="say">…</div>
<div class="pill" id="pill"><span class="dot"></span><span id="pilltxt">…</span></div><div class="msg err hidden" id="err"></div></div></section>

<div class="grid">
<section class="card"><h2 data-t="c_bot"></h2>
 <div id="setup"><form id="saveform" autocomplete="off">
  <label for="token" data-t="token_label"></label>
  <input id="token" type="password" autocomplete="off" spellcheck="false" data-ph="token_ph" required>
  <div class="row"><button class="btn" id="savebtn" type="submit" data-t="save"></button></div>
  <div class="msg" id="tokmsg"></div><p class="sub" style="font-size:13px" data-t="token_hint"></p>
 </form></div>
 <div id="botinfo" class="hidden"><dl class="kv">
  <dt data-t="bot"></dt><dd id="b_name"></dd><dt data-t="token_set"></dt><dd id="b_hint"></dd><dt data-t="owner"></dt><dd id="b_owner"></dd></dl>
  <div class="row"><a class="btn alt hidden" id="opentg" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:inline-block" data-t="open_tg"></a>
  <button class="btn alt" id="test" data-t="send_test"></button><button class="btn alt" id="restart" data-t="restart"></button>
  <button class="btn alt" id="chg" data-t="change_token"></button></div><div class="msg" id="testmsg"></div></div>
</section>

<section class="card"><h2 data-t="c_auto"></h2>
 <dl class="kv"><dt>•</dt><dd id="a_state"></dd></dl><p class="sub" id="a_note" style="font-size:14px"></p>
 <div class="row"><button class="btn" id="a_btn"></button></div><div class="msg" id="a_msg"></div>
 <h2 style="margin-top:18px" data-t="c_info"></h2>
 <dl class="kv"><dt data-t="version"></dt><dd id="i_ver"></dd><dt data-t="uptime"></dt><dd id="i_up"></dd><dt data-t="data"></dt><dd id="i_dir"></dd></dl>
</section>

<section class="card wide"><h2 data-t="c_net"></h2>
 <label for="netmode" data-t="net_mode"></label>
 <select id="netmode"><option value="local" data-t="net_local"></option><option value="all" data-t="net_all"></option><option value="ip" data-t="net_ip"></option></select>
 <input id="netip" type="text" class="hidden" data-ph="net_ip_ph" list="netaddrs" spellcheck="false" style="margin-top:8px"><datalist id="netaddrs"></datalist>
 <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="netgui"> <span data-t="net_gui"></span></label>
 <p class="msg err hidden" id="netwarn" data-t="net_warn"></p>
 <div class="row"><button class="btn" id="netapply" data-t="net_apply"></button></div><div class="msg" id="netmsg"></div>
</section>

<section class="card wide"><h2 data-t="c_connect"></h2>
 <div id="urlpick" class="hidden"><label for="urlsel" data-t="net_urls"></label><select id="urlsel"></select></div>
 <div id="conn_stdio" class="hidden"><p data-t="stdio_note"></p></div>
 <div id="conn_http">
  <dl class="kv"><dt data-t="url"></dt><dd><code id="url"></code></dd></dl>
  <label data-t="key"></label>
  <div class="keyrow"><code id="keytxt"></code><button class="btn alt" id="showkey"></button><button class="btn alt" id="copykey" data-t="copy"></button></div>
  <div class="tabs" id="tabs" style="margin-top:14px"><button data-k="claude" data-t="t_claude"></button><button data-k="json" data-t="t_json"></button><button data-k="desktop" data-t="t_desktop"></button></div>
  <pre id="code"></pre>
  <div class="row"><button class="btn" id="copycode" data-t="copy"></button><span class="msg" id="copymsg"></span></div>
 </div>
</section>
</div>
<footer><span data-t="footer"></span> <a href="https://heyhuman.felixpopovici.ro" target="_blank" rel="noopener noreferrer" data-t="hosted"></a><br><small data-t="gui_local"></small></footer>
</div><script nonce="${nonce}">${clientScript(csrf)}</script></body></html>`;
}

function renderLogin({ nonce }) {
  const script = `
const T=${JSON.stringify(I18N)};let lang=localStorage.getItem('hh-lang')||((navigator.language||'en').toLowerCase().startsWith('ro')?'ro':'en');
const $=id=>document.getElementById(id);const t=k=>(T[lang][k]??T.en[k]??k);
document.querySelectorAll('[data-t]').forEach(e=>e.textContent=t(e.dataset.t));
$('f').addEventListener('submit',async ev=>{ev.preventDefault();$('m').className='msg';$('m').textContent='';
 const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:$('k').value})});
 if(r.ok){location.reload()}else{const j=await r.json().catch(()=>({}));$('m').className='msg err';$('m').textContent=t('e_'+(j.error||'bad_key'))}});`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>HeyHuman Local</title><link rel="icon" href="/assets/favicon.png"><meta name="robots" content="noindex"><style>${CSS}${MASCOT_CSS}</style><script nonce="${nonce}">(function(){var q=new URLSearchParams(location.search),m=q.get('theme')||localStorage.getItem('hh-theme');if(q.get('lang'))localStorage.setItem('hh-lang',q.get('lang'));var d=m==='dark'||(m!=='light'&&matchMedia('(prefers-color-scheme:dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'})()</script></head>
<body><div class="wrap" style="max-width:460px"><div class="mascot" style="max-width:180px;margin:20px auto 0">${MASCOT.ask}</div>
<section class="card" style="margin-top:10px"><h2 data-t="login_title"></h2><form id="f" autocomplete="off"><label for="k" data-t="login_key"></label>
<input id="k" type="password" autocomplete="off" spellcheck="false" required><div class="row"><button class="btn" type="submit" data-t="login_btn"></button></div>
<div class="msg" id="m"></div><p class="sub" style="font-size:13px" data-t="login_hint"></p></form></section></div>
<script nonce="${nonce}">${script}</script></body></html>`;
}
