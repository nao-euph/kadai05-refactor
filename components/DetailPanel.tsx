import { useEffect, useRef, useState } from "react";
import type { Film, Media, MyEntry, MyStatus } from "../types";
import { askGemini, findCachedExplanation, loadMedia } from "../lib/api";
import { readStorage, STORAGE_KEYS } from "../lib/storage";
import { Icon } from "./Icon";

interface Props {
  film: Film;
  entry: MyEntry | undefined;
  onBack: () => void;
  onStatus: (status: MyStatus) => void;
  onRating: (value: number) => void;
  onMemo: (value: string) => void;
}

// 詳細の画面(ポスター・予告編・Wikipedia・AI解説・自分の記録)
export function DetailPanel({ film, entry, onBack, onStatus, onRating, onMemo }: Props) {
  const [media, setMedia] = useState<Media | null>(null);
  const [ai, setAi] = useState<{ text: string; status: string; error: boolean; busy: boolean }>({ text: "", status: "", error: false, busy: false });
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // 映画が変わったら、画像・概要を取りに行く(古い結果は捨てる)
  useEffect(() => {
    let cancelled = false;
    setMedia(null);
    setAi({ text: "", status: "", error: false, busy: false });
    if (tickRef.current) {
      clearInterval(tickRef.current);
    }
    loadMedia(film).then((result) => {
      if (!cancelled) {
        setMedia(result);
      }
    });
    rootRef.current?.parentElement?.scrollTo({ top: 0 });
    return () => {
      cancelled = true;
    };
  }, [film.id]);

  const ask = async () => {
    const cached = findCachedExplanation(film);
    if (cached) {
      setAi({ text: cached, status: "", error: false, busy: false });
      return;
    }
    if (!readStorage(STORAGE_KEYS.gemini)) {
      setAi({ text: "", status: "AI解説は、管理用の設定(右上の歯車ボタン)でGeminiのキーを保存すると使えます。", error: true, busy: false });
      return;
    }
    const startedAt = Date.now();
    setAi({ text: "", status: "", error: false, busy: true });
    tickRef.current = setInterval(() => {
      setAi((current) => ({
        ...current,
        status: "AIが考えています... " + Math.round((Date.now() - startedAt) / 1000) + "秒経過(混んでいるときは別のモデルに切り替えながら再試行します)",
      }));
    }, 1000);
    try {
      const text = await askGemini(film);
      setAi({ text, status: "", error: false, busy: false });
    } catch (error) {
      console.error(error);
      setAi({ text: "", status: "AI解説を取得できませんでした(" + (error as Error).message + ")。キー・モデル名・ネット接続を確認してください。", error: true, busy: false });
    } finally {
      if (tickRef.current) {
        clearInterval(tickRef.current);
      }
    }
  };

  const poster = media ? (media.tmdb && media.tmdb.poster) || (media.wiki && media.wiki.thumb) || (media.itunes && media.itunes.poster) || "" : "";
  const trailerKey = media && media.tmdb ? media.tmdb.trailerKey : "";
  const preview = media && media.itunes ? media.itunes.preview : "";
  const hasTrailer = Boolean(trailerKey || preview);
  const notes: string[] = [];
  if (media) {
    if (!poster) notes.push("画像は見つかりませんでした。");
    if (!hasTrailer) notes.push("この場で見られる予告編はありませんでした(下のYouTubeリンクから探せます)。");
    if (media.failed) notes.push("一部の情報を取得できませんでした。");
  }
  const status = entry ? entry.status : "";
  const rating = entry ? entry.rating : 0;

  return (
    <div id="detail" className="detail" ref={rootRef}>
      <button id="back" className="back" type="button" onClick={onBack}>
        <Icon name="back" />
        一覧に戻る
      </button>
      <h2 id="d-name">{film.title}</h2>
      <p id="d-meta" className="meta">
        {film.year}年公開 / {film.genre}
      </p>
      <div className="my-box" role="group" aria-label="自分の記録">
        <button id="btn-seen" className="chip" type="button" aria-pressed={status === "seen"} onClick={() => onStatus("seen")}>
          <Icon name="check" />
          観た
        </button>
        <button id="btn-want" className="chip" type="button" aria-pressed={status === "want"} onClick={() => onStatus("want")}>
          <Icon name="bookmark" />
          観たい
        </button>
        <span id="stars" className="stars" aria-label="評価" hidden={status !== "seen"}>
          {[1, 2, 3, 4, 5].map((i) => (
            <button key={i} type="button" className={i <= rating ? "on" : ""} aria-label={"星" + i + "つ"} onClick={() => onRating(i)}>
              <Icon name="star" />
            </button>
          ))}
        </span>
      </div>
      <textarea
        id="memo"
        className="memo"
        rows={2}
        maxLength={300}
        placeholder="ひとことメモ(観た感想など)"
        hidden={!status}
        value={entry ? entry.memo : ""}
        onChange={(e) => onMemo(e.target.value)}
      />
      <div className="places">
        <p>
          <span className="dot prod"></span>作った国: <strong id="d-prod">{film.prod.name}</strong>
        </p>
        <p>
          <span className="dot setting"></span>舞台: <strong id="d-setting">{film.setting.name}</strong>
        </p>
      </div>
      <p id="d-summary" className="summary">
        {film.summary}
      </p>

      <div id="media-box" className="media-box">
        <img id="d-poster" className="poster" alt={poster ? film.title + "の画像" : ""} src={poster || undefined} hidden={!poster} />
        <div id="d-trailer" className="trailer">
          {trailerKey ? (
            <iframe
              src={"https://www.youtube-nocookie.com/embed/" + encodeURIComponent(trailerKey)}
              title={film.title + "の予告編"}
              allow="encrypted-media; picture-in-picture"
              allowFullScreen
            />
          ) : preview ? (
            <video src={preview} controls preload="none" poster={poster || undefined} />
          ) : null}
        </div>
      </div>
      <p id="media-status" className="status" role="status">
        {media ? notes.join(" ") : "画像・概要を取得しています..."}
      </p>

      <button id="ask-ai" type="button" disabled={ai.busy} onClick={ask}>
        <Icon name="sparkles" />
        <span>AIに聞く:舞台の場所と時代・見どころ</span>
      </button>
      <p id="ai-status" className={"status" + (ai.error ? " error" : "")} role="status">
        {ai.status}
      </p>
      <div id="ai-box" className="ai-box" hidden={!ai.text}>
        <p className="ai-label">AIによる解説(誤りを含む場合があります。事実は確認してください)</p>
        <p id="ai-text" className="ai-text">
          {ai.text}
        </p>
      </div>

      <div id="wiki-box" className="wiki-box" hidden={!(media && media.wiki && media.wiki.extract)}>
        <p className="ai-label">Wikipedia(MediaWiki API)より</p>
        <p id="wiki-text">{media && media.wiki ? media.wiki.extract : ""}</p>
        <p className="wiki-row">
          <a
            id="d-wiki"
            href={media && media.wiki ? "https://ja.wikipedia.org/wiki/" + encodeURIComponent(media.wiki.title) : "#"}
            target="_blank"
            rel="noopener noreferrer"
          >
            {media && media.wiki ? "記事「" + media.wiki.title + "」を開いて、作品が合っているか確認する" : "記事を開いて確認する"}
          </a>
        </p>
      </div>

      <p className="wiki-row">
        <a
          id="d-youtube"
          className="play-link"
          href={"https://www.youtube.com/results?search_query=" + encodeURIComponent(film.title + " 予告編")}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="play" fill />
          YouTubeで予告編を探す
        </a>
      </p>
    </div>
  );
}
