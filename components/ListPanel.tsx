import { useEffect, useState } from "react";
import type { Film, MyFilter, MyList, PlaceFilter } from "../types";
import { GENRE_COLORS } from "../lib/data";
import { readStorage, STORAGE_KEYS } from "../lib/storage";
import { searchTmdb } from "../lib/api";
import { Icon } from "./Icon";

interface Props {
  films: Film[];
  visibleFilms: Film[];
  myList: MyList;
  selectedId: string | null;
  searchTerm: string;
  myFilter: MyFilter;
  placeFilter: PlaceFilter | null;
  loadStatus: { text: string; error: boolean };
  loadingMore: boolean;
  showLoadMore: boolean;
  onSearch: (value: string) => void;
  onSelect: (id: string) => void;
  onMyFilter: (value: MyFilter) => void;
  onClearPlace: () => void;
  onLoadMore: () => void;
  onImport: (tmdbId: number) => Promise<void>;
  onExportCsv: () => void;
}

const NO_TMDB = "右上の歯車ボタンでTMDBのキーを保存すると、世界の映画から探せます。";

// 一覧の画面(検索・自分のリスト・映画の一覧)
export function ListPanel(p: Props) {
  const term = p.searchTerm.trim();
  const hasMy = Object.keys(p.myList).length > 0;
  const seen = Object.values(p.myList).filter((e) => e.status === "seen");
  const want = Object.values(p.myList).filter((e) => e.status === "want");
  const rated = seen.filter((e) => e.rating);
  const average = rated.length ? (rated.reduce((sum, e) => sum + e.rating, 0) / rated.length).toFixed(1) : "";

  // 世界の映画から探す(TMDB)
  const [worldResults, setWorldResults] = useState<{ id: number; title: string; year: string }[]>([]);
  const [worldStatus, setWorldStatus] = useState({ text: "", error: false });
  useEffect(() => {
    setWorldResults([]);
    setWorldStatus({ text: readStorage(STORAGE_KEYS.tmdb) ? "" : NO_TMDB, error: false });
  }, [term]);

  const searchWorld = async () => {
    if (!term) {
      return;
    }
    setWorldResults([]);
    if (!readStorage(STORAGE_KEYS.tmdb)) {
      setWorldStatus({ text: NO_TMDB, error: false });
      return;
    }
    setWorldStatus({ text: "探しています...", error: false });
    try {
      const hits = await searchTmdb(term);
      setWorldResults(hits);
      setWorldStatus({ text: hits.length ? "追加したい映画を選んでください。" : "見つかりませんでした。", error: false });
    } catch (error) {
      setWorldStatus({ text: "検索できませんでした(" + (error as Error).message + ")", error: true });
    }
  };

  const importOne = async (id: number) => {
    setWorldStatus({ text: "TMDBとWikidataから場所のデータを集めています...", error: false });
    try {
      await p.onImport(id);
      setWorldStatus({ text: "追加しました(場所のデータ: TMDB・Wikidata。正しいか確認してください)", error: false });
    } catch (error) {
      console.error(error);
      setWorldStatus({ text: "追加できませんでした(" + (error as Error).message + ")", error: true });
    }
  };

  const emptyNote = p.visibleFilms.length === 0 && p.films.length > 0 ? "この条件に合う映画はまだありません。" : p.loadStatus.text;
  const searchNote = term
    ? "「" + term + "」: " + p.visibleFilms.length + "作品が見つかりました(Enterで先頭を開く)"
    : "地図のピン、または下の一覧から選んでください。";

  const myChips: { value: MyFilter; label: string; icon?: string }[] = [
    { value: "all", label: "すべて" },
    { value: "seen", label: "観た", icon: "check" },
    { value: "want", label: "観たい", icon: "bookmark" },
  ];

  return (
    <div id="list-view">
      <h2>映画を選ぶ</h2>
      <label className="search-label" htmlFor="search">
        映画名で探す
      </label>
      <input
        id="search"
        className="search"
        type="search"
        placeholder="例: ローマ、タイタニック"
        autoComplete="off"
        value={p.searchTerm}
        onChange={(e) => p.onSearch(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && p.visibleFilms[0]) {
            p.onSelect(p.visibleFilms[0].id);
          }
        }}
      />
      <p id="search-status" className="note">
        {searchNote}
      </p>
      <div id="my-filter" className="chips my-filter segmented" role="group" aria-label="自分のリストで絞り込む">
        {myChips.map((chip) => (
          <button key={chip.value} type="button" className="chip" aria-pressed={p.myFilter === chip.value} onClick={() => p.onMyFilter(chip.value)}>
            {chip.icon && <Icon name={chip.icon} />}
            {chip.label}
          </button>
        ))}
      </div>
      <p id="my-count" className="note">
        観た {seen.length}本 / 観たい {want.length}本{average ? " / 平均評価 " + average : ""}
      </p>
      <button id="export-csv" className="export-btn" type="button" hidden={!hasMy} onClick={p.onExportCsv}>
        <Icon name="download" />
        記録をCSVで書き出す
      </button>
      <button id="place-chip" className="place-chip" type="button" hidden={!p.placeFilter} onClick={p.onClearPlace}>
        <Icon name="pin" />
        <span>{p.placeFilter ? p.placeFilter.name + " の映画だけ表示中(" + p.visibleFilms.length + "本)・解除" : ""}</span>
        <Icon name="x" />
      </button>
      <div id="world-box" className="world-box" hidden={!term}>
        <button id="world-search" className="world-btn" type="button" onClick={searchWorld}>
          <Icon name="search" />
          <span>世界の映画から「{term}」を探す</span>
        </button>
        <p id="world-status" className={"note" + (worldStatus.error ? " error" : "")} role="status">
          {worldStatus.text}
        </p>
        <ul id="world-results" className="list">
          {worldResults.map((hit) => (
            <li key={hit.id}>
              <button type="button" onClick={() => importOne(hit.id)}>
                {hit.title}({hit.year})
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p id="load-status" className={"note" + (p.loadStatus.error ? " error" : "")} role="status">
        {emptyNote}
      </p>
      <ul id="list" className="list">
        {p.visibleFilms.map((film) => (
          <li key={film.id}>
            <button
              type="button"
              className={film.id === p.selectedId ? "active" : undefined}
              data-my={p.myList[film.id] ? p.myList[film.id].status : undefined}
              style={{ borderLeft: "6px solid " + (GENRE_COLORS[film.genre] || "#888") }}
              onClick={() => p.onSelect(film.id)}
            >
              {film.title}({film.year})
            </button>
          </li>
        ))}
      </ul>
      <button id="load-more" className="world-btn more-btn" type="button" hidden={!p.showLoadMore} disabled={p.loadingMore} onClick={p.onLoadMore}>
        <Icon name="plus" />
        もっと世界の名作を読み込む
      </button>
    </div>
  );
}
