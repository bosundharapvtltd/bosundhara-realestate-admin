export type LocationSourceRow = {
  location?: string | null;
  address?: string | null;
};

const LOCATION_SEGMENT_STOPWORDS = new Set([
  'west bengal',
  'wb',
  'india',
  'bharat',
]);

const GENERIC_LOCATION_WORDS = new Set([
  'road',
  'rd',
  'street',
  'st',
  'lane',
  'ln',
  'block',
  'sector',
  'phase',
  'plot',
  'apartment',
  'house',
  'building',
  'bldg',
  'tower',
  'floor',
  'near',
  'opposite',
  'opp',
  'landmark',
  'district',
]);

const POI_LOCATION_WORDS = new Set([
  'college',
  'school',
  'hospital',
  'university',
  'institute',
  'academy',
  'engineering',
  'campus',
  'hostel',
]);

const MAX_OPTION_TOKENS = 4;
const WEAK_TOKEN_REGEX = /^[a-z0-9]{1,2}$/i;

const ADDRESS_NOISE_PREFIX = /^(flat|apt|apartment|house|plot|road|rd|street|st|lane|ln|block|building|bldg|no)\b/i;

const hasLetter = (value: string) => /[a-z]/i.test(value);

const extractKeyTokens = (value: string): string[] =>
  normalizeLocationKey(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean);

const isWeakToken = (token: string) => WEAK_TOKEN_REGEX.test(token);

const isMeaningfulOptionLabel = (value: string): boolean => {
  const key = normalizeLocationKey(value);
  if (!key) return false;

  if (LOCATION_SEGMENT_STOPWORDS.has(key) || GENERIC_LOCATION_WORDS.has(key)) {
    return false;
  }

  const words = extractKeyTokens(key);
  if (words.length === 0 || words.length > MAX_OPTION_TOKENS) return false;

  if (POI_LOCATION_WORDS.has(words[0]) || words.some((word) => POI_LOCATION_WORDS.has(word))) {
    return false;
  }

  if (GENERIC_LOCATION_WORDS.has(words[0])) {
    return false;
  }

  if (/^(block|sector|phase|plot)\s*[a-z0-9-]+$/.test(key)) {
    return false;
  }

  if (words.length === 1 && isWeakToken(words[0])) {
    return false;
  }

  if (words.every((word) => GENERIC_LOCATION_WORDS.has(word) || isWeakToken(word))) {
    return false;
  }

  return true;
};

const incrementCount = (map: Map<string, number>, key: string) => {
  map.set(key, (map.get(key) || 0) + 1);
};

const incrementNestedCount = (
  map: Map<string, Map<string, number>>,
  outerKey: string,
  innerKey: string
) => {
  const nested = map.get(outerKey) || new Map<string, number>();
  nested.set(innerKey, (nested.get(innerKey) || 0) + 1);
  map.set(outerKey, nested);
};

const pickBestKeyByCount = (counts: Map<string, number>): string | undefined => {
  if (counts.size === 0) return undefined;

  return Array.from(counts.entries())
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    })[0][0];
};

const pickBestLabel = (
  key: string,
  labelVotes: Map<string, Map<string, number>>
): string => {
  const votes = labelVotes.get(key);
  if (!votes || votes.size === 0) {
    return toCanonicalLocationLabel(key);
  }

  return Array.from(votes.entries())
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    })[0][0];
};

export const normalizeLocationText = (value: string) => value.trim().replace(/\s+/g, ' ');

