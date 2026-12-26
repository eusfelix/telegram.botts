/**
 * Mascota HeyHuman: aceeași capră ca portretul, desenată vectorial în mai multe
 * ipostaze (salut, întreabă, doarme, sărbătorește, eroare). SVG-uri inline —
 * fără fișiere externe, deci intră în bundle/binar. Clasele `hh-*` sunt animate din CSS-ul paginii.
 */

const C = {
  fur: '#b8692e', furDark: '#8c4a1f', cream: '#f4e7cf', creamShade: '#e3cfa8',
  horn: '#b39563', hornDark: '#7a6040', earIn: '#9a4a3c', stripe: '#4d3a30',
  amber: '#e4a63a', ink: '#2a2220', nose: '#cf948a', line: '#5b3a1f',
};

const horn = (mirror) => `
  <g ${mirror ? 'transform="translate(240 0) scale(-1 1)"' : ''}>
    <path d="M97 62 C84 30 46 24 26 58 C21 67 22 76 25 84 C36 60 64 56 86 78 Z" fill="${C.horn}" stroke="${C.hornDark}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M80 44 C72 41 64 41 58 44 M64 38 C58 38 50 41 45 46 M54 52 C48 52 41 55 37 61" fill="none" stroke="${C.hornDark}" stroke-width="2" stroke-linecap="round" opacity=".7"/>
  </g>`;

const ear = (mirror, rot = 0) => `
  <g ${mirror ? 'transform="translate(240 0) scale(-1 1)"' : ''}>
    <g transform="rotate(${rot} 78 106)">
      <path d="M80 94 C54 80 26 86 8 106 C28 124 58 122 82 114 Z" fill="${C.cream}" stroke="${C.line}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M72 100 C54 94 36 98 24 106 C38 114 56 114 74 110 Z" fill="${C.earIn}" opacity=".85"/>
    </g>
  </g>`;

const body = () => `
  <path d="M52 240 C54 202 74 176 100 166 L140 166 C166 176 186 202 188 240 Z" fill="${C.fur}" stroke="${C.line}" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M96 190 C104 214 112 232 120 240 C128 232 136 214 144 190 C132 200 108 200 96 190Z" fill="${C.cream}" opacity=".9"/>
  <path d="M120 176 C110 194 108 212 113 234 C116 222 119 212 120 200 C121 212 124 222 127 234 C132 212 130 194 120 176Z" fill="${C.cream}" stroke="${C.creamShade}" stroke-width="1.5" class="hh-beard"/>`;

const head = () => `
  <path d="M120 38 C160 38 182 72 178 110 C175 142 154 172 120 182 C86 172 65 142 62 110 C58 72 80 38 120 38Z" fill="${C.fur}" stroke="${C.line}" stroke-width="2.5"/>
  <path d="M120 47 C150 47 166 74 162 106 C159 134 144 160 120 170 C96 160 81 134 78 106 C74 74 90 47 120 47Z" fill="${C.cream}"/>
  <path d="M92 84 C82 96 80 114 85 130 C89 117 92 102 99 92Z M148 84 C158 96 160 114 155 130 C151 117 148 102 141 92Z" fill="${C.stripe}" opacity=".55"/>
  <path d="M104 52 C112 46 128 46 136 52 C128 50 112 50 104 52Z" fill="#fff" opacity=".6"/>
  <ellipse cx="120" cy="152" rx="27" ry="23" fill="#fbf3e2" stroke="${C.creamShade}" stroke-width="1.5"/>
  <ellipse cx="120" cy="140" rx="12" ry="7.5" fill="${C.nose}" stroke="${C.line}" stroke-width="1.5"/>
  <path d="M113 140 q-1 -3 3 -3 M127 140 q1 -3 -3 -3" stroke="${C.ink}" stroke-width="2" fill="none" stroke-linecap="round"/>
  <path d="M120 147 v6" stroke="${C.line}" stroke-width="1.6" stroke-linecap="round"/>`;

// ── ochi ──
const eyeOpen = (x, look = 0) => `
  <g class="hh-eye"><circle cx="${x}" cy="100" r="9" fill="${C.amber}" stroke="${C.line}" stroke-width="2"/>
  <circle cx="${x + look}" cy="101" r="4.6" fill="${C.ink}"/><circle cx="${x + look + 1.8}" cy="98.8" r="1.6" fill="#fff"/></g>`;
