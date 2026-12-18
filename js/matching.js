/**
 * MediMenu AI — Real NLP Preprocessing, TF-IDF Cosine Similarity, Levenshtein Fuzzy Matching & Menu Line Parser (js/matching.js)
 * Educational client-side AI algorithms with zero external API calls.
 */

const ABBREVIATION_MAP = {
  chkn: 'chicken',
  chiken: 'chicken',
  chikn: 'chicken',
  chk: 'chicken',
  mtn: 'mutton',
  mutn: 'mutton',
  bf: 'beef',
  grilld: 'grilled',
  grld: 'grilled',
  gril: 'grilled',
  brgr: 'burger',
  burgr: 'burger',
  veg: 'vegetable',
  veggie: 'vegetable',
  veggies: 'vegetables',
  biryni: 'biryani',
  bryani: 'biryani',
  karai: 'karahi',
  karahai: 'karahi',
  kabab: 'kebab',
  dal: 'daal',
  dhal: 'daal',
  zngr: 'zinger',
  sandwitch: 'sandwich',
  sndwch: 'sandwich',
  shawrma: 'shawarma',
  fr: 'fries',
  pc: '',
  pcs: '',
  piece: '',
  pieces: '',
  half: '',
  full: '',
  plate: '',
  regular: 'regular',
  special: '',
  platter: 'platter',
  fillet: 'fillet',
  leg: '',
  chest: '',
  medium: '',
  small: '',
  large: ''
};

const CRITICAL_CONTRAST_PAIRS = [
  ['fried', 'grilled'],
  ['fried', 'steamed'],
  ['fried', 'baked'],
  ['broast', 'grilled'],
  ['diet', 'regular'],
  ['zero', 'regular'],
  ['unsweetened', 'sweet'],
  ['unsweetened', 'sweetened'],
  ['salted', 'sweet'],
  ['namkeen', 'meethi'],
  ['brown', 'white'],
  ['chicken', 'beef'],
  ['chicken', 'mutton'],
  ['beef', 'mutton'],
  ['vegetable', 'chicken'],
  ['fish', 'chicken'],
  ['prawn', 'chicken']
];

const HEADER_OR_NOISE_PATTERNS = [
  /\b(restaurant|darbar|dhaba|kitchen|cafe|bistro|hotel|dining hall|menu card|food menu)\b/i,
  /^\s*(?:the\s+)?menu(?:\s+(?:men|card|list|items?))?\s*$/i,
  /^\s*(?:food\s+)?(?:items?|dishes?|description|qty|quantity|rate|price|rs\.?|pkr)\s*$/i,
  /\b(road|street|gulberg|johar|dha|clifton|saddar|f-\d+|sector|lahore|karachi|islamabad|rawalpindi)\b/i,
  /\b(tel|phone|hotline|call|whatsapp|delivery|open|timings|gst|tax|service charges|thank you|welcome|all prices)\b/i,
  /\b\d{3,4}[-\s]?\d{6,8}\b/,
  /\b\d{1,2}\s*(am|pm)\s*[-–to]+\s*\d{1,2}\s*(am|pm)\b/i
];

const PURE_CATEGORY_HEADINGS = new Set([
  'menu', 'menu men', 'men', 'women', 'kids', 'items', 'item name', 'price', 'prices', 'price list',
  'pakistani', 'pakistani cuisine', 'pakistani specialties', 'pakistani specials',
  'fast food', 'fast food & grill', 'bbq', 'barbecue', 'bbq & grill', 'grill',
  'chinese', 'continental', 'chinese & continental', 'breakfast', 'beverages',
  'drinks', 'desserts', 'sweets', 'beverages & desserts', 'salads', 'soups',
  'starters', 'appetizers', 'main course', 'rice & biryani', 'breads', 'tandoor',
  'sides', 'combos', 'deals', 'specials'
]);

/**
 * Normalizes raw dish text, strips dotted leaders/prices, expands abbreviations.
 */
