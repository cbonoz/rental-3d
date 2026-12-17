import {
  ListingSchema,
  type Listing,
  type Photo,
  type Amenity,
} from "../shared/schema.ts";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export class FetchError extends Error {}

/* ------------------------------------------------------------------ */
/* Raw page parsing                                                    */
/* ------------------------------------------------------------------ */

/** Pull the JSON blob Airbnb embeds in `data-deferred-state-*` script tags. */
export function extractDeferredState(html: string): any {
  const patterns = [
    /<script[^>]*id="data-deferred-state-0"[^>]*>([\s\S]*?)<\/script>/,
    /<script[^>]*id="data-deferred-state"[^>]*>([\s\S]*?)<\/script>/,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) {
      try {
        return JSON.parse(m[1]);
      } catch {
        /* try next */
      }
    }
  }
  throw new FetchError(
    "Could not find listing state in the page (Airbnb may have served a bot check or a different layout)."
  );
}

/** Locate the stay product detail presentation inside the deferred state. */
export function findPdp(state: any): { pdp: any; node: any } {
  const entries = state?.niobeClientData;
  if (Array.isArray(entries)) {
    for (const entry of entries) {
      const data = entry?.[1]?.data;
      const pdp = data?.node?.pdpPresentation;
      if (pdp && pdp.title) return { pdp, node: data.node };
    }
  }
  // Fallback: recursive search (handles minor state shape changes)
  let found: { pdp: any; node: any } | null = null;
  const walk = (o: any, node: any, depth: number) => {
    if (!o || typeof o !== "object" || found || depth > 8) return;
    if (o.pdpPresentation?.title && o.pdpPresentation?.amenities) {
      found = { pdp: o.pdpPresentation, node };
      return;
    }
    for (const k of Object.keys(o)) {
      walk(o[k], o.node ?? node, depth + 1);
    }
  };
  walk(state, null, 0);
  if (!found) {
    throw new FetchError("Listing state is missing the expected presentation data.");
  }
  return found;
}

/* ------------------------------------------------------------------ */
/* Normalization                                                       */
/* ------------------------------------------------------------------ */

const cleanText = (raw: string): string =>
  (raw || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&rsquo;|’/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

function localized(value: any): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  return (
    value.localizedString ??
    value.localizedStringWithTranslationPreference ??
    value.localizedContent ??
    value.text ??
    value.content?.localizedString ??
    value.content?.text ??
    ""
  );
}

function captionOf(value: any): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value.trim() || undefined;
  const s = value.user?.localizedString ?? localized(value);
  return typeof s === "string" && s.trim() ? s.trim() : undefined;
}

function listingIdFromUrl(url: string): string | null {
  const m = url.match(/\/rooms\/(\d+)/);
  return m?.[1] ?? null;
}

