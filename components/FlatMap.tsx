import { useEffect, useRef, useState } from "react";
import type { Film, GlobePoint, Mode, MyList } from "../types";

interface Props {
  mapsKey: string;
  points: GlobePoint[];
  selectedFilm: Film | null;
  mode: Mode;
  myList: MyList;
  hidden: boolean;
  onPointClick: (point: GlobePoint) => void;
  onStatus: (message: string, isError: boolean) => void;
}

// Googleマップのスクリプトを、キーを使って1回だけ読み込む
function loadMapsScript(key: string, onAuthFailure: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google && window.google.maps) {
      resolve();
      return;
    }
    (window as any).__movieMapReady = resolve;
    (window as any).gm_authFailure = onAuthFailure;
    const script = document.createElement("script");
    script.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(key) + "&loading=async&callback=__movieMapReady&v=weekly";
    script.async = true;
    script.onerror = () => reject(new Error("script load failed"));
    document.head.appendChild(script);
  });
}

// 平面の地図(Google Maps)。ピンと、選んだ映画の線を描く。
export function FlatMap({ mapsKey, points, selectedFilm, mode, myList, hidden, onPointClick, onStatus }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const libRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const routeRef = useRef<any>(null);
  const clickRef = useRef(onPointClick);
  clickRef.current = onPointClick;
  const [ready, setReady] = useState(false);

  // 1. キーが入ったら、地図を作る
  useEffect(() => {
    if (!mapsKey || !boxRef.current) {
      return;
    }
    let cancelled = false;
    onStatus("地図を読み込み中...", false);
    (async () => {
      try {
        await loadMapsScript(mapsKey, () =>
          onStatus("Googleマップのキーが使えませんでした。キーが正しいか、デモキーの規約に同意したかを確認してください。", true)
        );
        const mapsLib = await google.maps.importLibrary("maps");
        const markerLib = await google.maps.importLibrary("marker");
        if (cancelled || !boxRef.current) {
          return;
        }
        libRef.current = {
          AdvancedMarkerElement: (markerLib as any).AdvancedMarkerElement,
          PinElement: (markerLib as any).PinElement,
          Polyline: (mapsLib as any).Polyline,
        };
        mapRef.current = new (mapsLib as any).Map(boxRef.current, { center: { lat: 30, lng: 20 }, zoom: 2, mapId: "DEMO_MAP_ID" });
        setReady(true);
        onStatus("地図を表示しました。", false);
      } catch (error) {
        console.error(error);
        onStatus("地図を読み込めませんでした。キーとネット接続を確認してください。", true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapsKey]);

  // 2. ピンを描き直す(同じ場所の映画は1つにまとめた points を使う)
  useEffect(() => {
    const map = mapRef.current;
    const lib = libRef.current;
    if (!ready || !map || !lib) {
      return;
    }
    markersRef.current.forEach((marker) => {
      marker.map = null;
    });
    markersRef.current = [];
    const base = mode === "prod" ? "#2f6fb0" : "#c0392b";
    points.forEach((point) => {
      const selected = selectedFilm !== null && point.id === selectedFilm.id;
      const status = point.count === 1 && myList[point.id] ? myList[point.id].status : "";
      const color = selected ? "#d9a400" : point.count > 1 ? "#1f5fa8" : status === "seen" ? "#2ea866" : status === "want" ? "#8e5bd6" : base;
      const pin = new lib.PinElement({
        background: color,
        borderColor: "#ffffff",
        glyphColor: "#ffffff",
        glyph: point.count > 1 ? String(point.count) : "",
        scale: point.count > 1 ? 1.2 : selected ? 1.3 : 1,
      });
      const marker = new lib.AdvancedMarkerElement({
        map,
        position: { lat: point.lat, lng: point.lng },
        title: point.count > 1 ? point.title + "(" + point.count + "作品)" : point.title,
        content: pin.element,
        zIndex: selected ? 10 : 1,
      });
      marker.addListener("click", () => clickRef.current(point));
      markersRef.current.push(marker);
    });
  }, [ready, points, selectedFilm, mode, myList]);

  // 3. 選んだ映画の「作った国」と「舞台」を線で結ぶ
  useEffect(() => {
    const map = mapRef.current;
    const lib = libRef.current;
    if (!ready || !map || !lib) {
      return;
    }
    if (routeRef.current) {
      routeRef.current.setMap(null);
      routeRef.current = null;
    }
    if (!selectedFilm) {
      return;
    }
    const from = { lat: selectedFilm.prod.lat, lng: selectedFilm.prod.lng };
    const to = { lat: selectedFilm.setting.lat, lng: selectedFilm.setting.lng };
    routeRef.current = new lib.Polyline({ path: [from, to], geodesic: true, strokeColor: "#6b3f2a", strokeOpacity: 0.8, strokeWeight: 3, map });
    if (!hidden) {
      const bounds = new google.maps.LatLngBounds();
      bounds.extend(from);
      bounds.extend(to);
      map.fitBounds(bounds, 30);
    }
  }, [ready, selectedFilm?.id, hidden]);

  // 4. 表示したときに、大きさを合わせ直す
  useEffect(() => {
    if (!hidden && mapRef.current) {
      google.maps.event.trigger(mapRef.current, "resize");
    }
  }, [hidden]);

  return (
    <div id="map" className="map" aria-label="映画の製作国と舞台の地図" hidden={hidden}>
      {!ready && <p className="map-placeholder">地図を準備しています。表示されない場合は、右上の歯車ボタンから管理用のキーを設定してください。</p>}
      <div ref={boxRef} style={{ flex: 1, minWidth: 0, height: "100%", display: ready ? "block" : "none" }} />
    </div>
  );
}
