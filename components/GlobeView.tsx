import { useEffect, useRef, useState } from "react";
import Globe from "globe.gl";
import type { Film, GlobePoint, Mode, MyList, PovRequest } from "../types";
import { focusView } from "../lib/geo";

interface Props {
  points: GlobePoint[];
  selectedFilm: Film | null;
  mode: Mode;
  myList: MyList;
  hidden: boolean;
  povRequest: PovRequest | null;
  onPointClick: (point: GlobePoint) => void;
  onReady: () => void;
  onFail: () => void;
}

// 地球儀(globe.gl)を、Reactの部品として包んだもの。
// 地球儀そのものはReactの外で動くので、useRef でつかんで、useEffect で操作する。
export function GlobeView({ points, selectedFilm, mode, myList, hidden, povRequest, onPointClick, onReady, onFail }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const globeRef = useRef<any>(null);
  const clickRef = useRef(onPointClick);
  clickRef.current = onPointClick;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pinScale, setPinScale] = useState(2.4); // 拡大するほどピンを小さくして、大きくなりすぎないようにする

  // 1. 最初に1回だけ、地球儀を作る
  useEffect(() => {
    const box = boxRef.current;
    if (!box) {
      return;
    }
    let globe: any;
    const resize = () => {
      if (globe) {
        globe.width(box.clientWidth).height(box.clientHeight);
      }
    };
    const stopRotate = () => {
      if (globe) {
        globe.controls().autoRotate = false;
      }
    };
    try {
      const base = "https://cdn.jsdelivr.net/npm/three-globe/example/img/";
      globe = new (Globe as any)(box)
        .globeImageUrl(base + "earth-blue-marble.jpg")
        .bumpImageUrl(base + "earth-topology.png")
        .backgroundImageUrl(base + "night-sky.png")
        .atmosphereColor("#7fb5ff")
        .pointLat("lat")
        .pointLng("lng")
        .pointLabel((p: GlobePoint) =>
          p.count > 1 ? p.title + "<br>" + p.count + "作品(クリックで一覧)" : p.title + "<br>" + (p.kind === "prod" ? "作った国: " : "舞台: ") + p.place
        )
        .onPointClick((p: GlobePoint) => clickRef.current(p))
        .arcStartLat((f: Film) => f.prod.lat)
        .arcStartLng((f: Film) => f.prod.lng)
        .arcEndLat((f: Film) => f.setting.lat)
        .arcEndLng((f: Film) => f.setting.lng)
        .arcColor(() => ["#4a90d9", "#e5533d"])
        .arcStroke(0.6)
        .arcDashLength(0.5)
        .arcDashGap(0.2)
        .arcDashAnimateTime(2500)
        .arcAltitudeAutoScale(0.45)
        .ringLat("lat")
        .ringLng("lng")
        .ringColor(() => "#ffd54a")
        .ringPropagationSpeed(2)
        .ringRepeatPeriod(1200);
      globe.onZoom((pov: { altitude: number }) => {
        const next = Math.max(0.12, pov.altitude);
        setPinScale((current) => (Math.abs(next - current) > 0.03 ? next : current));
      });
      globe.controls().autoRotate = true;
      globe.controls().autoRotateSpeed = 0.4;
      globe.pointOfView({ lat: 30, lng: 20, altitude: 2.4 });
      globeRef.current = globe;
      resize();
      window.addEventListener("resize", resize);
      const timer = setTimeout(resize, 300);
      box.addEventListener("pointerdown", stopRotate);
      setReady(true);
      onReady();
      return () => {
        clearTimeout(timer);
        window.removeEventListener("resize", resize);
        box.removeEventListener("pointerdown", stopRotate);
        globe._destructor?.();
        globeRef.current = null;
      };
    } catch (error) {
      console.error(error);
      setFailed(true);
      onFail();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. 表示するもの(ピン・弧・波紋)が変わるたびに、地球儀へ反映する
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe) {
      return;
    }
    const color = mode === "prod" ? "#4a90d9" : "#e5533d";
    const selectedId = selectedFilm ? selectedFilm.id : null;
    const status = (id: string) => (myList[id] ? myList[id].status : "");
    globe
      .pointsData(points)
      .pointColor((p: GlobePoint) =>
        p.id === selectedId ? "#ffd54a" : p.count > 1 ? "#1f5fa8" : status(p.id) === "seen" ? "#3ecf7a" : status(p.id) === "want" ? "#c49cff" : color
      )
      .pointAltitude((p: GlobePoint) => (p.id === selectedId ? 0.03 : 0.01) * pinScale)
      .pointRadius((p: GlobePoint) => (p.id === selectedId ? 0.8 : 0.5 + Math.min(p.count - 1, 30) * 0.03) * pinScale);
    globe.ringMaxRadius(1.6 * pinScale);
    globe.arcsData(selectedFilm && !selectedFilm.setting.missing ? [selectedFilm] : []);
    globe.ringsData(selectedFilm ? (selectedFilm.setting.missing ? [selectedFilm.prod] : [selectedFilm.prod, selectedFilm.setting]) : []);
  }, [points, selectedFilm, mode, myList, pinScale, ready]);

  // 3. 映画を選んだら、2つの場所が入る向きに回す
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe || hidden || !selectedFilm) {
      return;
    }
    const pov = focusView(selectedFilm);
    globe.pointOfView({ lat: pov.lat, lng: pov.lng, altitude: pov.altitude }, pov.ms);
  }, [selectedFilm?.id, ready]);

  // 4. 場所を選んだ・解除したときの向き
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe || !povRequest) {
      return;
    }
    const { ms, ...pov } = povRequest;
    globe.pointOfView(pov, ms);
  }, [povRequest]);

  // 5. 平面の地図から戻ってきたら、大きさを合わせ直す
  useEffect(() => {
    const globe = globeRef.current;
    const box = boxRef.current;
    if (globe && box && !hidden) {
      globe.width(box.clientWidth).height(box.clientHeight);
    }
  }, [hidden]);

  return (
    <div id="globe" className="map" aria-label="映画の製作国と舞台の地球儀" hidden={hidden}>
      {!ready && <p className="map-placeholder">{failed ? "地球儀を読み込めませんでした。" : "地球儀を準備しています..."}</p>}
      <div ref={boxRef} style={{ flex: 1, minWidth: 0, height: "100%" }} />
    </div>
  );
}
