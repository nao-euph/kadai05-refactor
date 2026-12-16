// ===== 設定(キーはこのブラウザの中にだけ保存します。コードには書きません) =====
export const STORAGE_KEYS = {
  maps: "moviemap.mapsKey",
  gemini: "moviemap.geminiKey",
  model: "moviemap.model",
  tmdb: "moviemap.tmdbKey",
} as const;

export const MYLIST_KEY = "moviemap.mylist";
export const FILM_CACHE_KEY = "moviemap.films";

export function readStorage(key: string): string {
  try {
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

export function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 保存できない環境でも、そのまま使えるようにする
  }
}

// 音楽マップで保存済みのキーを、初回だけ新しい名前へコピーする(音楽マップ側はそのまま残る)
export function migrateOldKeys(): void {
  const oldKeys = { maps: "musicmap.mapsKey", gemini: "musicmap.geminiKey", model: "musicmap.model" } as const;
  (Object.keys(oldKeys) as (keyof typeof oldKeys)[]).forEach((name) => {
    try {
      const old = localStorage.getItem(oldKeys[name]);
      if (!localStorage.getItem(STORAGE_KEYS[name]) && old) {
        localStorage.setItem(STORAGE_KEYS[name], old);
      }
    } catch {
      // 使えない環境では何もしない
    }
  });
}
