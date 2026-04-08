import { NextRequest, NextResponse } from "next/server";

type LocationSuggestion = {
  label: string;
  latitude?: number;
  longitude?: number;
  city?: string;
  locality?: string;
  state?: string;
  country?: string;
};

type RateState = {
  windowStartMs: number;
  count: number;
};

type SuggestionCacheEntry = {
  suggestions: LocationSuggestion[];
  provider: string;
  updatedAtMs: number;
};

const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 80;
const DEFAULT_CACHE_TTL_MS = 120_000;

const rateByIp = new Map<string, RateState>();
const suggestionCache = new Map<string, SuggestionCacheEntry>();

const COUNTRY_NAME_TO_CODE: Record<string, string> = {
  india: "in",
  "united states": "us",
  usa: "us",
  us: "us",
  "united kingdom": "gb",
  uk: "gb",
  england: "gb",
  bangladesh: "bd",
  canada: "ca",
  australia: "au",
};

function normalizeQuery(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function normalizeOptionalText(value?: string) {
  return value ? normalizeQuery(value) : "";
}

function toCompareKey(value: string) {
  return normalizeQuery(value).toLowerCase();
}

/**
 * Sanitize and validate location search input
 * - Max length: 100 characters
 * - Allowed characters: alphanumeric, spaces, hyphens, commas, periods
 * - Prevent XSS and injection attacks
 */
function sanitizeSearchInput(input: string, maxLength: number = 100): string {
  const sanitized = input
    .trim()
    .slice(0, maxLength)
    .replace(/[^\w\s\-,.']/g, ''); // Remove special characters except: -,.'

  return sanitized;
}

function getClientIp(request: NextRequest) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim();
  }

  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim();
  }

  return "unknown";
}

