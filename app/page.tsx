"use client";

import dynamic from "next/dynamic";

// 地球儀(globe.gl)はブラウザの中でしか動かないので、サーバー側では読み込まない
const App = dynamic(() => import("../components/App").then((m) => m.App), {
  ssr: false,
  loading: () => <p style={{ padding: 24 }}>読み込み中...</p>,
});

export default function Page() {
  return <App />;
}
