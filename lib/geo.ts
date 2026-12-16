import type { Film, GlobePoint, Mode, Place, PlaceFilter, PovRequest } from "../types";

// 2点間の距離(km)
export function distanceKm(a: Place, b: Place): number {
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function placeKey(film: Film, kind: Mode): string {
  return film[kind].lat + "," + film[kind].lng;
}

// 同じ場所に複数の映画があるとピンが重なるので、渦巻き状に少しずつずらす
export function offsetPosition(allFilms: Film[], film: Film, place: Place, kind: Mode) {
  const same = allFilms.filter((item) => item[kind].lat === place.lat && item[kind].lng === place.lng);
  const index = same.findIndex((item) => item.id === film.id);
  if (index <= 0) {
    return { lat: place.lat, lng: place.lng };
  }
  const angle = index * 2.4;
  const radius = 0.5 * Math.sqrt(index);
  return { lat: place.lat + Math.sin(angle) * radius, lng: place.lng + Math.cos(angle) * radius };
}

// 同じ場所に集まった映画は1つのピンにまとめる(数に応じて大きくする)。
// 場所を選んだあとは、その場所の映画をばらして1本ずつ見せる。
export function buildPoints(
  allFilms: Film[],
  visibleFilms: Film[],
  mode: Mode,
  selectedId: string | null,
  placeFilter: PlaceFilter | null
): GlobePoint[] {
  const kind = mode;
  const films = visibleFilms.filter((film) => !(kind === "setting" && film.setting.missing));
  const points: GlobePoint[] = [];
  const groups = new Map<string, Film[]>();
  films.forEach((film) => {
    if (film.id === selectedId || placeFilter) {
      const pos = placeFilter ? offsetPosition(allFilms, film, film[kind], kind) : film[kind];
      points.push({ id: film.id, lat: pos.lat, lng: pos.lng, count: 1, title: film.title, kind, place: film[kind].name });
      return;
    }
    const key = placeKey(film, kind);
    const list = groups.get(key);
    if (list) {
      list.push(film);
    } else {
      groups.set(key, [film]);
    }
  });
  groups.forEach((list, key) => {
    const first = list[0];
    if (list.length === 1) {
      points.push({ id: first.id, lat: first[kind].lat, lng: first[kind].lng, count: 1, title: first.title, kind, place: first[kind].name });
    } else {
      points.push({ id: "group:" + key, key, lat: first[kind].lat, lng: first[kind].lng, count: list.length, title: first[kind].name, kind, place: first[kind].name });
    }
  });
  return points;
}

// 選んだ映画の「作った国」と「舞台」が両方入るように、地球儀の向きと高さを決める
export function focusView(film: Film): PovRequest {
  if (film.setting.missing) {
    return { lat: film.prod.lat, lng: film.prod.lng, altitude: 1.4, ms: 1200 };
  }
  const toRad = Math.PI / 180;
  const v = [film.prod, film.setting].map((p) => [
    Math.cos(p.lat * toRad) * Math.cos(p.lng * toRad),
    Math.cos(p.lat * toRad) * Math.sin(p.lng * toRad),
    Math.sin(p.lat * toRad),
  ]);
  const mid = [0, 1, 2].map((i) => (v[0][i] + v[1][i]) / 2);
  const lat = Math.atan2(mid[2], Math.hypot(mid[0], mid[1])) / toRad;
  const lng = Math.atan2(mid[1], mid[0]) / toRad;
  const dot = v[0][0] * v[1][0] + v[0][1] * v[1][1] + v[0][2] * v[1][2];
  const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
  return { lat, lng, altitude: Math.max(1.0, angle * 1.15 + 0.5), ms: 1200 };
}
