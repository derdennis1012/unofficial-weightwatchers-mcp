// Brand mark and colours, shared by the site build and the raster renders. The mark is the one in
// assets/brand/mark.svg: three rising bars (a day filling up) and a dot.
export const COLORS = {
  blue: '#1F5AD1',
  deep: '#0C1E3A',
  paper: '#F5F7FA',
  bar: '#F2F6FC',
  dot: '#FF9A62',
  ink: '#0A1628',
};

export const markInner = ({ bg = COLORS.blue, bar = COLORS.bar, dot = COLORS.dot } = {}) =>
  `<rect width="32" height="32" rx="6" fill="${bg}"/><rect x="6" y="17" width="5" height="9" rx="1" fill="${bar}"/><rect x="13.5" y="12" width="5" height="14" rx="1" fill="${bar}"/><rect x="21" y="6" width="5" height="20" rx="1" fill="${bar}"/><circle cx="8.5" cy="10" r="2.6" fill="${dot}"/>`;

export const markSvg = (o) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">${markInner(o)}</svg>`;