export function preprocessText(raw, { stripModifiers = true } = {}) {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw
    .toLowerCase()
    .replace(/\.{2,}/g, ' ')
    .replace(/[()\[\]{},:;!?/|\\_*~`"'–—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = text.split(' ').filter(Boolean);
  const mapped = [];
  for (const w of words) {
    if (stripModifiers && Object.prototype.hasOwnProperty.call(ABBREVIATION_MAP, w)) {
      const replacement = ABBREVIATION_MAP[w];
      if (replacement) mapped.push(replacement);
    } else if (ABBREVIATION_MAP[w] && ABBREVIATION_MAP[w] !== '') {
      mapped.push(ABBREVIATION_MAP[w]);
    } else {
      mapped.push(w);
    }
  }
  return mapped.join(' ').replace(/\s+/g, ' ').trim();
}

export function tokenize(text) {
  const cleaned = preprocessText(text, { stripModifiers: true });
  return cleaned ? cleaned.split(' ').filter((t) => t.length > 0) : [];
}

/**
 * Generates word unigrams + character 3-grams for robust TF-IDF similarity.
 */
function extractFeatures(text) {
  const tokens = tokenize(text);
  const features = [...tokens];
  for (const token of tokens) {
    const padded = `^${token}$`;
    for (let i = 0; i <= padded.length - 3; i += 1) {
      features.push(`3g:${padded.slice(i, i + 3)}`);
    }
  }
  return features;
}

/**
 * Classic Levenshtein edit distance (dynamic programming).
 */
export function levenshteinDistance(a, b) {
  const s = a || '';
  const t = b || '';
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;

  const prev = new Array(t.length + 1);
  const curr = new Array(t.length + 1);
  for (let j = 0; j <= t.length; j += 1) prev[j] = j;

  for (let i = 1; i <= s.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= t.length; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= t.length; j += 1) prev[j] = curr[j];
  }
  return prev[t.length];
}

export function fuzzyStringSimilarity(a, b) {
  const na = preprocessText(a, { stripModifiers: true });
  const nb = preprocessText(b, { stripModifiers: true });
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const dist = levenshteinDistance(na, nb);
  return Math.max(0, 1 - dist / Math.max(na.length, nb.length));
}

/**
 * Builds TF-IDF vector index over all foods in database.
 */
export function buildTfIdfIndex(foods = []) {
  const docs = foods.map((food) => {
    const docText = [
      food.name || '',
      ...(food.aliases || []),
      food.cuisine || '',
      food.cookingMethod || ''
    ].join(' ');
    const feats = extractFeatures(docText);
    const tf = new Map();
    for (const f of feats) {
      tf.set(f, (tf.get(f) || 0) + 1);
    }
    return { foodId: food.id, tf, len: feats.length || 1 };
  });

  const df = new Map();
  for (const d of docs) {
    for (const term of d.tf.keys()) {
      df.set(term, (df.get(term) || 0) + 1);
    }
  }

  const N = Math.max(1, docs.length);
  const idf = new Map();
  for (const [term, count] of df.entries()) {
    idf.set(term, Math.log((1 + N) / (1 + count)) + 1);
  }

  const docVectors = docs.map((d) => {
    const vec = new Map();
    let normSq = 0;
    for (const [term, count] of d.tf.entries()) {
      const weight = (count / d.len) * (idf.get(term) || 1);
      vec.set(term, weight);
      normSq += weight * weight;
    }
    return { foodId: d.foodId, vec, norm: Math.sqrt(normSq) || 1 };
  });

  return { idf, docVectors, foods };
}

export function tfidfCosineSimilarity(queryText, index, docIdx) {
  const feats = extractFeatures(queryText);
  if (!feats.length) return 0;

  const qTf = new Map();
  for (const f of feats) qTf.set(f, (qTf.get(f) || 0) + 1);

  const qVec = new Map();
  let qNormSq = 0;
  for (const [term, count] of qTf.entries()) {
    const idfVal = index.idf.get(term);
    if (!idfVal) continue;
    const w = (count / feats.length) * idfVal;
    qVec.set(term, w);
    qNormSq += w * w;
  }
  const qNorm = Math.sqrt(qNormSq);
  if (!qNorm) return 0;

  const doc = index.docVectors[docIdx];
  let dot = 0;
  for (const [term, qw] of qVec.entries()) {
    const dw = doc.vec.get(term);
    if (dw) dot += qw * dw;
  }
  return Math.min(1, Math.max(0, dot / (qNorm * doc.norm)));
}

/**
 * Matches a single extracted dish query against foods.json using TF-IDF + Cosine,
 * Levenshtein fuzzy similarity, alias matching, and attribute/cooking-method guardrails.
 */
export function matchDishQuery(queryName, foods, existingIndex = null) {
  const index = existingIndex || buildTfIdfIndex(foods);
  const normQuery = preprocessText(queryName, { stripModifiers: true });
  const queryTokens = tokenize(queryName);
  const rawLower = (queryName || '').toLowerCase();

  if (!normQuery || queryTokens.length === 0) {
    return {
      query: queryName,
      status: 'unknown',
      bestMatch: null,
      top3: [],
      matchConfidencePct: 0,
      explanation: 'No recognizable food terms entered.'
    };
  }

  const scored = foods.map((food, idx) => {
    const cosine = tfidfCosineSimilarity(queryName, index, idx);

    // Check name + every alias for direct or fuzzy match
    const candidateNames = [food.name, ...(food.aliases || [])];
    let bestFuzzy = 0;
    let exactAliasHit = false;
    for (const cname of candidateNames) {
      const cNorm = preprocessText(cname, { stripModifiers: true });
      if (cNorm === normQuery) {
        bestFuzzy = 1;
        exactAliasHit = true;
        break;
      }
      const sim = fuzzyStringSimilarity(normQuery, cNorm);
      if (sim > bestFuzzy) bestFuzzy = sim;
    }

    // Token coverage overlap
    const docTokenSet = new Set([
      ...tokenize(food.name),
      ...(food.aliases || []).flatMap((a) => tokenize(a))
    ]);
    let hits = 0;
    for (const qt of queryTokens) {
      if (docTokenSet.has(qt)) {
        hits += 1;
      } else {
        // Check token-level fuzzy (>= 0.8) for spelling typos inside multi-word names
        for (const dt of docTokenSet) {
          if (fuzzyStringSimilarity(qt, dt) >= 0.78) {
            hits += 0.8;
            break;
          }
        }
      }
    }
    const tokenCoverage = queryTokens.length ? Math.min(1, hits / queryTokens.length) : 0;

    // Base blended score
    let combined = exactAliasHit
      ? 1.0
      : 0.40 * cosine + 0.32 * bestFuzzy + 0.28 * tokenCoverage;

    // Cooking method / variant disambiguation guardrails (avoid confusing Fried vs Grilled, Diet vs Regular, etc.)
    const candidateCorpus = [
      food.name,
      food.cookingMethod || '',
      ...(food.aliases || [])
    ].join(' ').toLowerCase();

    let methodAdjustment = 0;
    const reasons = [];
    for (const [termA, termB] of CRITICAL_CONTRAST_PAIRS) {
      const qHasA = rawLower.includes(termA) || queryTokens.includes(termA);
      const qHasB = rawLower.includes(termB) || queryTokens.includes(termB);
      const dHasA = candidateCorpus.includes(termA);
      const dHasB = candidateCorpus.includes(termB);

      if ((qHasA && !qHasB) && (dHasB && !dHasA)) {
        methodAdjustment -= 0.38;
        reasons.push(`Variant conflict ("${termA}" vs "${termB}")`);
      } else if ((qHasB && !qHasA) && (dHasA && !dHasB)) {
        methodAdjustment -= 0.38;
        reasons.push(`Variant conflict ("${termB}" vs "${termA}")`);
      } else if (((qHasA && dHasA) || (qHasB && dHasB)) && methodAdjustment === 0) {
        methodAdjustment += 0.04;
      }
    }

    combined = exactAliasHit
      ? 1.0
      : Math.max(0, Math.min(0.97, combined + methodAdjustment));

    if (exactAliasHit) reasons.unshift('Exact dish name match');
    else {
      reasons.unshift(`Name match ${(cosine * 100).toFixed(0)}%, spelling similarity ${(bestFuzzy * 100).toFixed(0)}%`);
    }

    return {
      food,
      similarity: Number(combined.toFixed(3)),
      cosine: Number(cosine.toFixed(3)),
      fuzzy: Number(bestFuzzy.toFixed(3)),
      tokenCoverage: Number(tokenCoverage.toFixed(3)),
      exactAliasHit,
      explanation: reasons.join(' • ')
    };
  });

  scored.sort((a, b) => (b.similarity - a.similarity) || ((b.exactAliasHit ? 1 : 0) - (a.exactAliasHit ? 1 : 0)));
  const top3 = scored.slice(0, 3);
  const top = top3[0];
  const simPct = Math.round((top?.similarity || 0) * 100);

  let status = 'unknown';
  if (top && top.similarity >= 0.72) {
    status = 'matched';
  } else if (top && top.similarity >= 0.45) {
    status = 'confirm';
  }

  return {
    query: queryName,
    status,
    bestMatch: status === 'unknown' ? null : top,
    top3,
    matchConfidencePct: simPct,
    explanation: top ? top.explanation : 'No database match found.'
  };
}

/**
 * Extracts dish names and PKR prices from raw OCR or pasted menu text.
 * Supports: Rs. 450, PKR 450, 450/-, Rs 1,200, trailing 1200, and dotted leaders.
 */
export function parseMenuText(rawText, lineConfidences = []) {
  if (!rawText || typeof rawText !== 'string') return [];

  const lines = rawText.split(/\r?\n/);
  const parsed = [];

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.length < 3) return;

    // Skip banners, addresses, phone numbers, tax notes
    if (HEADER_OR_NOISE_PATTERNS.some((rx) => rx.test(trimmed))) return;

    // Price regex patterns ordered by specificity
    let pricePKR = null;
    let dishPart = trimmed;

    const currencyRegex = /(?:rs\.?|pkr)\s*([\d,]{2,6})(?:\s*\/-)?/i;
    const slashRegex = /([\d,]{2,6})\s*\/-\s*$/;
    const trailingNumRegex = /(?:\.{2,}|\s{2,}|\s)\s*([\d,]{2,5})\s*$/;

    let m = trimmed.match(currencyRegex);
    if (m) {
      pricePKR = Number(m[1].replace(/,/g, ''));
      dishPart = trimmed.slice(0, m.index).trim();
    } else if ((m = trimmed.match(slashRegex))) {
      pricePKR = Number(m[1].replace(/,/g, ''));
      dishPart = trimmed.slice(0, m.index).trim();
    } else if ((m = trimmed.match(trailingNumRegex))) {
      const candidateNum = Number(m[1].replace(/,/g, ''));
      if (candidateNum >= 20 && candidateNum <= 25000) {
        pricePKR = candidateNum;
        dishPart = trimmed.slice(0, m.index).trim();
      }
    }

    // Clean dotted leaders and OCR dot-leader artifacts (e.g. "c ccc", "cccccocoeeee", "R$") from dish name
    const cleanName = dishPart
      .replace(/\S*([a-z.])\1\1\S*/gi, ' ')
      .replace(/\.{2,}/g, ' ')
      .replace(/(?:\s*\.\s*){2,}/g, ' ')
      .replace(/\s+(?:[ceo.,]|r\$)+\s*$/gi, '')
      .replace(/(?:\s+[ceo.,]){2,}\s*$/gi, '')
      .replace(/[-–—:|•.,$]+$/g, '')
      .replace(/^[\d]+[.)\-\s]+/, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanName || cleanName.length < 3) return;

    // Ignore pure category headings or short repeated non-food banner words when no price is attached
    const headingKey = cleanName.toLowerCase();
    if (pricePKR === null && PURE_CATEGORY_HEADINGS.has(headingKey)) return;
    if (pricePKR === null && /^\s*menu\b/i.test(cleanName) && cleanName.split(/\s+/).length <= 3) return;
    if (pricePKR === null && /^[A-Z\s&\/\-]{4,}$/.test(cleanName)) {
      // ALL-CAPS banner without price is typically a category header
      return;
    }

    parsed.push({
      name: cleanName,
      pricePKR: Number.isFinite(pricePKR) && pricePKR > 0 ? pricePKR : null,
      ocrConfidence: typeof lineConfidences[idx] === 'number' ? Math.round(lineConfidences[idx]) : null,
      source: lineConfidences.length ? 'ocr' : 'manual'
    });
  });

  return parsed;
}
