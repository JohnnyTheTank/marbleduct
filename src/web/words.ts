import type { Language } from './i18n.ts';
import { paletteFor } from './palettes.ts';

const WORDS: Record<Language, string> = {
  en: 'aqueduct cascade gravity momentum ricochet tumble spiral waterfall pinball rollercoaster kaleidoscope playground treehouse lighthouse bubblegum lemonade popcorn marmalade honeycomb hopscotch somersault yo-yo carousel hiccup thunder comet moonlight orbit jellyfish hedgehog penguin platypus Galileo Newton Archimedes Leonardo Segovia Trevi Valencia Kyoto',
  de: 'Aquädukt Kaskade Schwerkraft Murmel Kugelblitz Purzelbaum Wasserfall Achterbahn Kreisel Karussell Spielplatz Baumhaus Leuchtturm Limonade Pusteblume Schnickschnack Firlefanz Wackelpudding Zuckerwatte Honigwabe Kuddelmuddel Papperlapapp Remmidemmi Donnerwetter Komet Mondschein Sternschnuppe Qualle Igel Pinguin Schnabeltier Galileo Newton Archimedes Leonardo Segovia Trevi Valencia Kyoto',
};

/** Draws a word that also brings other colours than the ones on the page. */
export function surprise(language: Language, current: string): string {
  const { ground } = paletteFor(current);
  const fresh = WORDS[language].split(' ').filter((w) => paletteFor(w).ground !== ground);
  return fresh[Math.floor(Math.random() * fresh.length)];
}
