// SureHand's own drawings, in the manner of painted shop signs. They are inline
// SVG, so nothing extra is downloaded and their colours follow the theme.
import { t } from './common.js';
import { applianceName } from './icons.js';

const DROP = 'c2.600 3.200 3.800 5 3.800 6.800a3.800 3.800 0 0 1-7.600 0c0-1.800 1.200-3.600 3.800-6.800z';
const origin = (x, y) => `style="transform-box:view-box;transform-origin:${x}px ${y}px"`;

const DRAWINGS = {
  ac: `
    <rect class="l body" x="5" y="12" width="86" height="40" rx="12"/>
    <path class="trade" d="M6.600 37h82.800v5a8.400 8.400 0 0 1-8.400 8.400H15A8.400 8.400 0 0 1 6.600 42z"/>
    <path class="l none" d="M5 37h86"/>
    <rect class="ink" x="18" y="41.500" width="60" height="4.500" rx="2.250"/>
    <circle class="l pop lamp" cx="77" cy="24" r="4.500"/>
    <path class="glint" d="M14 21h26"/>
    <g class="air">
      <path d="M26 60q-6 7 0 13t0 13"/><path d="M48 60q-6 8 0 15t0 15"/><path d="M70 60q6 7 0 13t0 13"/>
    </g>`,
  geyser: `
    <path class="pipe" d="M37 74v12M59 74v12"/>
    <rect class="l trade" x="31" y="84" width="12" height="8" rx="2.500"/>
    <rect class="l water" x="53" y="84" width="12" height="8" rx="2.500"/>
    <path class="pipe" d="M74 61h9v7"/>
    <rect class="l body" x="21" y="4" width="54" height="72" rx="17"/>
    <rect class="trade" x="22.600" y="30" width="50.800" height="21"/>
    <path class="l none" d="M21 30h54M21 51h54"/>
    <circle class="l body" cx="48" cy="40.500" r="12"/>
    <path class="l none needle" d="M48 40.500l6-6" ${origin(48, 40.5)}/>
    <circle class="l pop lamp" cx="48" cy="63" r="4.500"/>
    <path class="glint" d="M29 18q2-8 11-9"/>
    <g class="steam"><path d="M83 36q7-5 1-11t3-11"/><path d="M13 36q-7-5-1-11t-3-11"/></g>
    <path class="l water drip" d="M83 70${DROP}"/>`,
  washer: `
    <rect class="l body" x="13" y="6" width="70" height="84" rx="13"/>
    <path class="l none" d="M13 28h70"/>
    <circle class="l trade" cx="26" cy="17" r="5"/><circle class="l pop" cx="40" cy="17" r="5"/>
    <rect class="l soft" x="53" y="13" width="22" height="8" rx="4"/>
    <circle class="l trade" cx="48" cy="59" r="25"/><circle class="l water" cx="48" cy="59" r="17"/>
    <g class="drum" ${origin(48, 59)}>
      <path class="pop" d="M37 55c4-8 14-6 13 1s-11 9-13-1z"/>
      <path class="trade" d="M50 66c4-6 13-2 9 3s-12 3-9-3z"/>
      <circle class="body" cx="57" cy="50" r="4"/>
    </g>
    <path class="glint" d="M36 51q3-8 11-9"/>
    <g class="bubbles"><circle class="l water" cx="86" cy="62" r="5"/><circle class="l water" cx="90" cy="46" r="3"/></g>`,
  purifier: `
    <rect class="l body" x="19" y="4" width="58" height="61" rx="13"/>
    <rect class="l soft" x="27" y="12" width="42" height="31" rx="9"/>
    <path class="water wave" d="M28.500 28q10-6 19.500 0t19.500 0v8a6 6 0 0 1-6 6h-27a6 6 0 0 1-6-6z"/>
    <circle class="l pop" cx="48" cy="54" r="5"/>
    <path class="l none" d="M48 65v4"/>
    <path class="l water drip" d="M48 69${DROP}"/>
    <path class="l body" d="M34 79h28l-3.500 13a3 3 0 0 1-2.900 2.200H40.400a3 3 0 0 1-2.900-2.200z"/>
    <path class="water" d="M39.500 85h17l-1.800 6.600H41.300z"/>`,
  fridge: `
    <path class="l none" d="M32 90v4M64 90v4"/>
    <rect class="l trade" x="21" y="3" width="54" height="88" rx="13"/>
    <path class="l none" d="M21 36h54"/>
    <rect class="l body" x="29" y="12" width="7" height="17" rx="3.500"/>
    <rect class="l body" x="29" y="43" width="7" height="23" rx="3.500"/>
    <path class="l pop" d="M51 48l15 2-1.800 12-15-2z"/>
    <path class="frost spark" d="M57 10v18M48 19h18M50.600 12.600l12.800 12.800M63.400 12.600L50.600 25.400" ${origin(57, 19)}/>
    <path class="glint" d="M67 70v10"/>`,
};

const fromMarkup = (markup) => {
  // Only fixed markup from this file goes in; words are added as text below.
  const holder = document.createElement('div');
  holder.innerHTML = markup;
  return holder.firstElementChild;
};

// `live` drawings move: air blows, the drum turns, a drop falls.
export function applianceArt(trade, live = false) {
  const name = DRAWINGS[applianceName(trade)] ? applianceName(trade) : 'ac';
  return fromMarkup(`<svg class="art art-${name}${live ? ' live' : ''}" viewBox="0 0 96 96" aria-hidden="true">${DRAWINGS[name]}</svg>`);
}

// The class that gives a block its appliance's colour.
export const tradeClass = (trade) => `t-${applianceName(trade)}`;

// A round rubber stamp with one word across it.
let stamps = 0;
export function stamp(word, tone = '') {
  const id = `stamp-${++stamps}`;
  const svg = fromMarkup(`<svg class="stamp ${tone}" viewBox="0 0 200 200" aria-hidden="true">
    <circle class="outer" cx="100" cy="100" r="92"/><circle class="inner" cx="100" cy="100" r="78"/>
    <path id="${id}" d="M37 100a63 63 0 0 1 126 0" fill="none"/>
    <text class="around"><textPath href="#${id}" startOffset="50%"></textPath></text>
    <text class="around" x="100" y="163">★ ★ ★</text>
    <rect class="band" x="7" y="74" width="186" height="52" rx="11"/>
    <text class="word" x="100" y="113"></text>
  </svg>`);
  svg.querySelector('textPath').textContent = t('app.name');
  const text = svg.querySelector('.word');
  text.textContent = word;
  if (word.length > 6) {
    text.setAttribute('textLength', '164');
    text.setAttribute('lengthAdjust', 'spacingAndGlyphs');
  }
  return svg;
}
