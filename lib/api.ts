import type { Film, Media, Place } from "../types";
import { readStorage, STORAGE_KEYS, writeStorage } from "./storage";
import { AI_CACHE } from "./aiCache";

// ===== 共通 =====
export async function fetchJson(url: string, options?: RequestInit): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal, ...(options || {}) });
    if (!response.ok) {
      throw new Error("HTTP " + response.status);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function normalizeTitle(text: unknown): string {
  return String(text || "").replace(/[\s・:：!！?？「」『』()()\-ー]/g, "").toLowerCase();
}

// ===== 画像・概要(iTunes / MediaWiki / TMDB) =====
async function fetchItunes(film: Film) {
  const url = "https://itunes.apple.com/search?term=" + encodeURIComponent(film.title) + "&country=jp&media=all&limit=15";
  const data = await fetchJson(url);
  const want = normalizeTitle(film.title);
  const hit = (data.results || []).find((item: any) => {
    if (item.kind !== "feature-movie") {
      return false;
    }
    const name = normalizeTitle(item.trackName);
    const yearText = String(item.releaseDate || "").slice(0, 4);
    const yearOk = !yearText || Math.abs(Number(yearText) - film.year) <= 2;
    return yearOk && name && (name.includes(want) || want.includes(name));
  });
  if (!hit) {
    return null;
  }
  return {
    poster: hit.artworkUrl100 ? String(hit.artworkUrl100).replace("100x100bb", "400x400bb") : "",
    preview: hit.previewUrl || "",
  };
}

async function fetchWiki(film: Film) {
  const url =
    "https://ja.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1" +
    "&titles=" + encodeURIComponent(film.wiki || film.title) +
    "&prop=extracts|pageimages&exintro=1&explaintext=1&exsentences=3&piprop=thumbnail&pithumbsize=400";
  const data = await fetchJson(url);
  const pages: any[] = data.query && data.query.pages ? Object.values(data.query.pages) : [];
  const page = pages[0];
  if (!page || page.missing !== undefined) {
    return null;
  }
  return {
    title: String(page.title),
    extract: String(page.extract || ""),
    thumb: page.thumbnail ? String(page.thumbnail.source) : "",
  };
}

async function fetchTmdb(film: Film, key: string) {
  const isToken = key.length > 40;
  const headers = isToken ? { Authorization: "Bearer " + key } : undefined;
  const auth = isToken ? "" : "&api_key=" + encodeURIComponent(key);
  const base = "https://api.themoviedb.org/3";
  const search = film.tmdbId
    ? { results: [{ id: film.tmdbId, poster_path: film.posterPath || "" }] }
    : await fetchJson(base + "/search/movie?query=" + encodeURIComponent(film.title) + "&language=ja-JP&year=" + film.year + auth, { headers });
  const hit = (search.results || [])[0];
  if (!hit) {
    return null;
  }
  let trailerKey = "";
  for (const lang of ["ja-JP", "en-US"]) {
    const videos = await fetchJson(base + "/movie/" + hit.id + "/videos?language=" + lang + auth, { headers });
    const trailer = (videos.results || []).find((v: any) => v.site === "YouTube" && v.type === "Trailer");
    if (trailer) {
      trailerKey = trailer.key;
      break;
    }
  }
  return {
    poster: hit.poster_path ? "https://image.tmdb.org/t/p/w342" + hit.poster_path : "",
    trailerKey,
  };
}

const mediaCache = new Map<string, Media>();

export function clearMediaCache(): void {
  mediaCache.clear();
}

export async function loadMedia(film: Film): Promise<Media> {
  const cached = mediaCache.get(film.id);
  if (cached) {
    return cached;
  }
  const tmdbKey = readStorage(STORAGE_KEYS.tmdb);
  const settled = await Promise.allSettled([
    fetchItunes(film),
    fetchWiki(film),
    tmdbKey ? fetchTmdb(film, tmdbKey) : Promise.resolve(null),
  ]);
  const value = <T,>(r: PromiseSettledResult<T>): T | null => (r.status === "fulfilled" ? r.value : null);
  const result: Media = {
    itunes: value(settled[0]),
    wiki: value(settled[1]),
    tmdb: value(settled[2]),
    failed: settled.some((s) => s.status === "rejected"),
  };
  mediaCache.set(film.id, result);
  return result;
}

// ===== TMDB + Wikidata(世界の映画を集める) =====
function tmdbRequest(path: string): Promise<any> {
  const key = readStorage(STORAGE_KEYS.tmdb);
  const isToken = key.length > 40;
  const url = "https://api.themoviedb.org/3" + path + (isToken ? "" : (path.includes("?") ? "&" : "?") + "api_key=" + encodeURIComponent(key));
  return fetchJson(url, isToken ? { headers: { Authorization: "Bearer " + key } } : undefined);
}

export async function searchTmdb(term: string): Promise<{ id: number; title: string; year: string }[]> {
  const data = await tmdbRequest("/search/movie?query=" + encodeURIComponent(term) + "&language=ja-JP");
  return (data.results || []).slice(0, 8).map((hit: any) => ({
    id: hit.id,
    title: hit.title,
    year: (hit.release_date || "").slice(0, 4) || "年不明",
  }));
}

async function sparql(query: string): Promise<any[]> {
  // 混んでいるときは、時間切れにして最大3回まで試す
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(query), {
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        throw new Error("Wikidata HTTP " + response.status);
      }
      return (await response.json()).results.bindings;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
  throw lastError;
}

function parsePoint(wkt: string | undefined): { lat: number; lng: number } | null {
  const match = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(wkt || "");
  return match ? { lat: Number(match[2]), lng: Number(match[1]) } : null;
}

function pickGenre(ids: number[]): string {
  const rules: [string, number[]][] = [
    ["ミュージカル・音楽", [10402]],
    ["戦争・歴史", [10752, 36]],
    ["SF・怪獣", [878]],
    ["犯罪・サスペンス", [80, 53, 9648, 27]],
    ["ファンタジー・アニメ", [14, 16, 10751]],
    ["ロマンス", [10749]],
  ];
  for (const [genre, list] of rules) {
    if (ids.some((id) => list.includes(id))) {
      return genre;
    }
  }
  return "ドラマ";
}

const LABEL = 'SERVICE wikibase:label { bd:serviceParam wikibase:language "ja,en". }';

async function findSetting(imdbId: string | undefined, tmdbId: number | string): Promise<Place | null> {
  const tries: string[] = [];
  if (imdbId) {
    tries.push('?film wdt:P345 "' + imdbId + '".');
  }
  tries.push('?film wdt:P4947 "' + tmdbId + '".');
  for (const cond of tries) {
    const rows = await sparql("SELECT ?narrLabel ?coord WHERE { " + cond + " ?film wdt:P840 ?narr. ?narr wdt:P625 ?coord. " + LABEL + " } LIMIT 3");
    const row = rows.find((item) => parsePoint(item.coord && item.coord.value));
    if (row) {
      const point = parsePoint(row.coord.value)!;
      return { name: row.narrLabel.value, lat: point.lat, lng: point.lng };
    }
  }
  return null;
}

async function findCountry(iso: string) {
  const rows = await sparql('SELECT ?coord WHERE { ?c wdt:P297 "' + iso + '". ?c wdt:P36 ?cap. ?cap wdt:P625 ?coord. ' + LABEL + " } LIMIT 1");
  return rows.length ? parsePoint(rows[0].coord.value) : null;
}

const NO_SETTING = "舞台のデータなし(Wikidataに登録がありません)";

function summaryOf(overview: string | undefined): string {
  const text = (overview || "").trim();
  return text ? text.slice(0, 110) + (text.length > 110 ? "…" : "") : "概要のデータがありません。";
}

// 映画名で探して選んだ1本を、TMDBとWikidataから Film にする
export async function importFilm(tmdbId: number): Promise<Film> {
  const detail = await tmdbRequest("/movie/" + tmdbId + "?language=ja-JP&append_to_response=external_ids");
  const year = Number((detail.release_date || "").slice(0, 4)) || 0;
  const country = (detail.production_countries || [])[0];
  const [setting, countryPoint] = await Promise.all([
    findSetting(detail.external_ids && detail.external_ids.imdb_id, tmdbId),
    country ? findCountry(country.iso_3166_1) : Promise.resolve(null),
  ]);
  if (!countryPoint) {
    throw new Error("作った国のデータが見つかりませんでした");
  }
  const countryName = new Intl.DisplayNames(["ja"], { type: "region" }).of(country.iso_3166_1);
  const prod: Place = { name: countryName + "(国の代表地点)", lat: countryPoint.lat, lng: countryPoint.lng };
  return {
    id: "tmdb-" + tmdbId,
    title: detail.title,
    year,
    genre: pickGenre((detail.genres || []).map((g: any) => g.id)),
    prod,
    setting: setting || { name: NO_SETTING, lat: prod.lat, lng: prod.lng, missing: true },
    summary: summaryOf(detail.overview),
    tmdbId,
    posterPath: detail.poster_path || "",
    custom: true,
  };
}

// TMDBの高評価リスト1ページ分を、新しい Film にして返す
export async function loadWorldPage(page: number, existingIds: Set<string>): Promise<Film[]> {
  const list = await tmdbRequest("/movie/top_rated?language=ja-JP&page=" + page);
  const movies = (list.results || []).filter((m: any) => m.release_date && (m.vote_count || 0) >= 1000 && !existingIds.has("tmdb-" + m.id));
  if (!movies.length) {
    return [];
  }
  const values = movies.map((m: any) => '"' + m.id + '"').join(" ");
  const [origins, places] = await Promise.all([
    sparql("SELECT ?tid ?iso ?coord WHERE { VALUES ?tid { " + values + " } ?film wdt:P4947 ?tid. ?film wdt:P495 ?c. ?c wdt:P297 ?iso. ?c wdt:P36 ?cap. ?cap wdt:P625 ?coord. }"),
    sparql("SELECT ?tid ?nLabel ?coord WHERE { VALUES ?tid { " + values + " } ?film wdt:P4947 ?tid. ?film wdt:P840 ?n. ?n wdt:P625 ?coord. " + LABEL + " }").catch(() => [] as any[]),
  ]);
  const regionNames = new Intl.DisplayNames(["ja"], { type: "region" });
  const films: Film[] = [];
  movies.forEach((m: any) => {
    const origin = origins.find((row) => row.tid.value === String(m.id) && parsePoint(row.coord.value));
    if (!origin) {
      return; // 作った国が分からない映画は、地図に置けないので入れない
    }
    const point = parsePoint(origin.coord.value)!;
    const prod: Place = { name: regionNames.of(origin.iso.value) + "(国の代表地点)", lat: point.lat, lng: point.lng };
    const place = places.find((row) => row.tid.value === String(m.id) && parsePoint(row.coord.value));
    const placePoint = place ? parsePoint(place.coord.value) : null;
    films.push({
      id: "tmdb-" + m.id,
      title: m.title,
      year: Number(m.release_date.slice(0, 4)),
      genre: pickGenre(m.genre_ids || []),
      prod,
      setting: place && placePoint
        ? { name: place.nLabel.value, lat: placePoint.lat, lng: placePoint.lng }
        : { name: NO_SETTING, lat: prod.lat, lng: prod.lng, missing: true },
      summary: summaryOf(m.overview),
      tmdbId: m.id,
      posterPath: m.poster_path || "",
      custom: true,
    });
  });
  return films;
}

// ===== Gemini(AI解説) =====
function buildPrompt(film: Film): string {
  return [
    "あなたは映画に詳しい案内役です。映画に詳しくない人にも伝わるよう、やさしい日本語で書いてください。",
    "次の映画について、下の4つの見出しごとに、それぞれ2〜3文で説明してください。",
    "【舞台になった場所】物語の舞台と、その場所の特徴",
    "【作られた国と背景】どの国で作られた映画か、当時の映画界や社会の様子",
    "【時代】物語の時代と、公開された時代の違い(あれば)",
    "【見どころ】初めて観る人向けの見どころ(ネタバレなし)",
    "",
    "映画: " + film.title + "(" + film.year + "年公開)",
    "作った国(目安): " + film.prod.name,
    "舞台(目安): " + film.setting.name,
    "",
    "条件: 確実に言えることだけを書き、不確かなことは書かないでください。",
    "数字や固有名詞に自信がない場合は、触れないでください。結末は書かないでください。",
    "見出しは【】付きのまま使い、Markdownの記号(*や#)は使わないでください。",
  ].join("\n");
}

// 事前保存した解説(ファイル)→ ブラウザに保存した解説、の順に探す
export function findCachedExplanation(film: Film): string {
  return AI_CACHE[film.id] || AI_CACHE[film.title] || readStorage("moviemap.ai." + film.id);
}

export async function askGemini(film: Film): Promise<string> {
  const key = readStorage(STORAGE_KEYS.gemini);
  const model = readStorage(STORAGE_KEYS.model) || "gemini-flash-latest";
  // 混んでいる(503/429)・遅いときは、軽いモデルに切り替えて試す
  const models = [model, "gemini-flash-lite-latest", model, "gemini-flash-lite-latest"];
  let response: Response | null = null;
  for (let attempt = 0; attempt < models.length; attempt += 1) {
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(models[attempt]) + ":generateContent";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 40000);
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ parts: [{ text: buildPrompt(film) }] }] }),
        signal: controller.signal,
      });
    } catch (fetchError) {
      response = null;
      if (attempt === models.length - 1) {
        const e = fetchError as Error;
        throw new Error(e.name === "AbortError" ? "時間切れ" : e.message);
      }
      continue;
    } finally {
      clearTimeout(timer);
    }
    if ((response.status === 503 || response.status === 429 || response.status === 500) && attempt < models.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      continue;
    }
    break;
  }
  if (!response || !response.ok) {
    throw new Error("HTTP " + (response ? response.status : "なし"));
  }
  const data = await response.json();
  const parts = data.candidates && data.candidates[0] && data.candidates[0].content ? data.candidates[0].content.parts || [] : [];
  const text = parts.map((part: any) => part.text || "").join("").trim();
  if (!text) {
    throw new Error("empty response");
  }
  writeStorage("moviemap.ai." + film.id, text);
  return text;
}
