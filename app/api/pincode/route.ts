import { NextRequest, NextResponse } from "next/server";

const COUNTRY_FALLBACKS = ["in", "us", "gb", "bd", "ca", "au", "de", "fr", "it", "es", "nl", "se", "no", "dk", "sg", "ae"];

type ZippopotamResponse = {
  country?: string;
  places?: Array<{
    state?: string;
    "place name"?: string;
  }>;
};

type NominatimResponseItem = {
  address?: {
    country?: string;
    state?: string;
    state_district?: string;
    county?: string;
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

export async function GET(request: NextRequest) {
  if (request.signal.aborted) {
    return NextResponse.json({ country: "", state: "", city: "", locality: "" });
  }

  const zip = (request.nextUrl.searchParams.get("zip") || "").trim();

  if (!zip || zip.length < 4) {
    return NextResponse.json({ country: "", state: "", city: "", locality: "" });
  }

  const explicitCountry = (request.nextUrl.searchParams.get("country") || "").trim().toLowerCase();
  const countries = explicitCountry
    ? [explicitCountry, ...COUNTRY_FALLBACKS.filter((c) => c !== explicitCountry)]
    : COUNTRY_FALLBACKS;

  for (const countryCode of countries) {
    if (request.signal.aborted) {
      return NextResponse.json({ country: "", state: "", city: "", locality: "" });
    }

    try {
      const response = await fetch(`https://api.zippopotam.us/${countryCode}/${encodeURIComponent(zip)}`, {
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(5000), // 5 second timeout
      });

      if (!response.ok) {
        continue;
      }

      const data = (await response.json()) as ZippopotamResponse;
      return NextResponse.json({
        country: data.country || "",
        state: data.places?.[0]?.state || "",
        city: data.places?.[0]?.["place name"] || "",
        locality: "",
      });
    } catch (error) {
      // Log timeout for monitoring
      if (error instanceof Error && error.name === 'AbortError') {
        console.warn('[Pincode API] Zippopotam timeout for:', { countryCode, zip });
      }
      // Try the next fallback country
    }
  }

  // Fallback: Nominatim has broader coverage for many countries and zip formats.
  for (const countryCode of countries) {
    if (request.signal.aborted) {
      return NextResponse.json({ country: "", state: "", city: "", locality: "" });
    }

    try {
      const fallbackResponse = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&postalcode=${encodeURIComponent(zip)}&countrycodes=${encodeURIComponent(countryCode)}&addressdetails=1&limit=1`,
        {
          next: { revalidate: 3600 },
          headers: {
            "User-Agent": "BosundharaRealEstate/1.0 (postal lookup)",
            "Accept-Language": "en",
          },
          signal: AbortSignal.timeout(5000),
        }
      );

      if (!fallbackResponse.ok) {
        continue;
      }

      const fallbackData = (await fallbackResponse.json()) as NominatimResponseItem[];
      const first = fallbackData?.[0];
      const country = first?.address?.country || "";
      const state =
        first?.address?.state ||
        first?.address?.state_district ||
        first?.address?.county ||
        first?.address?.city ||
        first?.address?.town ||
        "";
      const city =
        first?.address?.city ||
        first?.address?.town ||
        first?.address?.village ||
        first?.address?.municipality ||
        "";
      const locality =
        first?.address?.suburb ||
        first?.address?.neighbourhood ||
        first?.address?.quarter ||
        first?.address?.city_district ||
        first?.address?.hamlet ||
        "";

      if (country || state || city || locality) {
        return NextResponse.json({ country, state, city, locality });
      }
    } catch {
      // Try next country fallback.
    }
  }

  return NextResponse.json({ country: "", state: "", city: "", locality: "" });
}