const eyeClosed = (x) => `<path d="M${x - 9} 100 Q${x} 108 ${x + 9} 100" fill="none" stroke="${C.ink}" stroke-width="3" stroke-linecap="round"/>`;
const eyeHappy = (x) => `<path d="M${x - 9} 103 Q${x} 92 ${x + 9} 103" fill="none" stroke="${C.ink}" stroke-width="3.2" stroke-linecap="round"/>`;
const eyeDizzy = (x) => `<g stroke="${C.ink}" stroke-width="3" fill="none" stroke-linecap="round"><circle cx="${x}" cy="100" r="9" fill="#fbf3e2" stroke="${C.line}" stroke-width="2"/><path d="M${x} 100 m0 0 a2 2 0 0 1 4 0 a4 4 0 0 1 -8 0 a6.5 6.5 0 0 1 13 0"/></g>`;
const brows = (tilt) => `<g stroke="${C.stripe}" stroke-width="3" stroke-linecap="round" fill="none"><path d="M91 84 L110 ${84 - tilt}"/><path d="M149 84 L130 ${84 - tilt}"/></g>`;

// ── gură ──
const smile = `<path d="M104 161 Q120 172 136 161" fill="none" stroke="${C.line}" stroke-width="2.6" stroke-linecap="round"/>`;
const grin = `<path d="M103 159 Q120 182 137 159 Z" fill="${C.ink}" stroke="${C.line}" stroke-width="2" stroke-linejoin="round"/><path d="M111 171 Q120 164 129 171 Q120 178 111 171Z" fill="#d86a73"/>`;
const flat = `<path d="M108 164 q6 -3 12 0 t12 0" fill="none" stroke="${C.line}" stroke-width="2.6" stroke-linecap="round"/>`;
const oh = `<ellipse cx="120" cy="166" rx="6" ry="7" fill="${C.ink}"/>`;
const cheeks = `<ellipse cx="88" cy="128" rx="8" ry="5" fill="#e8736f" opacity=".35"/><ellipse cx="152" cy="128" rx="8" ry="5" fill="#e8736f" opacity=".35"/>`;

const svg = (inner, label, vb = '0 0 240 240') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${label}">${inner}</svg>`;

const wave = svg(`
  <g class="hh-hoof"><path d="M184 236 C186 212 194 196 202 182" stroke="${C.fur}" stroke-width="22" stroke-linecap="round" fill="none"/>
  <path d="M184 236 C186 212 194 196 202 182" stroke="${C.line}" stroke-width="2" stroke-linecap="round" fill="none" transform="translate(-11 0)" opacity="0"/>
  <ellipse cx="204" cy="176" rx="12" ry="9" fill="${C.ink}" transform="rotate(30 204 176)"/></g>
  <path d="M218 152 q8 6 8 16 M224 140 q12 10 11 28" fill="none" stroke="${C.amber}" stroke-width="3" stroke-linecap="round" class="hh-lines"/>
  ${body()}${ear(false, 0)}${ear(true, 0)}${horn(false)}${horn(true)}${head()}
  ${eyeOpen(100)}${eyeOpen(140)}${cheeks}${smile}`, 'Capra salută');

const ask = svg(`
  ${body()}${ear(false, -22)}${ear(true, 4)}${horn(false)}${horn(true)}
  <g transform="rotate(-6 120 120)">${head()}${eyeOpen(100, 2)}${eyeOpen(140, 2)}${brows(7)}${oh.replace('rx="6" ry="7"', 'rx="4.5" ry="5"')}</g>
  <g class="hh-q"><circle cx="196" cy="48" r="24" fill="#fff" stroke="${C.line}" stroke-width="2.5"/><path d="M178 70 l-4 14 l16 -10Z" fill="#fff" stroke="${C.line}" stroke-width="2.5" stroke-linejoin="round"/><path d="M178 69 l12 -3" stroke="#fff" stroke-width="5"/>
  <text x="196" y="58" text-anchor="middle" font-family="ui-rounded,system-ui,sans-serif" font-weight="800" font-size="30" fill="${C.furDark}">?</text></g>`, 'Capra întreabă');

const sleep = svg(`
  ${body()}${ear(false, 28)}${ear(true, 28)}${horn(false)}${horn(true)}
  <g transform="rotate(8 120 150) translate(6 6)">${head()}${eyeClosed(100)}${eyeClosed(140)}${flat.replace(/<path d="M108 164[^>]*>/, `<path d="M110 166 q10 4 20 0" fill="none" stroke="${C.line}" stroke-width="2.6" stroke-linecap="round"/>`)}</g>
  <g font-family="ui-rounded,system-ui,sans-serif" font-weight="800" fill="${C.furDark}" class="hh-zzz"><text x="176" y="76" font-size="26">z</text><text x="194" y="52" font-size="32">Z</text><text x="206" y="108" font-size="20">z</text></g>`, 'Capra doarme');

