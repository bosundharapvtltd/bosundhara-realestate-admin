import { NextRequest, NextResponse } from "next/server";

type NominatimReverseResponse = {
  display_name?: string;
  address?: {
    country?: string;
    state?: string;
    city?: string;
    town?: string;
    village?: string;
    postcode?: string;
  };
};

const clampCoordinate = (value: string | null, min: number, max: number): number | null => {
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  if (parsed < min || parsed > max) return null;
  return parsed;
};

export async function GET(request: NextRequest) {
  if (request.signal.aborted) {
    return NextResponse.json({ error: "Request aborted" }, { status: 499 });
  }

  const latitude = clampCoordinate(request.nextUrl.searchParams.get("lat"), -90, 90);
  const longitude = clampCoordinate(request.nextUrl.searchParams.get("lng"), -180, 180);

  if (latitude === null || longitude === null) {
    return NextResponse.json({ error: "Invalid coordinates" }, { status: 400 });
  }

  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`,
      {
        headers: {
          "Accept-Language": "en",
          "User-Agent": "bosundhara-realestate/1.0 (reverse-geocode)",
        },
        next: { revalidate: 600 },
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!response.ok) {
      return NextResponse.json({ error: "Reverse geocoding provider unavailable" }, { status: 502 });
    }

    const data = (await response.json()) as NominatimReverseResponse;

    return NextResponse.json({
      displayName: data.display_name || "",
      country: data.address?.country || "",
      state: data.address?.state || "",
      city: data.address?.city || data.address?.town || data.address?.village || "",
      postcode: data.address?.postcode || "",
      latitude,
      longitude,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "AbortError" ||
        (error as { code?: string }).code === "ECONNRESET" ||
        error.message.toLowerCase().includes("aborted"))
    ) {
      return NextResponse.json({ error: "Reverse geocoding timed out" }, { status: 504 });
    }

    return NextResponse.json({ error: "Failed to reverse geocode location" }, { status: 500 });
  }
}