export const normalizeLocationKey = (value: string) =>
  normalizeLocationText(value)
    .toLowerCase()
    .replace(/[.]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export const toCanonicalLocationLabel = (value: string): string =>
  normalizeLocationText(value)
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');

const normalizeSegment = (value: string): string => {
  const noPin = value.replace(/\b\d{6}\b/g, ' ');
  const noParen = noPin.replace(/[()]/g, ' ');
  return normalizeLocationText(noParen);
};

const splitLocationSegments = (rawText: string): string[] =>
  rawText
    .split(',')
    .map((segment) => normalizeSegment(segment))
    .filter(Boolean);

const isNoiseSegment = (segment: string): boolean => {
  const key = normalizeLocationKey(segment);
  if (!key) return true;

  const words = extractKeyTokens(key);
  if (words.length === 0) return true;

  if (LOCATION_SEGMENT_STOPWORDS.has(key)) {
    return true;
  }

  if (!hasLetter(segment)) {
    return true;
  }

  if (/^\d{4,}$/.test(key.replace(/[^a-z0-9]/g, ''))) {
    return true;
  }

  if (ADDRESS_NOISE_PREFIX.test(segment) && /\d/.test(segment)) {
    return true;
  }

  if (POI_LOCATION_WORDS.has(words[0]) || words.some((word) => POI_LOCATION_WORDS.has(word))) {
    return true;
  }

  if (GENERIC_LOCATION_WORDS.has(words[0])) {
    return true;
  }

  if (/^(block|sector|phase|plot)\s*[a-z0-9-]+$/.test(key)) {
    return true;
  }

  if (words.length > MAX_OPTION_TOKENS) {
    return true;
  }

  if (words.length === 1 && isWeakToken(words[0])) {
    return true;
  }

  if (words.length > 0 && words.every((word) => GENERIC_LOCATION_WORDS.has(word) || isWeakToken(word))) {
    return true;
  }

  return false;
};

const extractTermsFromText = (rawText: string): string[] => {
  if (!rawText?.trim()) return [];

  const terms = new Map<string, string>();

  splitLocationSegments(rawText).forEach((segment) => {
    if (isNoiseSegment(segment)) return;

    const label = toCanonicalLocationLabel(segment);
    const key = normalizeLocationKey(label);

    if (!terms.has(key)) {
      terms.set(key, label);
    }
  });

  if (terms.size === 0) {
    const fallback = normalizeSegment(rawText);
    if (!isNoiseSegment(fallback)) {
      const label = toCanonicalLocationLabel(fallback);
      terms.set(normalizeLocationKey(label), label);
    }
  }

  return Array.from(terms.values());
};

export const extractRelatedLocationTerms = (rawLocation: string): string[] =>
  extractTermsFromText(rawLocation);

type CanonicalLocationInput = {
  location?: string | null;
  address?: string | null;
  explicitCity?: string | null;
  explicitLocality?: string | null;
};

export type CanonicalLocationFields = {
  city: string;
  locality?: string;
};

const normalizeExplicitLabel = (value?: string | null): string => {
  if (!value?.trim()) return '';
  return toCanonicalLocationLabel(normalizeLocationText(value));
};

const pickCityCandidate = (terms: string[]): string => {
  for (let index = terms.length - 1; index >= 0; index -= 1) {
    const candidate = terms[index];
    if (isMeaningfulOptionLabel(candidate)) {
      return toCanonicalLocationLabel(candidate);
    }
  }
  return '';
};

const pickLocalityCandidate = (terms: string[], cityKey: string): string => {
  for (const candidate of terms) {
    if (!isMeaningfulOptionLabel(candidate)) continue;
    const candidateKey = normalizeLocationKey(candidate);
    if (candidateKey && candidateKey !== cityKey) {
      return toCanonicalLocationLabel(candidate);
    }
  }
  return '';
};

export const extractCanonicalLocationFields = ({
  location,
  address,
  explicitCity,
  explicitLocality,
}: CanonicalLocationInput): CanonicalLocationFields => {
  const normalizedCity = normalizeExplicitLabel(explicitCity);
  const normalizedLocality = normalizeExplicitLabel(explicitLocality);

  const locationTerms = extractTermsFromText(location || '');
  const addressTerms = extractTermsFromText(address || '');

  const derivedCity =
    normalizedCity ||
    pickCityCandidate(locationTerms) ||
    pickCityCandidate(addressTerms);

  const cityKey = normalizeLocationKey(derivedCity);

  const derivedLocality =
    normalizedLocality ||
    pickLocalityCandidate(locationTerms, cityKey) ||
    pickLocalityCandidate(addressTerms, cityKey);

  if (!derivedCity) {
    return { city: '' };
  }

  if (!derivedLocality || normalizeLocationKey(derivedLocality) === cityKey) {
    return { city: derivedCity };
  }

  return {
    city: derivedCity,
    locality: derivedLocality,
  };
};

type LocationContext = {
  cityCounts: Map<string, number>;
  termCounts: Map<string, number>;
  cityToTermCounts: Map<string, Map<string, number>>;
  termToCityCounts: Map<string, Map<string, number>>;
  cityLabelVotes: Map<string, Map<string, number>>;
  termLabelVotes: Map<string, Map<string, number>>;
};

const buildLocationContext = (rows: LocationSourceRow[]): LocationContext => {
  const cityCounts = new Map<string, number>();
  const termCounts = new Map<string, number>();
  const cityToTermCounts = new Map<string, Map<string, number>>();
  const termToCityCounts = new Map<string, Map<string, number>>();
  const cityLabelVotes = new Map<string, Map<string, number>>();
  const termLabelVotes = new Map<string, Map<string, number>>();

  rows.forEach((row) => {
    const locationTerms = extractTermsFromText(row.location || '');
    const addressTerms = extractTermsFromText(row.address || '');

    const rowTermsByKey = new Map<string, string>();
    locationTerms.forEach((label) => rowTermsByKey.set(normalizeLocationKey(label), label));
    addressTerms.forEach((label) => {
      const key = normalizeLocationKey(label);
      if (!rowTermsByKey.has(key)) {
        rowTermsByKey.set(key, label);
      }
    });

    const rowTermEntries = Array.from(rowTermsByKey.entries());
    if (rowTermEntries.length === 0) {
      return;
    }

    rowTermEntries.forEach(([termKey, termLabel]) => {
      incrementCount(termCounts, termKey);
      incrementNestedCount(termLabelVotes, termKey, termLabel);
    });

    const cityLabelCandidate =
      locationTerms[locationTerms.length - 1] ||
      addressTerms[addressTerms.length - 1] ||
      rowTermEntries[rowTermEntries.length - 1][1];

    const cityKey = normalizeLocationKey(cityLabelCandidate);
    incrementCount(cityCounts, cityKey);
    incrementNestedCount(cityLabelVotes, cityKey, cityLabelCandidate);

    rowTermEntries.forEach(([termKey]) => {
      incrementNestedCount(cityToTermCounts, cityKey, termKey);
      incrementNestedCount(termToCityCounts, termKey, cityKey);
    });
  });

  return {
    cityCounts,
    termCounts,
    cityToTermCounts,
    termToCityCounts,
    cityLabelVotes,
    termLabelVotes,
  };
};

export const buildLocationFilterOptions = (rows: LocationSourceRow[]): string[] => {
  const context = buildLocationContext(rows);
  const totalRows = rows.length;

  const cityEntries = Array.from(context.cityCounts.entries()).map(([cityKey, count]) => ({
    key: cityKey,
    label: pickBestLabel(cityKey, context.cityLabelVotes),
    count,
  }))
    .filter((entry) => isMeaningfulOptionLabel(entry.label));

  cityEntries.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.label.localeCompare(b.label);
  });

  const minCityCount = totalRows >= 8 ? 2 : 1;
  const selectedCities = cityEntries.filter((entry) => entry.count >= minCityCount);
  const safeCities = (selectedCities.length > 0 ? selectedCities : cityEntries).slice(0, 12);

  const cityKeys = new Set(safeCities.map((entry) => entry.key));
  const localityAggregate = new Map<string, number>();

  safeCities.forEach((city) => {
    const related = context.cityToTermCounts.get(city.key) || new Map<string, number>();
    related.forEach((count, termKey) => {
      if (cityKeys.has(termKey)) return;
      localityAggregate.set(termKey, (localityAggregate.get(termKey) || 0) + count);
    });
  });

  const minLocalityCount = totalRows >= 20 ? 3 : totalRows >= 8 ? 2 : 1;
  const localityEntries = Array.from(localityAggregate.entries())
    .map(([termKey, count]) => ({
      key: termKey,
      label: pickBestLabel(termKey, context.termLabelVotes),
      count,
    }))
    .filter(
      (entry) => entry.count >= minLocalityCount && isMeaningfulOptionLabel(entry.label)
    )
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label);
    })
    .slice(0, 5);

  const seen = new Set<string>();
  const options: string[] = [];

  [...safeCities, ...localityEntries].forEach((entry) => {
    const key = normalizeLocationKey(entry.label);
    if (seen.has(key)) return;
    seen.add(key);
    options.push(entry.label);
  });

  return options;
};

