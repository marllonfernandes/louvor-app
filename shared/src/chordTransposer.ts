export const CHROMATIC_SCALE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FLAT_SCALE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export const ALL_KEYS = [
  'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B',
  'Cm', 'C#m', 'Dbm', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gbm', 'Gm', 'G#m', 'Abm', 'Am', 'A#m', 'Bbm', 'Bm',
];

export function transposeKey(key: string, semitones: number): string {
  if (!key || semitones === 0) return key;
  const isMinor = key.endsWith('m') && !key.endsWith('dim');
  const root = isMinor ? key.slice(0, -1) : key;

  let index = CHROMATIC_SCALE.indexOf(root);
  if (index === -1) index = FLAT_SCALE.indexOf(root);
  if (index === -1) return key;

  const newIndex = ((index + semitones) % 12 + 12) % 12;
  const newRoot = CHROMATIC_SCALE[newIndex];
  return isMinor ? `${newRoot}m` : newRoot;
}

export function transposeChord(chord: string, semitones: number): string {
  if (!chord || semitones === 0) return chord;
  if (chord.includes('/')) {
    const parts = chord.split('/');
    return `${transposeChord(parts[0], semitones)}/${transposeChord(parts[1], semitones)}`;
  }
  const match = chord.match(/^([A-G][#b]?)(.*)$/);
  if (!match) return chord;

  const [, root, suffix] = match;
  let index = CHROMATIC_SCALE.indexOf(root);
  if (index === -1) index = FLAT_SCALE.indexOf(root);
  if (index === -1) return chord;

  const newIndex = ((index + semitones) % 12 + 12) % 12;
  return `${CHROMATIC_SCALE[newIndex]}${suffix}`;
}

export function transposeLyrics(lyrics: string, semitones: number): string {
  if (!lyrics || semitones === 0) return lyrics;

  const chordTokenRegex = /\b([A-G][#b]?(?:m|maj|min|dim|aug|sus[24]?|[0-9]+)*(?:\/[A-G][#b]?)?)\b/g;

  return lyrics
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      // Cabeçalho de seção puro (ex: [Refrão], [Verso 1]) -> mantém intacto
      if (/^\[[^\]A-G]+\]$/.test(trimmed) || /^\[(Refr[aã]o|Verso|Intro|Ponte|Solo|Final|Estribilho|Pre-?Refr[aã]o).*\]$/i.test(trimmed)) {
        return line;
      }
      // Se tiver cifras entre colchetes inline (ex: [G]Te amo [C]Deus), transpõe apenas os acordes entre colchetes
      if (/\[[A-G][#b]?[^\]]*\]/.test(line)) {
        return line.replace(/\[([A-G][#b]?[^\]]*)\]/g, (_m, chord) => `[${transposeChord(chord, semitones)}]`);
      }
      // Caso contrário, transpõe tokens de acorde na linha
      return line.replace(chordTokenRegex, (match) => transposeChord(match, semitones));
    })
    .join('\n');
}