const party = svg(`
  <g class="hh-confetti"><rect x="26" y="30" width="9" height="9" rx="2" fill="#e8736f" transform="rotate(20 30 34)"/><rect x="196" y="26" width="9" height="9" rx="2" fill="#4cc3a4" transform="rotate(-18 200 30)"/><circle cx="208" cy="84" r="5" fill="${C.amber}"/><circle cx="22" cy="92" r="5" fill="#6e8fe8"/><rect x="214" y="124" width="8" height="8" rx="2" fill="#e8736f" transform="rotate(35 218 128)"/><rect x="12" y="140" width="8" height="8" rx="2" fill="#4cc3a4" transform="rotate(-25 16 144)"/><path d="M46 14 q6 6 0 12 q-6 6 0 12" fill="none" stroke="#e4a63a" stroke-width="3" stroke-linecap="round"/><path d="M178 8 q6 6 0 12 q-6 6 0 12" fill="none" stroke="#6e8fe8" stroke-width="3" stroke-linecap="round"/></g>
  ${body()}${ear(false, -14)}${ear(true, -14)}${horn(false)}${horn(true)}${head()}
  ${eyeHappy(100)}${eyeHappy(140)}${cheeks}${grin}
  <g class="hh-hat"><path d="M120 -4 L98 52 L142 52Z" transform="translate(0 0)" fill="#e8736f" stroke="${C.line}" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M110 24 l24 0 M104 38 l32 0" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".85"/><circle cx="120" cy="-4" r="7" fill="${C.amber}" stroke="${C.line}" stroke-width="2"/></g>`, 'Capra sărbătorește', '0 -12 240 252');

const error = svg(`
  ${body()}${ear(false, 32)}${ear(true, 32)}${horn(false)}${horn(true)}
  <g class="hh-shake">${head()}${eyeDizzy(100)}${eyeDizzy(140)}${brows(-5)}${flat.replace('M108 164', 'M106 168').replace('q6 -3 12 0 t12 0', 'q7 -7 14 0 t14 0')}</g>
  <path d="M168 78 C176 90 176 100 168 106 C160 100 160 90 168 78Z" fill="#7cc7ef" stroke="${C.line}" stroke-width="2" class="hh-sweat"/>
  <g class="hh-bang"><path d="M32 40 l10 0 l-2 30 l-6 0Z" fill="#d94b4b" stroke="${C.line}" stroke-width="2" stroke-linejoin="round"/><circle cx="37" cy="82" r="5" fill="#d94b4b" stroke="${C.line}" stroke-width="2"/></g>`, 'Capra: eroare');

export const MASCOT = { wave, ask, sleep, party, error };

/** CSS pentru animațiile mascotei (inclus în pagina GUI). */
export const MASCOT_CSS = `
.hh-hoof{transform-origin:184px 236px;animation:hh-wave 1.2s ease-in-out infinite}
@keyframes hh-wave{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(14deg)}}
.hh-lines{animation:hh-fade 1.2s ease-in-out infinite}
@keyframes hh-fade{0%,100%{opacity:.2}50%{opacity:1}}
.hh-q{transform-origin:196px 48px;animation:hh-pop 1.6s ease-in-out infinite}
@keyframes hh-pop{0%,100%{transform:scale(1) rotate(-4deg)}50%{transform:scale(1.1) rotate(5deg)}}
.hh-zzz text{animation:hh-float 2.4s ease-in-out infinite}
.hh-zzz text:nth-child(2){animation-delay:.4s}.hh-zzz text:nth-child(3){animation-delay:.8s}
@keyframes hh-float{0%{opacity:0;transform:translateY(10px)}40%{opacity:1}100%{opacity:0;transform:translateY(-12px)}}
.hh-confetti{animation:hh-fall 2.2s ease-in-out infinite}
@keyframes hh-fall{0%,100%{transform:translateY(-3px)}50%{transform:translateY(5px)}}
.hh-hat{transform-origin:120px 52px;animation:hh-wobble 1.4s ease-in-out infinite}
@keyframes hh-wobble{0%,100%{transform:rotate(-4deg)}50%{transform:rotate(4deg)}}
.hh-shake{transform-origin:120px 160px;animation:hh-shake .5s ease-in-out infinite}
@keyframes hh-shake{0%,100%{transform:translateX(-1.5px)}50%{transform:translateX(1.5px)}}
.hh-sweat{animation:hh-drip 1.6s ease-in infinite}
@keyframes hh-drip{0%{transform:translateY(-6px);opacity:0}30%{opacity:1}100%{transform:translateY(14px);opacity:0}}
.hh-bang{animation:hh-pop 1s ease-in-out infinite;transform-origin:37px 60px}
.hh-eye{animation:hh-blink 5s infinite;transform-origin:center;transform-box:fill-box}
@keyframes hh-blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}
@media (prefers-reduced-motion:reduce){[class^=hh-],[class*=" hh-"],.hh-zzz text{animation:none!important}}
`;
