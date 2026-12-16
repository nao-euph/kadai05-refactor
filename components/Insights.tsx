import type { Film, MyList } from "../types";
import { distanceKm } from "../lib/geo";
import { Icon } from "./Icon";

interface Props {
  films: Film[];
  myList: MyList;
  onSelect: (id: string) => void;
}

const round100 = (km: number) => Math.round(km / 100) * 100;

// 発見パネル(製作地から遠い舞台のTOP5)と、観た映画の旅
export function Insights({ films, myList, onSelect }: Props) {
  const withKm = films.filter((film) => !film.setting.missing).map((film) => ({ film, km: distanceKm(film.prod, film.setting) }));
  const far = withKm.filter((item) => item.km >= 1000);
  const top5 = [...withKm].sort((a, b) => b.km - a.km).slice(0, 5);

  const seen = Object.values(myList).filter((entry) => entry.status === "seen" && entry.film);
  const countries = new Set(seen.map((entry) => entry.film.prod.name));
  const places = new Set(seen.filter((entry) => !entry.film.setting.missing).map((entry) => entry.film.setting.name));
  const noPlace = seen.filter((entry) => entry.film.setting.missing).length;
  let farthest: { km: number; title: string } | null = null;
  seen.forEach((entry) => {
    if (!entry.film.setting.missing) {
      const km = distanceKm(entry.film.prod, entry.film.setting);
      if (!farthest || km > farthest.km) {
        farthest = { km, title: entry.film.title };
      }
    }
  });

  return (
    <div className="insights">
      <section className="insight-card" aria-labelledby="ins1">
        <h3 id="ins1">
          <Icon name="compass" />
          発見: 製作地から遠い舞台の映画(全作品から)
        </h3>
        <p id="ins-ratio" className="note">
          {withKm.length
            ? "舞台が製作地から1,000km以上離れた映画: " + far.length + "本 / " + withKm.length + "本(" + Math.round((far.length / withKm.length) * 100) + "%)"
            : "データを読み込み中です..."}
        </p>
        <ol id="ins-far" className="far-list">
          {top5.map((item) => (
            <li key={item.film.id}>
              <button type="button" onClick={() => onSelect(item.film.id)}>
                <span>
                  {item.film.title}({item.film.year})
                </span>
                <span className="far-km">約{round100(item.km)}km</span>
              </button>
            </li>
          ))}
        </ol>
      </section>
      <section className="insight-card" aria-labelledby="ins2">
        <h3 id="ins2">
          <Icon name="plane" />
          観た映画の旅
        </h3>
        <div id="ins-trip">
          {!seen.length ? (
            <p className="note">映画に「観た」を付けると、観た映画の国や旅の距離がここに出ます。</p>
          ) : (
            <>
              <div className="trip-grid">
                <div>
                  <strong>{seen.length}</strong>
                  <span>観た本数</span>
                </div>
                <div>
                  <strong>{countries.size}</strong>
                  <span>製作した国の数</span>
                </div>
                <div>
                  <strong>{places.size}</strong>
                  <span>舞台の場所の数</span>
                </div>
              </div>
              {noPlace > 0 && <p className="note">※ 舞台のデータがない {noPlace}本は、「舞台の場所の数」と「遠い旅」に入っていません。</p>}
              {farthest && (farthest as { km: number; title: string }).km >= 50 && (
                <p className="note">
                  いちばん遠い旅: 『{(farthest as { km: number; title: string }).title}』 約{round100((farthest as { km: number; title: string }).km)}km
                </p>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