export const expandLocationSearchTerms = (
  selectedLocation: string,
  rows: LocationSourceRow[] = []
): string[] => {
  const normalized = normalizeLocationText(selectedLocation);
  if (!normalized) return [];

  const context = buildLocationContext(rows);
  const selectedKey = normalizeLocationKey(normalized);

  const terms = new Set<string>();
  const directLabel = pickBestLabel(selectedKey, context.termLabelVotes);
  if (isMeaningfulOptionLabel(directLabel)) {
    terms.add(directLabel);
  }

  let cityKey: string | undefined;
  if (context.cityCounts.has(selectedKey)) {
    cityKey = selectedKey;
  } else {
    cityKey = pickBestKeyByCount(context.termToCityCounts.get(selectedKey) || new Map<string, number>());
  }

  if (cityKey) {
    const cityLabel = pickBestLabel(cityKey, context.cityLabelVotes);
    if (isMeaningfulOptionLabel(cityLabel)) {
      terms.add(cityLabel);
    }

    const relatedCounts = context.cityToTermCounts.get(cityKey) || new Map<string, number>();
    const minRelatedCount = rows.length >= 20 ? 3 : rows.length >= 8 ? 2 : 1;
    const relatedTerms = Array.from(relatedCounts.entries())
      .filter(([, count]) => count >= minRelatedCount)
      .sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        return a[0].localeCompare(b[0]);
      })
      .slice(0, 6)
      .map(([termKey]) => pickBestLabel(termKey, context.termLabelVotes));

    relatedTerms
      .filter((label) => isMeaningfulOptionLabel(label))
      .forEach((label) => terms.add(label));
  }

  if (terms.size === 0) {
    extractTermsFromText(normalized).forEach((label) => terms.add(label));
  }

  if (terms.size === 0) {
    const fallback = toCanonicalLocationLabel(normalized);
    if (isMeaningfulOptionLabel(fallback)) {
      terms.add(fallback);
    }
  }

  return Array.from(terms)
    .map((term) => normalizeLocationText(term))
    .filter(Boolean)
    .slice(0, 12);
};

