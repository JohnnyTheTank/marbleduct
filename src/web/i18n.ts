export type Language = 'en' | 'de';

const en = {
  about: 'How it works',
  sound: 'Sound',
  language: 'Deutsch',
  word: 'Your word',
  drop: 'Drop a marble',
  rain: 'Let it rain',
  ride: 'Ride along',
  pause: 'Pause',
  resume: 'Resume',
  stop: 'Stop',
  restart: 'Restart',
  newRun: 'New run',
  size: 'Size',
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  marble: 'Marble',
  download: 'Download 3MF',
  picture: 'Save picture',
  noPicture: 'The picture could not be saved.',
  workshop: 'Colours and parts',
  colours: 'Colours',
  count: 'Number of colours',
  shelf: 'All colours of PLA Basic',
  scheme: 'Shared out',
  scheme_kind: 'by kind of part',
  scheme_section: 'in turn along the track',
  scheme_word: 'as the word decides',
  reset: 'Back to the colours of the word',
  parts: 'Parts',
  partsHint: 'Click a part of the run to find it here.',
  zone_finish: 'Finish',
  zone_track: 'Track',
  zone_switch: 'Switch',
  zone_helix: 'Spiral',
  zone_funnel: 'Funnel',
  flipper: 'Flipper',
  letters: 'Letters',
  close: 'Close',
  planning: 'Planning the track',
  building: 'Building {length} m of track',
  testing: 'Test {n} of {of}: {name}',
  test_standard: 'a marble as planned',
  test_offcentre: 'dropped off-centre',
  test_rough: 'rough plastic',
  test_slippery: 'slippery plastic',
  test_bouncy: 'a bouncy marble',
  test_small: 'a marble that is too small',
  test_large: 'a marble that is too large',
  test_pair: 'two at the same time',
  rejected: 'This plan did not pass. Planning another run',
  saved: 'Saved. It prints without supports.',
  savedFlipper:
    'Saved. The small loose part is the flipper: put it on the pin where the track parts, tongue uphill.',
  savedPiece:
    'Saved. The flipper has to turn on its pin by its own weight when you tilt the piece.',
  testPiece: 'Save the test piece',
  testPieceHint:
    'Not sure about your printer? Print the switch on its own first. It shows whether the flipper turns freely and whether your marbles fit.',
  ready:
    '{length}\u00a0m of track, {size}\u00a0mm, about {grams}\u00a0g and {hours}\u00a0h to print. All {marbles} test marbles arrived, the first after {time}\u00a0s.',
  missing: 'The font lacks {letters}, so the sign goes without.',
  broken: 'Something did not load. Check your connection and reload the page.',
  failed: 'No run found for this word. Try another one or a larger size.',
  noWebgl: 'This browser cannot draw the run: it needs WebGL 2.',
  aboutTitle: 'A word, a run, a print',
  aboutText: [
    'Your word is the seed. It decides every curve, spiral, funnel and step, so the same word always grows the same run, on every computer.',
    'The planner starts at the finish and builds the track upwards, piece by piece. When it paints itself into a corner, it takes pieces back and tries again.',
    'Larger runs have a switch: a small flipper on a pin sends the marbles left and right in turn. Every marble sets it for the next one.',
    'The whole run is one watertight solid. No surface leans out further than a printer can handle and every crossing is an arch, so it prints without supports.',
    'Before you see it finished, nine test marbles have rolled through the exact shape in the file: off-centre, on rough and slippery plastic, bouncy, too small, too large, and two at the same time. If one of them gets lost, the run is thrown away.',
    'Print it with 0.2 mm layers, two walls and 15 % infill. Weight and time on the page are for these settings on a fast printer like the Bambu Lab A1. Small fits a 180 mm bed, the other two need 256 mm. Then drop a glass marble into the hopper.',
  ],
};

