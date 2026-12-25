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
  downloadAll: 'Download all prints',
  github: 'Marbleduct on GitHub',
  stars: '{n} stars',
  view: 'View',
  view_whole: 'Whole',
  view_apart: 'Apart',
  view_beds: 'Print beds',
  view_build: 'Assembly',
  far: 'Distance between the parts',
  stepOf: 'Step {n} of {of}',
  before: 'Back',
  after: 'Next',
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
  stripes: 'Stripes',
  stripesHint: 'From bottom to top, in the order of the colours.',
  stripe: '{name} from',
  even: 'Make them equal',
  tab_colours: 'Colours',
  tab_print: 'Print',
  tab_files: 'Files',
  mode: 'How it is printed',
  mode_parts: 'In parts, one colour after the other',
  mode_parts_text: 'Every print needs a single spool. Then you put the parts together.',
  mode_stripes: 'In one piece, with stripes of colour',
  mode_stripes_text:
    'The colour changes with the height. Without an AMS, one pause for each stripe.',
  mode_mixed: 'In one piece, every part in its colour',
  mode_mixed_text: 'Needs an AMS and a lot of patience.',
  onePrint: '1 print',
  prints: '{n} prints',
  cost: '{prints}, {grams}\u00a0g, {hours}\u00a0h',
  oneSwap: '1 colour change',
  swaps: '{n} colour changes',
  bed: 'Print bed',
  bed_180: '180 mm, like the A1 mini',
  bed_256: '256 mm, like A1, P1 and X1',
  bed_own: 'Another size',
  bedSize: 'Width of the bed in mm',
  ams: 'An AMS changes the colours',
  base: 'Stand it on a base plate',
  divide: 'Take parts of one colour apart as well',
  edge: 'Soft edges',
  sharp: 'sharp',
  gap: 'Clearance between the parts',
  gapHint:
    'Too tight? More clearance. It wobbles? Less. The test piece shows it in an hour and a half.',
  files: 'Prints',
  filesHint: 'The archive comes with instructions for putting it together.',
  zip: 'Download everything as ZIP',
  file: 'Download 3MF',
  fileOf: 'Download print {n}',
  tooLarge: 'Larger than the print bed. Choose a larger bed or a smaller run.',
  waiting: 'Rolling marbles through the new parts',
  stuck:
    'A marble got stuck with these settings. Try other colours, less clearance or softer edges.',
  byHand:
    'The file prints from one spool. Add a pause in the slicer before each of these layers and put in the next one:',
  layer: 'Layer {n}, {z}\u00a0mm: {name}',
  order: 'The filaments in the file, in this order:',
  flipper: 'Flipper',
  letters: 'Letters',
  plate: 'Base plate',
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
  savedAll:
    'Saved. Start with the instructions in the archive; everything prints without supports.',
  savedFlipper:
    'Saved. The small loose part is the flipper: put it on the pin where the track parts, tongue uphill.',
  savedPiece:
    'Saved. The two halves should slide together by hand, and the flipper has to turn by its own weight.',
  testPiece: 'Save the test piece',
  testPieceHint:
    'Not sure about your printer? Print the test piece first: two bits of track with a joint and a switch. It shows whether the parts fit, the flipper turns and your marbles roll.',
  ready:
    '{length}\u00a0m of track, {size}\u00a0mm. {prints}, about {grams}\u00a0g and {hours}\u00a0h. All {marbles} test marbles arrived, the first after {time}\u00a0s.',
  missing: 'The font lacks {letters}, so the sign goes without.',
  broken: 'Something did not load. Check your connection and reload the page.',
  failed: 'No run found for this word. Try another one or a larger size.',
  noWebgl: 'This browser cannot draw the run: it needs WebGL 2.',
  aboutTitle: 'A word, a run, a print',
  aboutText: [
    'Your word is the seed. It decides every curve, spiral, funnel and step, so the same word always grows the same run, on every computer.',
    'The planner starts at the finish and builds the track upwards, piece by piece. When it paints itself into a corner, it takes pieces back and tries again.',
    'Larger runs have a switch: a small flipper on a pin sends the marbles left and right in turn. Every marble sets it for the next one.',
    'Then it is cut into parts, one print for each colour, so a single spool at a time is enough. Every part stands on its own feet, goes on from above and holds the next one between two guides. No surface leans out further than a printer can handle and every crossing is an arch, so nothing needs supports.',
    'Before you see it finished, nine test marbles have rolled through the exact shapes in the files, joints included: off-centre, on rough and slippery plastic, bouncy, too small, too large, and two at the same time. If one of them gets lost, the run is thrown away.',
    'Print it with 0.2 mm layers, two walls and 15 % infill. Weight and time on the page are for these settings on a fast printer like the Bambu Lab A1. In parts, small and many medium runs fit a 180 mm bed. Then drop a glass marble into the hopper.',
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
  downloadAll: 'Alle Drucke laden',
  github: 'Marbleduct auf GitHub',
  stars: '{n} Sterne',
  view: 'Ansicht',
  view_whole: 'Ganz',
  view_apart: 'Zerlegt',
  view_beds: 'Druckbetten',
  view_build: 'Aufbau',
  far: 'Abstand zwischen den Teilen',
  stepOf: 'Schritt {n} von {of}',
  before: 'Zurück',
  after: 'Weiter',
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
  stripes: 'Streifen',
  stripesHint: 'Von unten nach oben, in der Reihenfolge der Farben.',
  stripe: '{name} ab',
  even: 'Gleich hoch machen',
  tab_colours: 'Farben',
  tab_print: 'Druck',
  tab_files: 'Dateien',
  mode: 'So wird gedruckt',
  mode_parts: 'In Teilen, eine Farbe nach der anderen',
  mode_parts_text: 'Jeder Druck braucht nur eine Spule. Danach steckst du die Teile zusammen.',
  mode_stripes: 'In einem Stück, mit Farbstreifen',
  mode_stripes_text:
    'Die Farbe wechselt mit der Höhe. Ohne AMS brauchst du eine Pause je Streifen.',
  mode_mixed: 'In einem Stück, jedes Teil in seiner Farbe',
  mode_mixed_text: 'Braucht ein AMS und viel Geduld.',
  onePrint: '1 Druck',
  prints: '{n} Drucke',
  cost: '{prints}, {grams}\u00a0g, {hours}\u00a0h',
  oneSwap: '1 Farbwechsel',
  swaps: '{n} Farbwechsel',
  bed: 'Druckbett',
  bed_180: '180 mm, wie A1 mini',
  bed_256: '256 mm, wie A1, P1 und X1',
  bed_own: 'Anderes Maß',
  bedSize: 'Breite des Betts in mm',
  ams: 'Ein AMS wechselt die Farben',
  base: 'Auf eine Grundplatte stellen',
  divide: 'Auch Teile gleicher Farbe trennen',
  edge: 'Weiche Kanten',
  sharp: 'scharf',
  gap: 'Spiel zwischen den Teilen',
  gapHint:
    'Klemmt es? Mehr Spiel. Wackelt es? Weniger. Das Teststück zeigt es dir in anderthalb Stunden.',
  files: 'Drucke',
  filesHint: 'Im Archiv liegt auch eine Anleitung zum Zusammenbauen.',
  zip: 'Alles als ZIP laden',
  file: '3MF laden',
  fileOf: 'Druck {n} laden',
  tooLarge: 'Größer als das Druckbett. Nimm ein größeres Bett oder eine kleinere Bahn.',
  waiting: 'Lasse Murmeln durch die neuen Teile rollen',
  stuck:
    'Mit diesen Einstellungen bleibt eine Murmel hängen. Nimm andere Farben, weniger Spiel oder weichere Kanten.',
  byHand:
    'Die Datei druckt von einer Spule. Setz im Slicer vor jede dieser Schichten eine Pause und leg dann die nächste ein:',
  layer: 'Schicht {n}, {z}\u00a0mm: {name}',
  order: 'Die Filamente in der Datei, in dieser Reihenfolge:',
  flipper: 'Weichenhebel',
  letters: 'Buchstaben',
  plate: 'Grundplatte',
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
  savedAll: 'Gespeichert. Fang mit der Anleitung im Archiv an. Alles druckt ohne Stützen.',
  savedFlipper:
    'Gespeichert. Das kleine lose Teil ist der Weichenhebel: Steck ihn auf den Stift an der Gabelung, Zunge bergauf.',
  savedPiece:
    'Gespeichert. Die beiden Hälften sollten sich von Hand zusammenschieben lassen, und der Hebel muss durch sein eigenes Gewicht schwenken.',
  testPiece: 'Teststück speichern',
  testPieceHint:
    'Unsicher, ob dein Drucker das schafft? Drucke zuerst das Teststück: zwei Stücke Strecke mit einer Verbindung und einer Weiche. Daran siehst du, ob die Teile passen, der Hebel schwenkt und deine Murmeln rollen.',
  ready:
    '{length}\u00a0m Strecke, {size}\u00a0mm. {prints}, rund {grams}\u00a0g und {hours}\u00a0h. Alle {marbles} Testmurmeln kamen an, die erste nach {time}\u00a0s.',
  missing: 'Diese Zeichen fehlen der Schrift und damit dem Schild: {letters}',
  broken: 'Etwas wurde nicht geladen. Prüfe die Verbindung und lade die Seite neu.',
  failed: 'Für dieses Wort fand sich keine Bahn. Nimm ein anderes oder eine größere Größe.',
  noWebgl: 'Dieser Browser kann die Bahn nicht zeichnen: Er braucht WebGL 2.',
  aboutTitle: 'Ein Wort, eine Bahn, ein Druck',
  aboutText: [
    'Dein Wort ist der Startwert. Es bestimmt jede Kurve, jede Spirale, jeden Trichter und jede Stufe. Dasselbe Wort ergibt deshalb immer dieselbe Bahn, auf jedem Rechner.',
    'Geplant wird vom Ziel aus nach oben, Stück für Stück. Steckt die Planung fest, nimmt sie Teile zurück und versucht es anders.',
    'Größere Bahnen haben eine Weiche: Ein kleiner Hebel auf einem Stift schickt die Murmeln abwechselnd nach links und rechts. Jede Murmel stellt ihn für die nächste um.',
    'Dann wird sie zerlegt, ein Druck für jede Farbe. So reicht immer eine einzige Spule. Jedes Teil steht auf eigenen Füßen, kommt von oben an seinen Platz und hält das nächste zwischen zwei Führungen. Keine Fläche hängt weiter über, als ein Drucker schafft, und jede Kreuzung ist ein Bogen. Stützen braucht also nichts davon.',
    'Bevor du sie fertig siehst, sind neun Testmurmeln durch genau die Formen in den Dateien gerollt, über alle Fugen hinweg: schräg eingeworfen, auf rauem und glattem Kunststoff, federnd, zu klein, zu groß und zwei auf einmal. Geht eine verloren, wird die Bahn verworfen.',
    'Drucke mit 0,2 mm Schichten, zwei Wänden und 15 % Füllung. Gewicht und Zeit auf der Seite gelten dafür und für einen schnellen Drucker wie den Bambu Lab A1. In Teilen passen kleine und viele mittlere Bahnen auf ein 180-mm-Bett. Dann wirf eine Glasmurmel in den Trichter.',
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
