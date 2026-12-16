import { useState } from "react";
import { readStorage, STORAGE_KEYS } from "../lib/storage";

interface Props {
  hidden: boolean;
  status: { text: string; error: boolean };
  onSave: (keys: { maps: string; gemini: string; model: string; tmdb: string }) => void;
}

// 管理用の設定(APIキー)。入力した値は、このブラウザの中だけに保存される
export function SettingsPanel({ hidden, status, onSave }: Props) {
  const [maps, setMaps] = useState(() => readStorage(STORAGE_KEYS.maps));
  const [gemini, setGemini] = useState(() => readStorage(STORAGE_KEYS.gemini));
  const [model, setModel] = useState(() => readStorage(STORAGE_KEYS.model) || "gemini-flash-latest");
  const [tmdb, setTmdb] = useState(() => readStorage(STORAGE_KEYS.tmdb));

  return (
    <section className="settings" id="settings" hidden={hidden}>
      <h2 className="settings-title">管理用の設定(APIキー)</h2>
      <p className="note">発表する人だけが使います。キーはこのブラウザの中だけに保存され、コードやGitHubには入りません。</p>
      <div className="field">
        <label htmlFor="maps-key">Google Maps(デモキー)</label>
        <input id="maps-key" type="password" autoComplete="off" placeholder="Mapsのキーを貼り付け" value={maps} onChange={(e) => setMaps(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="gemini-key">Gemini APIキー(AI解説用・なくても使えます)</label>
        <input id="gemini-key" type="password" autoComplete="off" placeholder="Geminiのキーを貼り付け" value={gemini} onChange={(e) => setGemini(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="gemini-model">Geminiのモデル名</label>
        <input id="gemini-model" type="text" value={model} onChange={(e) => setModel(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="tmdb-key">TMDBのキー(映画の一覧に必要です)</label>
        <input id="tmdb-key" type="password" autoComplete="off" placeholder="TMDBのAPIキーまたは読み取りトークン" value={tmdb} onChange={(e) => setTmdb(e.target.value)} />
      </div>
      <button
        id="save-keys"
        type="button"
        onClick={() => onSave({ maps: maps.trim(), gemini: gemini.trim(), model: model.trim() || "gemini-flash-latest", tmdb: tmdb.trim() })}
      >
        保存して地図を表示
      </button>
      <p id="setup-status" className={"status" + (status.error ? " error" : "")} role="status">
        {status.text}
      </p>
    </section>
  );
}
