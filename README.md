# 課題名
映画マップ(Next.js版)

# 課題内容
映画ごとに「どこで作られたか」と「どこが舞台か」を、地球儀と地図の上に表示するアプリ。
前回(kadai04)のJavaScript版を、Next.js(App Router・TypeScript)で動く形に作り直した。
一覧・詳細・「観た」と星評価・検索・発見パネルが使える。

# デプロイURL
https://kadai05-refactor.vercel.app/

# ログイン情報
なし
※APIキー(Google Maps・Gemini・TMDB)は、公開ページの歯車ボタンから、自分のブラウザにだけ入力する。リポジトリには入れていない。キーがなくても画面は表示されるが、地図とAI解説は動かない。

# 使っているAPI
- Google Maps JavaScript API / Gemini API / TMDB API(キーが必要・ブラウザ内に保存)
- MediaWiki API / iTunes Search API(キー不要)

# 動かし方
```
npm install
npm run dev   # http://localhost:3000
```

# 工夫した点
- APIキーをコードに書かず、ブラウザの中(localStorage)にだけ保存する形にして、GitHubに秘密情報が上がらないようにした
- 画面を部品(`components/`)に分け、通信まわり(`lib/api.ts`)・保存(`lib/storage.ts`)・地図の計算(`lib/geo.ts`)を別ファイルにした
- 型(`types.ts`)を決めて、映画データの形をTypeScriptで確認できるようにした
- 通信に失敗しても画面が止まらないようにした
- 代表的な12本の映画には、事前に作ったAI解説を入れて(`lib/aiCache.ts`)、APIキーがなくても解説が読めるようにした。誤りを含む場合があるため、画面に注意書きも出している

# 難しかった点・次回トライしたいこと
- 地球儀(globe.gl)はブラウザの中でしか動かず、Next.jsのサーバー側で読み込むとエラーになる。`dynamic(..., { ssr: false })` で、ブラウザ側だけで読み込む形にして解決した
- ページと部品で、どこまでを「ブラウザ側で動く部品」(`"use client"`)にするかの切り分け
- 次回は、APIキーをNext.jsのサーバー側(環境変数)に置いて、ブラウザに見えない形にしたい

# 感想・参考記事
- JavaScript版とReact版を経て、Next.jsでは「ページ」「全体の枠」「部品」の置き場所が決まっていると分かった
- Next.js公式ドキュメント: https://nextjs.org/docs