function getMaxRequestsPerWindow() {
  const raw = Number(process.env.LOCATION_SEARCH_RATE_LIMIT_MAX || DEFAULT_RATE_LIMIT_MAX_REQUESTS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_RATE_LIMIT_MAX_REQUESTS;
}

function getRateLimitWindowMs() {
  const raw = Number(process.env.LOCATION_SEARCH_RATE_LIMIT_WINDOW_MS || DEFAULT_RATE_LIMIT_WINDOW_MS);
  return Number.isFinite(raw) && raw >= 5_000 ? raw : DEFAULT_RATE_LIMIT_WINDOW_MS;
}

function getCacheTtlMs() {
  const raw = Number(process.env.LOCATION_SEARCH_CACHE_TTL_MS || DEFAULT_CACHE_TTL_MS);
  return Number.isFinite(raw) && raw >= 5_000 ? raw : DEFAULT_CACHE_TTL_MS;
}

function isRateLimited(ip: string, nowMs: number) {
  const windowMs = getRateLimitWindowMs();
  const maxRequests = getMaxRequestsPerWindow();
  const current = rateByIp.get(ip);

  if (!current || nowMs - current.windowStartMs >= windowMs) {
    rateByIp.set(ip, { windowStartMs: nowMs, count: 1 });
    return false;
  }

  if (current.count >= maxRequests) {
    return true;
  }

  current.count += 1;
  rateByIp.set(ip, current);
  return false;
}

function buildCacheKey(query: string, stateInput: string, countryInput: string) {
  return `${query.toLowerCase()}|${stateInput.toLowerCase()}|${countryInput.toLowerCase()}`;
}

function getFreshCachedSuggestions(cacheKey: string, nowMs: number) {
  const entry = suggestionCache.get(cacheKey);
  if (!entry) return null;

  const ttlMs = getCacheTtlMs();
  if (nowMs - entry.updatedAtMs > ttlMs) {
    suggestionCache.delete(cacheKey);
    return null;
  }

  return entry;
}

function setCachedSuggestions(cacheKey: string, suggestions: LocationSuggestion[], provider: string, nowMs: number) {
  suggestionCache.set(cacheKey, {
    suggestions,
    provider,
    updatedAtMs: nowMs,
  });
}

function resolveCountryCode(input: string) {
  const normalized = input.trim().toLowerCase();
  if (!normalized) return "";

  if (/^[a-z]{2}$/.test(normalized)) {
    return normalized;
  }

  return COUNTRY_NAME_TO_CODE[normalized] || "";
}

function buildQueryVariants(baseQuery: string) {
  // We now just use the base query. Appending state and country generally confuses Nominatim or wastes rate limits.
  return [baseQuery];
}

function tokenize(value: string) {
  return toCompareKey(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1);
}

function getMapboxContextText(
  context: Array<{ id?: string; text?: string }> | undefined,
  prefixes: string[]
) {
  if (!Array.isArray(context)) return "";

  for (const item of context) {
    const id = (item.id || "").toLowerCase();
    if (!id) continue;
    if (prefixes.some((prefix) => id.startsWith(prefix))) {
      return normalizeOptionalText(item.text);
    }
  }

  return "";
}

function scoreSuggestion(
  suggestion: LocationSuggestion,
  queryInput: string,
  stateInput: string,
  countryInput: string
) {
  const labelKey = toCompareKey(suggestion.label);
  if (!labelKey) return -1;

  const queryKey = toCompareKey(queryInput);
  const stateKey = toCompareKey(stateInput);
  const countryKey = toCompareKey(countryInput);

  let score = 0;

  if (labelKey === queryKey) {
    score += 160;
  } else if (labelKey.startsWith(queryKey)) {
    score += 120;
  } else if (labelKey.includes(queryKey)) {
    score += 80;
  }

  const queryTokens = tokenize(queryInput);
  for (const token of queryTokens) {
    if (labelKey.includes(token)) {
      score += 14;
    }
  }

  const cityKey = toCompareKey(suggestion.city || "");
  const localityKey = toCompareKey(suggestion.locality || "");
  const stateValueKey = toCompareKey(suggestion.state || "");
  const countryValueKey = toCompareKey(suggestion.country || "");

  if (stateKey) {
    if (stateValueKey === stateKey) {
      score += 28;
    } else if (stateValueKey.includes(stateKey) || labelKey.includes(stateKey)) {
      score += 16;
    }
  }

  if (countryKey) {
    if (countryValueKey === countryKey) {
      score += 24;
    } else if (countryValueKey.includes(countryKey) || labelKey.includes(countryKey)) {
      score += 12;
    }
  }

  if (cityKey && queryTokens.some((token) => cityKey.includes(token))) {
    score += 10;
  }

  if (localityKey && queryTokens.some((token) => localityKey.includes(token))) {
    score += 8;
  }

  if (suggestion.latitude !== undefined && suggestion.longitude !== undefined) {
    score += 6;
  }

  if (cityKey) score += 4;
  if (localityKey) score += 3;

  // Prefer concise, human-readable suggestions when scores tie.
  score -= Math.max(0, labelKey.length - 90) * 0.12;

  return score;
}

function dedupeAndRankSuggestions(
  suggestions: LocationSuggestion[],
  queryInput: string,
  stateInput: string,
  countryInput: string
) {
  const bestByLabel = new Map<
    string,
    { suggestion: LocationSuggestion; score: number }
  >();

  for (const suggestion of suggestions) {
    const normalizedLabel = normalizeOptionalText(suggestion.label);
    if (!normalizedLabel) continue;

    const normalizedSuggestion: LocationSuggestion = {
      ...suggestion,
      label: normalizedLabel,
      city: normalizeOptionalText(suggestion.city),
      locality: normalizeOptionalText(suggestion.locality),
      state: normalizeOptionalText(suggestion.state),
      country: normalizeOptionalText(suggestion.country),
    };

    const score = scoreSuggestion(
      normalizedSuggestion,
      queryInput,
      stateInput,
      countryInput
    );

    if (score < 0) continue;

    const key = toCompareKey(normalizedSuggestion.label);
    const existing = bestByLabel.get(key);
    if (!existing || score > existing.score) {
      bestByLabel.set(key, { suggestion: normalizedSuggestion, score });
    }
  }

  return Array.from(bestByLabel.values())
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.suggestion.label.localeCompare(b.suggestion.label);
    })
    .slice(0, 6)
    .map((entry) => entry.suggestion);
}

function mapboxSuggestions(data: unknown): LocationSuggestion[] {
  if (!data || typeof data !== "object" || !("features" in data)) {
    return [];
  }

  type MapboxFeature = {
    place_name?: string;
    center?: number[];
    text?: string;
    context?: Array<{ id?: string; text?: string }>;
    properties?: { address?: string };
  };

  const features = (data as { features?: MapboxFeature[] }).features || [];

  return features
    .map((feature) => {
      const city =
        getMapboxContextText(feature.context, ["place.", "locality."]) ||
        "";
      const locality =
        getMapboxContextText(feature.context, [
          "neighborhood.",
          "locality.",
          "district.",
        ]) || normalizeOptionalText(feature.text || feature.properties?.address);
      const state = getMapboxContextText(feature.context, ["region."]) || "";
      const country = getMapboxContextText(feature.context, ["country."]) || "";

      return {
        label: feature.place_name || "",
        longitude: feature.center?.[0],
        latitude: feature.center?.[1],
        city,
        locality,
        state,
        country,
      };
    })
    .filter((item) => item.label);
}

