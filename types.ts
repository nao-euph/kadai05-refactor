// アプリ全体で使う「型」(データの形の約束)
export interface Place {
  name: string;
  lat: number;
  lng: number;
  missing?: boolean;
}

export interface Film {
  id: string;
  title: string;
  year: number;
  genre: string;
  prod: Place;
  setting: Place;
  summary: string;
  tmdbId?: number | string;
  posterPath?: string;
  custom?: boolean;
  wiki?: string;
}

export type Mode = "prod" | "setting";
export type MyStatus = "seen" | "want";

export interface MyEntry {
  status: MyStatus;
  rating: number;
  memo: string;
  film: Film;
}
export type MyList = Record<string, MyEntry>;

export interface GlobePoint {
  id: string;
  key?: string;
  lat: number;
  lng: number;
  count: number;
  title: string;
  kind: Mode;
  place: string;
}

export interface PlaceFilter {
  kind: Mode;
  key: string;
  name: string;
}

export interface Media {
  itunes: { poster: string; preview: string } | null;
  wiki: { title: string; extract: string; thumb: string } | null;
  tmdb: { poster: string; trailerKey: string } | null;
  failed: boolean;
}

export interface PovRequest {
  lat?: number;
  lng?: number;
  altitude: number;
  ms: number;
}

export type MyFilter = "all" | MyStatus;