export const sanitizeLocationSearchTerm = (value: string) =>
  normalizeLocationText(value)
    .replace(/[,%()'"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const resolveLocationFilterSelection = (
  value: string | undefined,
  options: string[]
): string | undefined => {
  if (!value?.trim()) return undefined;

  const normalized = normalizeLocationText(value);
  const normalizedKey = normalizeLocationKey(normalized);
  const optionPairs = options.map((option) => ({ option, key: normalizeLocationKey(option) }));

  const direct = optionPairs.find((pair) => pair.key === normalizedKey);
  if (direct) return direct.option;

  const canonical = toCanonicalLocationLabel(normalized);
  const canonicalKey = normalizeLocationKey(canonical);
  const canonicalMatch = optionPairs.find((pair) => pair.key === canonicalKey);
  if (canonicalMatch) return canonicalMatch.option;

  const segments = normalized
    .split(',')
    .map((segment) => normalizeLocationKey(segment))
    .filter(Boolean);

  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segmentKey = segments[index];
    const matched = optionPairs.find(
      (pair) => pair.key === segmentKey || pair.key.includes(segmentKey) || segmentKey.includes(pair.key)
    );
    if (matched) return matched.option;
  }

  const fuzzy = optionPairs.find(
    (pair) => normalizedKey.includes(pair.key) || pair.key.includes(normalizedKey)
  );

  return fuzzy?.option;
};
