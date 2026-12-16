"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Film, GlobePoint, Mode, MyEntry, MyFilter, MyList, MyStatus, PlaceFilter, PovRequest } from "../types";
import { FILM_CACHE_KEY, MYLIST_KEY, STORAGE_KEYS, readStorage, writeStorage } from "../lib/storage";
import { GENRE_COLORS } from "../lib/data";
import { buildPoints, distanceKm } from "../lib/geo";
import { clearMediaCache, importFilm, loadWorldPage } from "../lib/api";
import { Icon } from "./Icon";
import { GlobeView } from "./GlobeView";
import { FlatMap } from "./FlatMap";
import { SettingsPanel } from "./SettingsPanel";
import { Insights } from "./Insights";
import { ListPanel } from "./ListPanel";
import { DetailPanel } from "./DetailPanel";

// 映画の座標の部分だけを取り出して保存する(余計なものを保存しない)
function snapshotFilm(film: Film): Film {
  return {
    ...film,
    prod: { name: film.prod.name, lat: film.prod.lat, lng: film.prod.lng },
    setting: { name: film.setting.name, lat: film.setting.lat, lng: film.setting.lng, missing: film.setting.missing },
  };
}

function loadMyList(): MyList {
  try {
    return JSON.parse(readStorage(MYLIST_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function csvCell(value: unknown): string {
  return '"' + String(value === undefined || value === null ? "" : value).replace(/"/g, '""') + '"';
}

function buildCsv(myList: MyList): string {
  const rows: unknown[][] = [["題名", "公開年", "状態", "評価(★)", "メモ", "作った国", "舞台"]];
  Object.values(myList).forEach((entry) => {
    const film = entry.film;
    rows.push([
      film.title, film.year, entry.status === "seen" ? "観た" : "観たい", entry.rating || "", entry.memo || "",
      film.prod ? film.prod.name : "", film.setting && !film.setting.missing ? film.setting.name : "",
    ]);
  });
  return "﻿" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function App() {
  // ===== 状態(画面の「いま」を表すデータ。変わると画面が自動で描き直される) =====
  const [films, setFilms] = useState<Film[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("prod");
  const [view, setView] = useState<"globe" | "flat">("globe");
  const [activeGenre, setActiveGenre] = useState("すべて");
  const [searchTerm, setSearchTerm] = useState("");
  const [myFilter, setMyFilter] = useState<MyFilter>("all");
  const [placeFilter, setPlaceFilter] = useState<PlaceFilter | null>(null);
  const [myList, setMyList] = useState<MyList>(loadMyList);
  const [mapsKey, setMapsKey] = useState(() => readStorage(STORAGE_KEYS.maps));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [setupStatus, setSetupStatus] = useState({ text: "", error: false });
  const [loadStatus, setLoadStatus] = useState({ text: "", error: false });
  const [loadingMore, setLoadingMore] = useState(false);
  const [showLoadMore, setShowLoadMore] = useState(false);
  const [povRequest, setPovRequest] = useState<PovRequest | null>(null);
  const [globeReady, setGlobeReady] = useState(false);
  const [globeFailed, setGlobeFailed] = useState(false);

  const filmsRef = useRef<Film[]>([]);
  const nextPage = useRef(1);
  const initialPicked = useRef(false);

  // 自分のリストは、変わるたびにこのブラウザに保存する
  useEffect(() => {
    writeStorage(MYLIST_KEY, JSON.stringify(myList));
  }, [myList]);

  // ===== 映画の追加・保存 =====
  const addFilms = (list: Film[]) => {
    const ids = new Set(filmsRef.current.map((f) => f.id));
    const fresh = list.filter((f) => !ids.has(f.id));
    if (fresh.length) {
      filmsRef.current = [...filmsRef.current, ...fresh];
      setFilms(filmsRef.current);
    }
  };

  const saveFilmCache = () => {
    writeStorage(FILM_CACHE_KEY, JSON.stringify({ page: nextPage.current, films: filmsRef.current.map(snapshotFilm) }));
  };

  const loadMore = async (pages: number) => {
    setLoadingMore(true);
    setLoadStatus({ text: "世界の名作を読み込んでいます(TMDB・Wikidata)...", error: false });
    try {
      for (let i = 0; i < pages; i += 1) {
        addFilms(await loadWorldPage(nextPage.current, new Set(filmsRef.current.map((f) => f.id))));
        nextPage.current += 1;
      }
      setLoadStatus({ text: filmsRef.current.length + "作品を読み込みました。", error: false });
      saveFilmCache();
    } catch (error) {
      console.error(error);
      setLoadStatus({ text: "読み込めませんでした(" + (error as Error).message + ")。", error: true });
    }
    setLoadingMore(false);
  };

  // 起動時に1回だけ: 自分のリストの映画 → 保存済みの一覧 → なければTMDBから集める
  useEffect(() => {
    addFilms(Object.values(loadMyList()).map((entry) => entry.film).filter(Boolean));
    setShowLoadMore(true);
    try {
      const data = JSON.parse(readStorage(FILM_CACHE_KEY) || "null");
      if (data && Array.isArray(data.films) && data.films.length) {
        addFilms(data.films);
        nextPage.current = data.page || 2;
        setLoadStatus({ text: filmsRef.current.length + "作品を表示中(「もっと読み込む」で追加できます)", error: false });
        return;
      }
    } catch (error) {
      console.error(error);
    }
    if (!readStorage(STORAGE_KEYS.tmdb)) {
      setShowLoadMore(false);
      setLoadStatus({ text: "右上の歯車ボタンでTMDBのキーを保存して、画面を更新すると、世界の名作が自動で並びます。", error: false });
      return;
    }
    loadMore(4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 地球儀の準備ができて、映画があるときに、最初の1作品を選んで弧が回る画面を見せる
  useEffect(() => {
    if (initialPicked.current || !globeReady || !films.length || selectedId) {
      return;
    }
    initialPicked.current = true;
    setSelectedId((films.find((film) => !film.setting.missing) || films[0]).id);
  }, [globeReady, films, selectedId]);

  // 地球儀を出せなかったときは、キーがあれば平面の地図に切り替える
  useEffect(() => {
    if (globeFailed && mapsKey) {
      setView("flat");
    }
  }, [globeFailed, mapsKey]);

  // ===== 表示する映画を決める =====
  const term = searchTerm.trim().toLowerCase();
  const visibleFilms = useMemo(
    () =>
      films.filter((film) => {
        const genreOk = activeGenre === "すべて" || film.genre === activeGenre;
        const searchOk = !term || film.title.toLowerCase().includes(term);
        const myOk = myFilter === "all" || (myList[film.id] && myList[film.id].status === myFilter);
        const placeOk = !placeFilter || (film[placeFilter.kind].lat + "," + film[placeFilter.kind].lng === placeFilter.key);
        return genreOk && searchOk && myOk && placeOk;
      }),
    [films, activeGenre, term, myFilter, myList, placeFilter]
  );
  const points = useMemo(() => buildPoints(films, visibleFilms, mode, selectedId, placeFilter), [films, visibleFilms, mode, selectedId, placeFilter]);
  const selectedFilm = useMemo(() => films.find((film) => film.id === selectedId) || null, [films, selectedId]);

  // ===== 操作 =====
  const selectFilm = (id: string) => setSelectedId(id);
  const backToList = () => setSelectedId(null);

  const onPointClick = (point: GlobePoint) => {
    if (point.count > 1) {
      setPlaceFilter({ kind: point.kind, key: point.key as string, name: point.place });
      setSelectedId(null);
      setPovRequest({ lat: point.lat, lng: point.lng, altitude: 0.9, ms: 1000 });
    } else {
      selectFilm(point.id);
    }
  };

  const clearPlace = () => {
    setPlaceFilter(null);
    setPovRequest({ altitude: 2.2, ms: 800 });
  };

  const setMyStatus = (film: Film, status: MyStatus) => {
    setMyList((prev) => {
      const next = { ...prev };
      if (prev[film.id] && prev[film.id].status === status) {
        delete next[film.id];
      } else {
        const old = prev[film.id];
        next[film.id] = { status, rating: status === "seen" ? (old ? old.rating || 0 : 0) : 0, memo: old ? old.memo || "" : "", film: snapshotFilm(film) };
      }
      return next;
    });
  };

  const setRating = (film: Film, value: number) => {
    setMyList((prev) => {
      const current = prev[film.id];
      const same = current && current.rating === value;
      const entry: MyEntry = { status: "seen", rating: same ? 0 : value, memo: current ? current.memo || "" : "", film: snapshotFilm(film) };
      return { ...prev, [film.id]: entry };
    });
  };

  const setMemo = (film: Film, value: string) => {
    setMyList((prev) => (prev[film.id] ? { ...prev, [film.id]: { ...prev[film.id], memo: value } } : prev));
  };

  const saveKeys = (keys: { maps: string; gemini: string; model: string; tmdb: string }) => {
    if (!keys.maps) {
      setSetupStatus({ text: "Googleマップのキーを入力してください。", error: true });
      setSettingsOpen(true);
      return;
    }
    writeStorage(STORAGE_KEYS.maps, keys.maps);
    writeStorage(STORAGE_KEYS.gemini, keys.gemini);
    writeStorage(STORAGE_KEYS.model, keys.model);
    writeStorage(STORAGE_KEYS.tmdb, keys.tmdb);
    clearMediaCache();
    setMapsKey(keys.maps);
  };

  const onMapStatus = (text: string, error: boolean) => {
    setSetupStatus({ text, error });
    if (error) {
      setSettingsOpen(true);
    } else if (text.includes("表示しました")) {
      setSettingsOpen(false);
    }
  };

  const importOne = async (tmdbId: number) => {
    const id = "tmdb-" + tmdbId;
    if (!filmsRef.current.some((f) => f.id === id)) {
      addFilms([await importFilm(tmdbId)]);
      saveFilmCache();
    }
    selectFilm(id);
  };

  const exportCsv = () => {
    const blob = new Blob([buildCsv(myList)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "movie-map-my-list.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  const randomPick = () => {
    const pool = films.filter((film) => !film.setting.missing && !(myList[film.id] && myList[film.id].status === "seen"));
    if (pool.length) {
      selectFilm(pool[Math.floor(Math.random() * pool.length)].id);
    }
  };

  // 経路のラベル(選んだ映画の「作った国 → 舞台」)
  const routeKm = selectedFilm && !selectedFilm.setting.missing ? distanceKm(selectedFilm.prod, selectedFilm.setting) : 0;

  return (
    <>
      <header className="header">
        <h1>
          <Icon name="film" />
          <span>映画マップ</span>
        </h1>
        <p className="lead">その映画は「どこで作られた」のか、「どこが舞台」なのか。2つの場所を地図で見比べます。</p>
      </header>

      <button
        id="gear"
        className="gear"
        type="button"
        aria-label="管理用の設定を開く"
        aria-expanded={settingsOpen}
        title="管理用の設定"
        onClick={() => setSettingsOpen(!settingsOpen)}
      >
        <Icon name="gear" />
      </button>

      <SettingsPanel hidden={!settingsOpen} status={setupStatus} onSave={saveKeys} />

      <main className="main">
        <section className="map-area">
          <div className="toolbar">
            <div className="view-box segmented" role="group" aria-label="表示の形">
              <span className="mode-label">見え方:</span>
              <button id="view-globe" className="chip" type="button" aria-pressed={view === "globe"} disabled={globeFailed} onClick={() => setView("globe")}>
                <Icon name="globe" />
                地球儀
              </button>
              <button id="view-flat" className="chip" type="button" aria-pressed={view === "flat"} onClick={() => setView("flat")}>
                <Icon name="map" />
                平面の地図
              </button>
            </div>

            <button id="random-pick" className="random-btn" type="button" onClick={randomPick}>
              <Icon name="dice" />
              今日の1本
            </button>

            <div className="mode-box segmented" role="group" aria-label="地図に出す場所">
              <span className="mode-label">ピンの場所:</span>
              <button id="mode-prod" className="chip" type="button" aria-pressed={mode === "prod"} onClick={() => setMode("prod")}>
                <i className="pdot prod"></i>作った国
              </button>
              <button id="mode-setting" className="chip" type="button" aria-pressed={mode === "setting"} onClick={() => setMode("setting")}>
                <i className="pdot setting"></i>舞台になった場所
              </button>
            </div>
          </div>

          <div className="map-wrap">
            <GlobeView
              points={points}
              selectedFilm={selectedFilm}
              mode={mode}
              myList={myList}
              hidden={view !== "globe"}
              povRequest={povRequest}
              onPointClick={onPointClick}
              onReady={() => setGlobeReady(true)}
              onFail={() => setGlobeFailed(true)}
            />
            <FlatMap
              mapsKey={mapsKey}
              points={points}
              selectedFilm={selectedFilm}
              mode={mode}
              myList={myList}
              hidden={view !== "flat"}
              onPointClick={onPointClick}
              onStatus={onMapStatus}
            />
            <div id="route-label" className="route-label" hidden={!selectedFilm}>
              {selectedFilm && (
                <>
                  <strong>{selectedFilm.title}</strong>
                  {" / 作った国: " + selectedFilm.prod.name + " → 舞台: " + selectedFilm.setting.name +
                    (routeKm >= 50 ? "(約" + Math.round(routeKm / 100) * 100 + "km離れています)" : routeKm > 0 ? "(ほぼ同じ場所)" : "")}
                </>
              )}
            </div>
            <p className="map-hint">ドラッグで回す / ホイールで拡大 / ピンをクリックすると右に詳しい情報が出ます</p>
          </div>

          <div className="controls">
            <div id="genre-filter" className="chips" role="group" aria-label="ジャンルで絞り込む">
              {["すべて", ...Object.keys(GENRE_COLORS)].map((genre) => (
                <button
                  key={genre}
                  type="button"
                  className="chip"
                  style={GENRE_COLORS[genre] ? { borderColor: GENRE_COLORS[genre] } : undefined}
                  aria-pressed={activeGenre === genre}
                  onClick={() => setActiveGenre(genre)}
                >
                  {genre}
                </button>
              ))}
            </div>
            <p id="count" className="note">
              {visibleFilms.length}作品を表示中(全{films.length}作品)
            </p>
          </div>

          <Insights films={films} myList={myList} onSelect={selectFilm} />
        </section>

        <aside className="info" id="info" aria-live="polite">
          {selectedFilm ? (
            <DetailPanel
              film={selectedFilm}
              entry={myList[selectedFilm.id]}
              onBack={backToList}
              onStatus={(status) => setMyStatus(selectedFilm, status)}
              onRating={(value) => setRating(selectedFilm, value)}
              onMemo={(value) => setMemo(selectedFilm, value)}
            />
          ) : (
            <ListPanel
              films={films}
              visibleFilms={visibleFilms}
              myList={myList}
              selectedId={selectedId}
              searchTerm={searchTerm}
              myFilter={myFilter}
              placeFilter={placeFilter}
              loadStatus={loadStatus}
              loadingMore={loadingMore}
              showLoadMore={showLoadMore}
              onSearch={setSearchTerm}
              onSelect={selectFilm}
              onMyFilter={setMyFilter}
              onClearPlace={clearPlace}
              onLoadMore={() => loadMore(2)}
              onImport={importOne}
              onExportCsv={exportCsv}
            />
          )}
        </aside>
      </main>

      <footer className="footer">
        <p>地図: Google Maps / 解説: Gemini API / 概要: Wikipedia(MediaWiki API) / 画像・予告: iTunes Search API、TMDB / 舞台の場所: Wikidata</p>
        <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
      </footer>
    </>
  );
}