function normalizeImageUrl(uri: string): string {
  return uri.replace(/^http:\/\//, "https://");
}

/** Convert Airbnb's pdpPresentation payload into our normalized Listing. */
export function normalizeListing(
  pdp: any,
  node: any,
  url: string
): Listing {
  let id = listingIdFromUrl(url);
  if (!id && typeof node?.id === "string") {
    try {
      const decoded = Buffer.from(node.id, "base64").toString("utf8");
      id = decoded.match(/(\d{5,})/)?.[1] ?? null;
    } catch {
      /* ignore */
    }
  }
  if (!id) throw new FetchError("Could not determine the listing id from the URL.");

  const overviewItems: string[] = (pdp.overview?.items ?? []).map((s: any) =>
    typeof s === "string" ? s : localized(s)
  );
  const numFrom = (re: RegExp, fallback: number): number => {
    for (const item of overviewItems) {
      const m = item.match(re);
      if (m) return parseInt(m[1], 10);
    }
    return fallback;
  };
  const guests =
    numFrom(/(\d+)\s+guests?/i, 0) ||
    pdp.pdpGuestPickerConfig?.guestMaxCount ||
    node?.personCapacity ||
    0;
  const bedrooms = numFrom(/(\d+)\s+bedrooms?/i, 0) || 1;
  const beds = numFrom(/(\d+)\s+beds?\b/i, 0) || 1;
  const baths = numFrom(/(\d+(?:\.\d+)?)\s+baths?/i, 0) || 1;

  const heroEdges: any[] = pdp.heroMedia?.edges ?? [];
  const photos: Photo[] = heroEdges
    .map((edge): Photo | null => {
      const img = edge?.node?.image;
      if (!img?.uri) return null;
      return {
        id: String(img.id ?? img.uri),
        url: normalizeImageUrl(img.uri),
        tags: (img.tags ?? []).map((t: any) => String(t.name)),
        caption: captionOf(img.caption),
        width: img.assetMetadata?.originalWidth ?? undefined,
        height: img.assetMetadata?.originalHeight ?? undefined,
      };
    })
    .filter((p): p is Photo => p !== null);

  const seenAmenity = new Set<string>();
  const amenities: Amenity[] = [];
  const groups =
    pdp.amenities?.seeAllAmenitiesGroups?.length > 0
      ? pdp.amenities.seeAllAmenitiesGroups
      : pdp.amenities?.previewAmenitiesGroups ?? [];
  for (const group of groups) {
    const groupTitle = group.title || "Featured";
    for (const a of group.amenities ?? []) {
      if (!a?.title) continue;
      const key = `${groupTitle}|${a.title}`;
      if (seenAmenity.has(key)) continue;
      seenAmenity.add(key);
      amenities.push({
        group: groupTitle,
        title: String(a.title),
        available: a.available !== false,
      });
    }
  }

  const longDesc = cleanText(
    pdp.descriptions?.longDescriptionHtml?.localizedString ??
      pdp.descriptions?.longDescriptionHtml?.source ??
      ""
  );
  const shortDesc = cleanText(
    localized(pdp.descriptions?.shortDescriptionHtml?.content) ||
      pdp.descriptions?.shortDescriptionHtml?.content?.localizedString ||
      ""
  );

  const sleeping = (pdp.sleepingArrangements?.stops ?? []).map((stop: any) => ({
    room: String(stop.name ?? "Bedroom"),
    beds: (stop.description?.descriptions ?? [])
      .map((d: any) => String(d.text ?? ""))
      .filter(Boolean),
    photoUrl: stop.items?.[0]?.image?.uri
      ? normalizeImageUrl(stop.items[0].image.uri)
      : undefined,
  }));

  const ratingStats = pdp.quality?.listingRatingStats?.overallRatingStats;
  const rating = ratingStats
    ? {
        average: Number(ratingStats.ratingAverage ?? 0),
        count: Number(ratingStats.ratingCount ?? 0),
      }
    : undefined;

  const passport = pdp.hostInfo?.passportData;
  const host = passport
    ? {
        name: String(passport.name ?? "Host"),
        superhost: Boolean(passport.isSuperhost),
        yearsHosting: passport.timeAsHost?.years
          ? Number(passport.timeAsHost.years)
          : undefined,
      }
    : undefined;

  const groupItems = (groupsRaw: any[]) =>
    (groupsRaw ?? []).map((g: any) => ({
      group: String(g.title ?? ""),
      items: (g.items ?? [])
        .map((i: any) => String(i.title ?? localized(i.text) ?? ""))
        .filter(Boolean),
    }));

  const locationName =
    localized(pdp.localizedLocation) ||
    String(pdp.location?.subtitle ?? "").split(",")[0] ||
    "";

  const listing: Listing = {
    id,
    url: `https://www.airbnb.com/rooms/${id}`,
    title: localized(pdp.title) || `Airbnb ${id}`,
    location: {
      name: locationName,
      fullName: String(pdp.location?.subtitle ?? "") || locationName,
      countryCode: node?.location?.countryCode ?? undefined,
      lat: node?.location?.coordinate?.latitude ?? pdp.location?.latitude ?? undefined,
      lng: node?.location?.coordinate?.longitude ?? pdp.location?.longitude ?? undefined,
    },
    propertyType: String(pdp.sharingConfig?.propertyType ?? "Entire home"),
    spaceType: String(node?.spaceType ?? "ENTIRE_HOME"),
    guests,
    bedrooms,
    beds,
    baths,
    rating,
    description: {
      long: longDesc,
      short: shortDesc || longDesc.split("\n")[0] || "",
    },
    highlights: (pdp.highlights ?? []).map((h: any) => ({
      title: localized(h.headline),
      body: localized(h.body),
    })),
    photos,
    amenities,
    sleeping,
    host,
    rules: groupItems(pdp.rules?.groupItems),
    safety: groupItems(pdp.safetyAndProperty?.groupItems),
  };

  return ListingSchema.parse(listing);
}

/* ------------------------------------------------------------------ */
/* Network                                                             */
/* ------------------------------------------------------------------ */

export function validateListingUrl(input: string): string {
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    throw new FetchError(`That doesn't look like a URL: ${input}`);
  }
  if (!/(^|\.)airbnb\.[a-z.]+$/i.test(u.hostname)) {
    throw new FetchError(`Expected an airbnb.com listing URL, got host ${u.hostname}`);
  }
  if (!/\/rooms\/\d+/.test(u.pathname)) {
    throw new FetchError(
      `Expected a listing URL like https://www.airbnb.com/rooms/<id>, got ${input}`
    );
  }
  // strip tracking params, force www + en locale for stable embedded data
  return `https://www.airbnb.com/rooms/${listingIdFromUrl(input)}?locale=en`;
}

export interface FetchResult {
  html: string;
  listing: Listing;
}

export async function fetchListingHtml(url: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(30_000),
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Cache-Control": "no-cache",
      },
    });
  } catch (err: any) {
    throw new FetchError(`Network error while fetching the listing: ${err?.message ?? err}`);
  }
  if (!res.ok) {
    throw new FetchError(`Airbnb responded with HTTP ${res.status} ${res.statusText}`);
  }
  return await res.text();
}

export async function fetchListing(input: string): Promise<FetchResult> {
  const url = validateListingUrl(input);
  const html = await fetchListingHtml(url);
  const state = extractDeferredState(html);
  const { pdp, node } = findPdp(state);
  const listing = normalizeListing(pdp, node, url);
  return { html, listing };
}
