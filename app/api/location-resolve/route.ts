import { NextRequest, NextResponse } from "next/server";

type ParsedResolvedLocation = {
  query: string;
  didExtract: boolean;
  latitude?: number;
  longitude?: number;
};

const toFiniteCoordinate = (value: string): number | undefined => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  return numeric;
};

function extractLocationFromGoogleUrl(rawUrl: string): ParsedResolvedLocation {
  try {
    const parsedUrl = new URL(rawUrl);
    const decodeToken = (token: string) => decodeURIComponent(token).replace(/\+/g, " ").trim();

    const queryParamCandidate =
      parsedUrl.searchParams.get("q") ||
      parsedUrl.searchParams.get("query") ||
      parsedUrl.searchParams.get("destination") ||
      parsedUrl.searchParams.get("daddr") ||
      "";

    if (queryParamCandidate.trim()) {
      return { query: decodeToken(queryParamCandidate), didExtract: true };
    }

    const ll = parsedUrl.searchParams.get("ll") || parsedUrl.searchParams.get("sll") || "";
    if (ll.trim()) {
      const [latRaw, lngRaw] = ll.split(",").map((part) => part.trim());
      const latitude = latRaw ? toFiniteCoordinate(latRaw) : undefined;
      const longitude = lngRaw ? toFiniteCoordinate(lngRaw) : undefined;
      return {
        query: ll.trim(),
        didExtract: true,
        latitude,
        longitude,
      };
    }

    const atMatch = parsedUrl.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (atMatch) {
      const latitude = toFiniteCoordinate(atMatch[1]);
      const longitude = toFiniteCoordinate(atMatch[2]);
      return {
        query: `${atMatch[1]},${atMatch[2]}`,
        didExtract: true,
        latitude,
        longitude,
      };
    }

    const d3d4Match = parsedUrl.href.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (d3d4Match) {
      const latitude = toFiniteCoordinate(d3d4Match[1]);
      const longitude = toFiniteCoordinate(d3d4Match[2]);
      return {
        query: `${d3d4Match[1]},${d3d4Match[2]}`,
        didExtract: true,
        latitude,
        longitude,
      };
    }

    const placeMatch = parsedUrl.pathname.match(/\/place\/([^/?]+)/);
    if (placeMatch?.[1]) {
      const place = decodeToken(placeMatch[1]);
      if (place) {
        return { query: place, didExtract: true };
      }
    }
  } catch {
    // no-op
  }

  return { query: "", didExtract: false };
}

function isAllowedGoogleMapsHost(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  const isGoogleDomain = /^(?:[a-z0-9-]+\.)*google\.[a-z.]{2,}$/i.test(host);
  return isGoogleDomain || host === "maps.app.goo.gl" || host === "goo.gl";
}

export async function GET(request: NextRequest) {
  if (request.signal.aborted) {
    return NextResponse.json({ query: "" });
  }

  const rawUrl = (request.nextUrl.searchParams.get("url") || "").trim();
  if (!rawUrl) {
    return NextResponse.json({ query: "" }, { status: 400 });
  }

  if (rawUrl.length > 2048) {
    return NextResponse.json({ query: "" }, { status: 400 });
  }

  let candidate: URL;
  try {
    candidate = new URL(rawUrl);
  } catch {
    return NextResponse.json({ query: "" }, { status: 400 });
  }

  if (!/^https?:$/i.test(candidate.protocol)) {
    return NextResponse.json({ query: "" }, { status: 400 });
  }

  if (!isAllowedGoogleMapsHost(candidate)) {
    return NextResponse.json({ query: "" }, { status: 400 });
  }

  const direct = extractLocationFromGoogleUrl(rawUrl);
  if (direct.didExtract) {
    return NextResponse.json({
      query: direct.query,
      latitude: direct.latitude ?? null,
      longitude: direct.longitude ?? null,
    });
  }

  try {
    const response = await fetch(rawUrl, {
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; BosundharaRealEstate/1.0)",
      },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });

    const finalUrl = response.url || rawUrl;
    let finalParsed: URL;
    try {
      finalParsed = new URL(finalUrl);
    } catch {
      return NextResponse.json({ query: "", latitude: null, longitude: null }, { status: 400 });
    }

    if (!isAllowedGoogleMapsHost(finalParsed)) {
      return NextResponse.json({ query: "", latitude: null, longitude: null }, { status: 400 });
    }

    const parsedFinal = extractLocationFromGoogleUrl(finalUrl);
    if (parsedFinal.didExtract) {
      return NextResponse.json({
        query: parsedFinal.query,
        latitude: parsedFinal.latitude ?? null,
        longitude: parsedFinal.longitude ?? null,
      });
    }
  } catch {
    // Graceful fallback below.
  }

  return NextResponse.json({ query: "", latitude: null, longitude: null });
}
