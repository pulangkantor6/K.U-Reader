// ocrCleaner.js - Modul Auto-Correct & Fuzzy Matching untuk K.U Reader

export function cleanNominal(rawText) {
  if (!rawText) return 0;
  let text = String(rawText).toUpperCase().trim();
  text = text.replace(/RP\.?|\s|-/g, '');

  const charMap = {
    'O': '0', 'D': '0', 'Q': '0',
    'I': '1', 'L': '1', '|': '1', '!': '1',
    'Z': '2',
    'S': '5', '$': '5',
    'G': '6',
    'B': '8',
    'g': '9', 'q': '9'
  };

  text = text.replace(/[ODQIL|!ZS$GBgq]/g, (m) => charMap[m] || m);
  text = text.replace(/[.,]00$/, '');

  const digitsOnly = text.replace(/\D/g, '');
  return digitsOnly ? parseInt(digitsOnly, 10) : 0;
}

export function cleanDMDT(rawText) {
  if (!rawText) return '';
  let text = String(rawText).toUpperCase().trim();

  text = text
    .replace(/\b[0OQ]M[0OD]T\b/g, 'DMDT')
    .replace(/\bDM[0O]T\b/g, 'DMDT')
    .replace(/\bDMD[1IL]\b/g, 'DMDT')
    .replace(/\bDN[0OD]T\b/g, 'DMDT');

  const match = text.match(/DMDT[\s.:]*([1-8IL|!SO]+)(?:\s*([\/\\\-lI17])\s*([1-8IL|!SO]+))?/);
  if (!match) return '';

  const toDigit = (str) => {
    if (!str) return '';
    return str
      .replace(/[IL|!]/g, '1')
      .replace(/[S]/g, '5')
      .replace(/[O]/g, '8')
      .replace(/[^1-8]/g, '');
  };

  const first = toDigit(match[1]);
  const second = toDigit(match[3]);

  if (first && second) return `DMDT ${first}/${second}`;
  if (first && first.length === 1) return `DMDT ${first}`;
  if (first && first.length === 3 && (first[1] === '1' || first[1] === '7')) {
    return `DMDT ${first[0]}/${first[2]}`;
  }
  return first ? `DMDT ${first}` : '';
}

function levenshteinDistance(a, b) {
  const matrix = Array.from({ length: b.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

export function matchCustomer(rawName, masterList = [], maxToleranceRatio = 0.35) {
  if (!rawName || masterList.length === 0) return String(rawName || '').trim();
  const cleanedRaw = String(rawName).toUpperCase().replace(/[^A-Z0-9\s]/g, '').trim();
  if (!cleanedRaw) return '';

  let bestMatch = rawName;
  let lowestDistance = Infinity;

  for (const candidate of masterList) {
    const cleanedCandidate = candidate.toUpperCase().replace(/[^A-Z0-9\s]/g, '').trim();
    const dist = levenshteinDistance(cleanedRaw, cleanedCandidate);
    if (dist < lowestDistance) {
      lowestDistance = dist;
      bestMatch = candidate;
    }
  }

  const maxLength = Math.max(cleanedRaw.length, bestMatch.length);
  return (lowestDistance / maxLength) <= maxToleranceRatio ? bestMatch : rawName.trim();
}
