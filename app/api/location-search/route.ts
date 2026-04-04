import { NextRequest, NextResponse } from "next/server";

type LocationSuggestion = {
  label: string;
  latitude?: number;
  longitude?: number;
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

function mapboxSuggestions(data: unknown): LocationSuggestion[] {
  if (!data || typeof data !== "object" || !("features" in data)) {
    return [];
  }

  const features = (data as { features?: Array<{ place_name?: string; center?: number[] }> }).features || [];

  return features
    .map((feature) => ({
      label: feature.place_name || "",
      longitude: feature.center?.[0],
      latitude: feature.center?.[1],
    }))
    .filter((item) => item.label);
}

function nominatimSuggestions(data: unknown): LocationSuggestion[] {
  if (!Array.isArray(data)) {
    return [];
  }

  return data
    .map((item) => {
      const row = item as { display_name?: string; lat?: string; lon?: string };
      return {
        label: row.display_name || "",
        latitude: row.lat ? Number(row.lat) : undefined,
        longitude: row.lon ? Number(row.lon) : undefined,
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
          )}&limit=6&autocomplete=true&language=en${countryCode ? `&country=${countryCode}` : ""}`,
          { 
            next: { revalidate: 600 },
            signal: AbortSignal.timeout(5000), // 5 second timeout
          }
        );

        if (mapboxResponse.ok) {
          const data = await mapboxResponse.json();
          const suggestions = mapboxSuggestions(data);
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
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(variant)}&limit=6&addressdetails=1${countryCode ? `&countrycodes=${countryCode}` : ""}`,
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
        const suggestions = nominatimSuggestions(data);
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