function nominatimSuggestions(data: unknown): LocationSuggestion[] {
  if (!Array.isArray(data)) {
    return [];
  }

  type NominatimRow = {
    display_name?: string;
    lat?: string;
    lon?: string;
    address?: {
      country?: string;
      state?: string;
      city?: string;
      town?: string;
      village?: string;
      municipality?: string;
      suburb?: string;
      neighbourhood?: string;
      quarter?: string;
      city_district?: string;
      hamlet?: string;
    };
  };

  return data
    .map((item) => {
      const row = item as NominatimRow;
      const city =
        normalizeOptionalText(
          row.address?.city ||
            row.address?.town ||
            row.address?.village ||
            row.address?.municipality
        ) || "";

      const locality =
        normalizeOptionalText(
          row.address?.suburb ||
            row.address?.neighbourhood ||
            row.address?.quarter ||
            row.address?.city_district ||
            row.address?.hamlet
        ) || "";

      return {
        label: row.display_name || "",
        latitude: row.lat ? Number(row.lat) : undefined,
        longitude: row.lon ? Number(row.lon) : undefined,
        city,
        locality,
        state: normalizeOptionalText(row.address?.state),
        country: normalizeOptionalText(row.address?.country),
      };
    })
    .filter((item) => item.label);
}

export async function GET(request: NextRequest) {
  if (request.signal.aborted) {
    return NextResponse.json({ suggestions: [] });
  }

  // Sanitize inputs to prevent injection attacks
  const rawQuery = request.nextUrl.searchParams.get("q") || "";
  const rawCountry = request.nextUrl.searchParams.get("country") || "";
  const rawState = request.nextUrl.searchParams.get("state") || "";

  const sanitizedQuery = sanitizeSearchInput(rawQuery, 100);
  const sanitizedCountry = sanitizeSearchInput(rawCountry, 50);
  const sanitizedState = sanitizeSearchInput(rawState, 50);

  const query = normalizeQuery(sanitizedQuery);
  const countryInput = sanitizedCountry;
  const stateInput = sanitizedState;
  const countryCode = resolveCountryCode(countryInput);
  const queryVariants = buildQueryVariants(query);
  const nowMs = Date.now();
  const cacheKey = buildCacheKey(query, stateInput, countryInput);
  const clientIp = getClientIp(request);

  if (query.length < 3) {
    return NextResponse.json({ suggestions: [] });
  }

  if (isRateLimited(clientIp, nowMs)) {
    const cached = getFreshCachedSuggestions(cacheKey, nowMs);
    if (cached) {
      return NextResponse.json({
        suggestions: cached.suggestions,
        provider: "cache",
        throttled: true,
      });
    }

    return NextResponse.json({
      suggestions: [],
      provider: "none",
      throttled: true,
      message: "Please continue typing slowly. Suggestions will resume shortly.",
    });
  }

  const mapboxToken = process.env.MAPBOX_ACCESS_TOKEN;

  if (mapboxToken) {
    for (const variant of queryVariants) {
      if (request.signal.aborted) {
        return NextResponse.json({ suggestions: [] });
      }

      try {
        const mapboxResponse = await fetch(
          `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(variant)}.json?access_token=${encodeURIComponent(
            mapboxToken
          )}&limit=8&autocomplete=true&language=en${countryCode ? `&country=${countryCode}` : ""}`,
          { 
            next: { revalidate: 600 },
            signal: AbortSignal.timeout(5000), // 5 second timeout
          }
        );

        if (mapboxResponse.ok) {
          const data = await mapboxResponse.json();
          const suggestions = dedupeAndRankSuggestions(
            mapboxSuggestions(data),
            query,
            stateInput,
            countryInput
          );
          if (suggestions.length > 0) {
            setCachedSuggestions(cacheKey, suggestions, "mapbox", nowMs);
            return NextResponse.json({ suggestions, provider: "mapbox" });
          }
        }
      } catch (error) {
        // Log timeout or error for monitoring
        if (error instanceof Error && error.name === 'AbortError') {
          console.warn('[Location Search] Mapbox timeout for query:', variant);
        }
        // Fall through to open fallback provider
      }
    }
  }

  for (const variant of queryVariants) {
    if (request.signal.aborted) {
      return NextResponse.json({ suggestions: [] });
    }

    try {
      const nominatimResponse = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(variant)}&limit=10&addressdetails=1${countryCode ? `&countrycodes=${countryCode}` : ""}`,
        {
          headers: {
            "Accept-Language": "en",
            "User-Agent": "bosundhara-realestate/1.0 (location-autocomplete)",
          },
          next: { revalidate: 600 },
          signal: AbortSignal.timeout(5000), // 5 second timeout
        }
      );

      if (nominatimResponse.ok) {
        const data = await nominatimResponse.json();
        const suggestions = dedupeAndRankSuggestions(
          nominatimSuggestions(data),
          query,
          stateInput,
          countryInput
        );
        if (suggestions.length > 0) {
          setCachedSuggestions(cacheKey, suggestions, "nominatim", nowMs);
          return NextResponse.json({ suggestions, provider: "nominatim" });
        }
      }
    } catch (error) {
      // Log timeout or error for monitoring
      if (error instanceof Error && error.name === 'AbortError') {
        console.warn('[Location Search] Nominatim timeout for query:', variant);
      }
      // Continue to next variant on error
    }
  }

  return NextResponse.json({ suggestions: [] });
}
