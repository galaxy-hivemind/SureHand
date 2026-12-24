// SureHand's own line icons, drawn on a 24 by 24 grid. Each is one SVG path,
// so there is no icon font or library to download.
const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const box = (x, y, w, h, r) => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}`
  + `a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

const PATHS = {
  // Tabs and actions
  profile: `${circle(12, 8, 4)}M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5`,
  add: `${circle(12, 12, 9)}M12 8v8M8 12h8`,
  next: 'M11 4l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM18.500 15l.9 2.100 2.100.9-2.100.9-.9 2.100-.9-2.100-2.100-.9 2.100-.9z',
  teach: `${circle(9, 8, 3.5)}M2.500 20c.9-3.500 3.4-5 6.500-5s5.600 1.500 6.500 5${circle(17, 9, 2.5)}M17.500 14.500c2.200.200 3.600 1.500 4 3.500`,
  jobs: `${box(3, 7.5, 18, 12.5, 2)}M9 7.500V5.500a1.500 1.500 0 0 1 1.500-1.500h3a1.500 1.500 0 0 1 1.500 1.500v2M3 13h18`,
  post: `${box(4, 4, 16, 16, 4)}M12 8v8M8 12h8`,
  lists: 'M11 6h9M11 12h9M11 18h9M4 6l1.500 1.500L8 5M4 12l1.500 1.500L8 11M4 18l1.500 1.500L8 17',
  lesson: 'M12 6.500C10 5 7 4.500 4 5v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500v13',
  approve: 'M12 3l7 2.800V11c0 4.500-3 8.200-7 10-4-1.800-7-5.500-7-10V5.800zM8.800 11.800l2.300 2.300 4.200-4.400',
  confirm: `${circle(12, 12, 9)}M8 12.500l2.700 2.700L16.200 9.500`,
  demo: `M4 7h9M19 7h1M4 17h1M11 17h9${circle(16, 7, 2.5)}${circle(8, 17, 2.5)}`,
  logout: 'M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15.500 8l4 4-4 4M19.500 12H9',
  mic: `${box(9, 3, 6, 11, 3)}M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M8.500 21h7`,
  stop: box(7, 7, 10, 10, 2),
  camera: `M4 8h3l1.800-2.500h6.400L17 8h3a1 1 0 0 1 1 1v9.500a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z${circle(12, 13.3, 3.5)}`,
  upload: 'M12 15V4.500M7.500 9L12 4.500 16.500 9M5 15v4a1.500 1.500 0 0 0 1.500 1.500h11A1.500 1.500 0 0 0 19 19v-4',
  keyboard: `${box(3, 6, 18, 12, 2)}M7 10h.01M10.300 10h.01M13.700 10h.01M17 10h.01M8 14h8`,
  volume: 'M4 9.500h3.500L12.500 5.500v13L7.500 14.500H4zM16 9a4.200 4.200 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11',
  arrow: 'M4.500 12h15M13.500 6l6 6-6 6',
  chevron: 'M9 6l6 6-6 6',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  x: 'M6.500 6.500l11 11M17.500 6.500l-11 11',
  eye: `M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z${circle(12, 12, 3)}`,
  circle: circle(12, 12, 7.5),
  clock: `${circle(12, 12, 9)}M12 7v5.500l3.500 2`,
  pin: `M12 21s-7-6-7-11.500a7 7 0 0 1 14 0C19 15 12 21 12 21z${circle(12, 9.5, 2.5)}`,
  calendar: `${box(4, 5, 16, 16, 3)}M4 10h16M8.500 3v4M15.500 3v4`,
  rupee: 'M7 5h10M7 9h10M7 5h3a4 4 0 0 1 0 8H7l7.500 6.500',
  star: 'M12 3.500l2.600 5.300 5.900.9-4.300 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800-4.300-4.100 5.900-.9z',
  alert: 'M12 4l9 16H3zM12 10v4.500M12 17.500h.01',
  info: `${circle(12, 12, 9)}M12 11v6M12 7.500h.01`,
  lock: `${box(5, 11, 14, 10, 2)}M8 11V7.500a4 4 0 0 1 8 0V11`,
  offline: 'M3 3l18 18M2 9a15 15 0 0 1 4.500-2.700M10.500 5A15 15 0 0 1 22 9M5.500 12.800a10 10 0 0 1 4-2.200M14.500 10.600a10 10 0 0 1 4 2.200M9 16.200a5 5 0 0 1 6 0M12 19.800h.01',
  refresh: 'M19.500 12a7.500 7.500 0 1 1-2.200-5.300M19.500 3.500V8H15',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500a2 2 0 0 0 4 0',
  medal: `${circle(12, 14.5, 6)}M9 9L6 3h4l2 4 2-4h4l-3 6M10 14.500l1.500 1.500 2.800-3`,
  home: 'M4 11l8-7 8 7M6 9.500V20h12V9.500M10 20v-5h4v5',
  wrench: 'M14.500 4.500a5 5 0 0 0-4.600 6.900L4.500 16.800a1.900 1.900 0 0 0 2.700 2.700l5.400-5.400a5 5 0 0 0 6.6-6.300L16 11l-3-3 3.2-3.200a5 5 0 0 0-1.700-.3z',
  chart: 'M4 20h16M7 20v-7M12 20V5M17 20v-10',
  sun: `${circle(12, 12, 4)}M12 2.500V5M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300L7 7M17 17l1.700 1.700M5.300 18.700L7 17M17 7l1.700-1.700`,
  snow: 'M12 3v18M4.200 7.500l15.6 9M19.800 7.500l-15.6 9M9.500 4.500L12 7l2.500-2.500M9.500 19.500L12 17l2.500 2.500',
  // Appliances
  ac: `${box(2, 4, 20, 9, 2.5)}M5 10h14M7 16.500c0 1.200-.8 1.800-1 3M12 16.500v3.5M17 16.500c0 1.200.8 1.800 1 3`,
  geyser: `${box(6, 2, 12, 15, 5)}${circle(12, 7.5, 2.2)}M9.500 13h5M9.500 17v5M14.500 17v5`,
  washer: `${box(4, 3, 16, 18, 2.5)}${circle(12, 14, 4.5)}M7.500 6.500h.01M10.500 6.500h.01M9.500 14.300c.9-.9 1.700-.9 2.5 0s1.600.9 2.5 0`,
  purifier: `${box(5, 2.5, 14, 11, 3)}M9 6.500h6M12 13.500v2.200M12 17.200c1.1 1.4 1.7 2.300 1.7 3a1.700 1.700 0 0 1-3.4 0c0-.7.6-1.600 1.7-3z`,
  fridge: `${box(6, 2, 12, 20, 2.5)}M6 10h12M9 5.500v2M9 13v3.500`,
};

const NS = 'http://www.w3.org/2000/svg';

// Decorative unless given a label.
export function icon(name, label) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon icon-${name}`);
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', PATHS[name] ?? PATHS.circle);
  svg.append(path);
  return svg;
}

const APPLIANCES = {
  ac: 'ac', geyser: 'geyser', washing_machine: 'washer', water_purifier: 'purifier', refrigerator: 'fridge',
  AC: 'ac', Geyser: 'geyser', 'Washing machine': 'washer', 'Water purifier': 'purifier', Refrigerator: 'fridge',
};
// The picture for a trade, given its id or its name.
export const applianceName = (trade) => APPLIANCES[trade] ?? 'wrench';
export const appliance = (trade, label) => icon(applianceName(trade), label);