const de: typeof en = {
  about: 'So geht’s',
  sound: 'Ton',
  language: 'English',
  word: 'Dein Wort',
  drop: 'Murmel einwerfen',
  rain: 'Murmelregen',
  ride: 'Mitfahren',
  pause: 'Pause',
  resume: 'Weiter',
  stop: 'Stopp',
  restart: 'Neustart',
  newRun: 'Neue Bahn',
  size: 'Größe',
  small: 'Klein',
  medium: 'Mittel',
  large: 'Groß',
  marble: 'Murmel',
  download: '3MF laden',
  picture: 'Bild speichern',
  noPicture: 'Das Bild ließ sich nicht speichern.',
  workshop: 'Farben und Teile',
  colours: 'Farben',
  count: 'Anzahl der Farben',
  shelf: 'Alle Farben von PLA Basic',
  scheme: 'Verteilt',
  scheme_kind: 'nach Bauteil',
  scheme_section: 'reihum entlang der Strecke',
  scheme_word: 'wie das Wort es will',
  reset: 'Zurück zu den Farben des Wortes',
  parts: 'Teile',
  partsHint: 'Klick ein Teil der Bahn an, um es hier zu finden.',
  zone_finish: 'Ziel',
  zone_track: 'Strecke',
  zone_switch: 'Weiche',
  zone_helix: 'Spirale',
  zone_funnel: 'Trichter',
  flipper: 'Weichenhebel',
  letters: 'Buchstaben',
  close: 'Schließen',
  planning: 'Plane die Strecke',
  building: 'Baue {length} m Strecke',
  testing: 'Test {n} von {of}: {name}',
  test_standard: 'eine Murmel nach Plan',
  test_offcentre: 'schräg eingeworfen',
  test_rough: 'rauer Kunststoff',
  test_slippery: 'glatter Kunststoff',
  test_bouncy: 'eine federnde Murmel',
  test_small: 'eine zu kleine Murmel',
  test_large: 'eine zu große Murmel',
  test_pair: 'zwei auf einmal',
  rejected: 'Dieser Plan hat nicht bestanden. Plane eine neue Bahn',
  saved: 'Gespeichert. Die Bahn druckt ohne Stützen.',
  savedFlipper:
    'Gespeichert. Das kleine lose Teil ist der Weichenhebel: Steck ihn auf den Stift an der Gabelung, Zunge bergauf.',
  savedPiece:
    'Gespeichert. Wenn du das Teil kippst, muss sich der Hebel auf dem Stift von selbst drehen.',
  testPiece: 'Teststück speichern',
  testPieceHint:
    'Unsicher, ob dein Drucker das schafft? Drucke zuerst nur die Weiche. Daran siehst du, ob der Hebel frei dreht und ob deine Murmeln passen.',
  ready:
    '{length}\u00a0m Strecke, {size}\u00a0mm, rund {grams}\u00a0g und {hours}\u00a0h Druck. Alle {marbles} Testmurmeln kamen an, die erste nach {time}\u00a0s.',
  missing: 'Diese Zeichen fehlen der Schrift und damit dem Schild: {letters}',
  broken: 'Etwas wurde nicht geladen. Prüfe die Verbindung und lade die Seite neu.',
  failed: 'Für dieses Wort fand sich keine Bahn. Nimm ein anderes oder eine größere Größe.',
  noWebgl: 'Dieser Browser kann die Bahn nicht zeichnen: Er braucht WebGL 2.',
  aboutTitle: 'Ein Wort, eine Bahn, ein Druck',
  aboutText: [
    'Dein Wort ist der Startwert. Es bestimmt jede Kurve, jede Spirale, jeden Trichter und jede Stufe. Dasselbe Wort ergibt deshalb immer dieselbe Bahn, auf jedem Rechner.',
    'Geplant wird vom Ziel aus nach oben, Stück für Stück. Steckt die Planung fest, nimmt sie Teile zurück und versucht es anders.',
    'Größere Bahnen haben eine Weiche: Ein kleiner Hebel auf einem Stift schickt die Murmeln abwechselnd nach links und rechts. Jede Murmel stellt ihn für die nächste um.',
    'Die ganze Bahn ist ein einziger geschlossener Körper. Keine Fläche hängt weiter über, als ein Drucker schafft, und jede Kreuzung ist ein Bogen. So druckt sie ohne Stützen.',
    'Bevor du sie fertig siehst, sind neun Testmurmeln durch genau die Form in der Datei gerollt: schräg eingeworfen, auf rauem und glattem Kunststoff, federnd, zu klein, zu groß und zwei auf einmal. Geht eine verloren, wird die Bahn verworfen.',
    'Drucke mit 0,2 mm Schichten, zwei Wänden und 15 % Füllung. Gewicht und Zeit auf der Seite gelten dafür und für einen schnellen Drucker wie den Bambu Lab A1. Klein passt auf ein 180-mm-Bett, die anderen beiden brauchen 256 mm. Dann wirf eine Glasmurmel in den Trichter.',
  ],
};

export const STRINGS = { en, de };
export type Key = Exclude<keyof typeof en, 'aboutText'>;

let current: Language = globalThis.navigator?.language?.toLowerCase().startsWith('de')
  ? 'de'
  : 'en';
try {
  const saved = localStorage.getItem('language');
  if (saved === 'en' || saved === 'de') current = saved;
} catch {
  // Storage can be blocked; the browser language is good enough.
}

export const language = (): Language => current;

export function setLanguage(next: Language): void {
  current = next;
  try {
    localStorage.setItem('language', next);
  } catch {
    // Not remembered, nothing lost.
  }
}

export function t(key: Key, values: Record<string, string | number> = {}): string {
  return STRINGS[current][key].replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
}

export const aboutText = (): string[] => STRINGS[current].aboutText;

export const decimal = (x: number, digits: number): string =>
  x.toLocaleString(current, { minimumFractionDigits: digits, maximumFractionDigits: digits });
