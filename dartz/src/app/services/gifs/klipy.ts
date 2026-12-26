import { ChatGif } from "../../utils/chat";

/**
 * GIF search by KLIPY, which kept the API of Tenor (shut down in June 2026).
 * Their terms require that the browser calls them directly and loads the GIFs from
 * the addresses they return, so there is no proxy and the key is public by design.
 */
const API_KEY = process.env.NEXT_PUBLIC_KLIPY_API_KEY?.trim() ?? "";
const API_URL = "https://api.klipy.com/v2";
const PAGE_SIZE = 24;

/** Without a key the app has no GIF button. */
export const GIFS_ENABLED = API_KEY !== "";

export interface GifResult {
  id: string;
  /** Small version for the picker. */
  previewUrl: string;
  gif: ChatGif;
}

export interface GifPage {
  results: GifResult[];
  /** Pass on to get the next page; null at the end. */
  next: string | null;
}

interface Media {
  url: string;
  dims: number[];
}

function pickFormat(formats: Record<string, Media | undefined> | undefined, names: string[]): Media | undefined {
  return names
    .map((name) => formats?.[name])
    .find((m): m is Media => !!m?.url && m.dims?.[0] > 0 && m.dims?.[1] > 0);
}

/** Keeps the order of the results; entries without a usable GIF are left out. */
export function toGifPage(response: any): GifPage {
  const results: GifResult[] = [];
  for (const item of response?.results ?? []) {
    const preview = pickFormat(item?.media_formats, ["tinygif", "nanogif", "mediumgif", "gif"]);
    const full = pickFormat(item?.media_formats, ["mediumgif", "tinygif", "gif"]);
    if (!preview || !full) continue;
    results.push({
      id: String(item.id),
      previewUrl: preview.url,
      gif: {
        url: full.url,
        title: String(item.content_description || item.title || "").slice(0, 200) || null,
        width: Math.round(full.dims[0]),
        height: Math.round(full.dims[1]),
      },
    });
  }
  return { results, next: response?.next ? String(response.next) : null };
}

function urlFor(endpoint: string, params: Record<string, string>): string {
  const [language, country] = navigator.language.split("-");
  const query = new URLSearchParams({ key: API_KEY, ...params });
  if (country?.length === 2) {
    query.set("country", country.toUpperCase());
    query.set("locale", `${language}_${country.toUpperCase()}`);
  }
  return `${API_URL}/${endpoint}?${query}`;
}

/** Search results, or what is popular right now for an empty search. */
export async function findGifs(search: string, pos: string | null, signal: AbortSignal): Promise<GifPage> {
  const url = urlFor(search ? "search" : "featured", {
    ...(search && { q: search }),
    ...(pos && { pos }),
    limit: String(PAGE_SIZE),
    media_filter: "tinygif,mediumgif,gif",
    contentfilter: "medium",
  });
  const response = await fetch(url, { signal, credentials: "omit" });
  if (!response.ok) throw new Error(`The GIF search answered ${response.status}`);
  return toGifPage(await response.json());
}

/** Tells KLIPY which GIF was used, which improves their results. */
export function registerGifShare(id: string, search: string): void {
  fetch(urlFor("registershare", { id, ...(search && { q: search }) }), { credentials: "omit" }).catch(() => {});
}
