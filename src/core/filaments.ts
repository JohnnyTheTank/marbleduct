/**
 * The colours of Bambu Lab PLA Basic with their order numbers, from the table that Bambu Studio 2.9.2
 * brings along. Its eight gradient spools are left out: their colour wanders during the print.
 */
export interface Filament {
  code: string;
  /** #RRGGBB */
  hex: string;
  en: string;
  de: string;
}

/** Without a hue first, then around the colour wheel. */
export const FILAMENTS: readonly Filament[] = [
  { code: '10100', hex: '#FFFFFF', en: 'Jade White', de: 'Jade-Weiß' },
  { code: '10104', hex: '#D1D3D5', en: 'Light Gray', de: 'Hellgrau' },
  { code: '10102', hex: '#A6A9AA', en: 'Silver', de: 'Silber' },
  { code: '10103', hex: '#8E9089', en: 'Gray', de: 'Grau' },
  { code: '10105', hex: '#545454', en: 'Dark Gray', de: 'Dunkelgrau' },
  { code: '10101', hex: '#000000', en: 'Black', de: 'Schwarz' },
  { code: '10204', hex: '#F5547C', en: 'Hot Pink', de: 'Heißes Pink' },
  { code: '10203', hex: '#F55A74', en: 'Pink', de: 'Pink' },
  { code: '10205', hex: '#9D2235', en: 'Maroon Red', de: 'Kastanienrot' },
  { code: '10200', hex: '#C12E1F', en: 'Red', de: 'Rot' },
  { code: '10800', hex: '#9D432C', en: 'Brown', de: 'Braun' },
  { code: '10201', hex: '#F7E6DE', en: 'Beige', de: 'Beige' },
  { code: '10300', hex: '#FF6A13', en: 'Orange', de: 'Orange' },
  { code: '10802', hex: '#6F5034', en: 'Cocoa Brown', de: 'Kakaobraun' },
  { code: '10301', hex: '#FF9016', en: 'Pumpkin Orange', de: 'Kürbis-Orange' },
  { code: '10401', hex: '#E4BD68', en: 'Gold', de: 'Gold' },
  { code: '10402', hex: '#FEC600', en: 'Sunflower Yellow', de: 'Sonnenblumen-Gelb' },
  { code: '10801', hex: '#847D48', en: 'Bronze', de: 'Bronze' },
  { code: '10400', hex: '#F4EE2A', en: 'Yellow', de: 'Gelb' },
  { code: '10503', hex: '#BECF00', en: 'Bright Green', de: 'Hellgrün' },
  { code: '10502', hex: '#3F8E43', en: 'Mistletoe Green', de: 'Mistelzweig-Grün' },
  { code: '10501', hex: '#00AE42', en: 'Bambu Green', de: 'Bambusgrün' },
  { code: '10605', hex: '#00B1B7', en: 'Turquoise', de: 'Türkis' },
  { code: '10603', hex: '#0086D6', en: 'Cyan', de: 'Cyan' },
  { code: '10604', hex: '#0056B8', en: 'Cobalt Blue', de: 'Kobaltblau' },
  { code: '10602', hex: '#5B6579', en: 'Blue Gray', de: 'Blau-Grau' },
  { code: '10601', hex: '#0A2989', en: 'Blue', de: 'Blau' },
  { code: '10700', hex: '#5E43B7', en: 'Purple', de: 'Lila' },
  { code: '10701', hex: '#482960', en: 'Indigo Purple', de: 'Indigo-Violett' },
  { code: '10202', hex: '#EC008C', en: 'Magenta', de: 'Magenta' },
];

const BY_CODE = new Map(FILAMENTS.map((f) => [f.code, f]));

export const isFilament = (code: string): boolean => BY_CODE.has(code);

export function filament(code: string): Filament {
  const found = BY_CODE.get(code);
  if (!found) throw new Error(`There is no PLA Basic with the number ${code}.`);
  return found;
}

/** Brightness as the eye sees it, 0 to 1. */
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
