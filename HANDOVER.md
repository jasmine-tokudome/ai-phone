# Claude Code 引き継ぎプロンプト

このフォルダ（ai-phone-v1）をMacにコピーし、そのフォルダでClaude Codeを起動して、以下をそのまま貼ってください。

---

あなたは、AI電話エージェントの個人開発プロジェクトを引き継ぐ開発者です。このリポジトリで作業してください。

## プロジェクトの目的

商用の音声AI基盤を使わず、Asterisk + AudioSocket + 自作のTypeScriptサーバーで「電話がつながり、サーバーが音声を返せる」状態を作ることが目的です。最終的にはAIが電話応対する製品に育てますが、段階を分けて進めています。全体計画と設計判断は README.md を参照してください。

## 現在の状態（第1段階の土台は作成済み）

- `src/protocol.ts` — AudioSocketフレーミング（3バイトヘッダ＋ペイロード）のパーサ／エンコーダ。TCPの分割受信・結合受信に耐える増分パーサ
- `src/fixedAudio.ts` — 固定音声PCM（880Hz→無音→660Hz→無音、約0.6秒、8kHz/16bit）の生成と20ms（320バイト）分割
- `src/server.ts` — AudioSocket TCPサーバー（9092番）。UUID（0x01）・音声（0x10）・切断（0x00）を処理し、UUID受信後に固定音声を20msペーシングで送出、その後も相手音声の受信を継続
- `test/protocol.test.ts` — パーサのプロパティテスト的検証（vitest）
- `scripts/integration-check.mjs` — 疑似クライアントによる往復確認
- `docker-compose.yml`、`Dockerfile`、`asterisk/`（pjsip.conf テンプレート、extensions.conf、entrypoint.sh）— Asterisk側。内線1000のエンドポイントと、1000→Answer→AudioSocket(app:9092, UUID) のダイヤルプラン

作成環境（Linux VM、Dockerなし）で確認済み:
- `npm run typecheck` パス
- `npm test` 5件すべてパス
- `npm run integration` パス（固定音声10フレームの返送、送出後の受信継続、hangup処理を確認）

未実施: DockerによるAsterisk起動と、ソフトフォンからの実通話確認（作成環境にDockerがなかったため）。

## あなたのタスク（このMacの実機で第1段階を完了させること）

1. まずベースライン確認: `npm install`、`npm run typecheck`、`npm test`、`npm run integration` を実行し、すべて通ることを確認する。通らなければ原因を直してから次へ進む
2. `.env.example` をコピーして `.env` を作り、`SIP_PASSWORD` を任意の値に変更する
3. `docker compose up --build` で Asterisk とサーバーを起動し、両方のログを確認する。Asterisk 側で `app_audiosocket` モジュールがロードされているか、Asterisk CLI（例: `module show like audiosocket`、`core show application AudioSocket`）で確認する。ロードされていなければ modules.conf への明示指定などで修正する
4. SIPソフトフォン（Zoiper、Linphone等、任意）を README の設定表どおりに登録し、内線1000へ発信して、固定音声（ピッ、ピッというビープ音）が聞こえるか確認する
5. 聞こえない・つながらない場合は、推測で終わらせず、サーバーログ、Asteriskログ、SIP登録状態、コーデック（G.711 ulaw/alaw）などを切り分けて原因を特定し、設定やコードを修正して再検証する
6. 最後に、結果を README.md の「第1段階の受け入れ条件と確認結果」と「未実施事項」に反映し、何を直したか・何が確認できたかを要約して報告する

## 制約

- 自分で書くコードは TypeScript 中心を維持する。依存追加は最小限にする
- 会話シナリオ（一次受け／予約受付／秘書）は未決定です。シナリオ固有の実装はしないこと
- 第2段階（音声認識・LLM・TTSの会話ループ）には進まないこと。今回の完了条件は「内線1000で固定音声が聞こえる」まで
- 外線（PSTN）接続や外部公開はしない。同一LAN内のみ
- SIPパスワードなどの秘密情報をコードや設定ファイルに直書きしない（`.env` 経由を維持）
- 既存のテストが通る状態を保つこと。仕様を変えた場合はテストも更新する
- 個人情報・会社情報は入れない
- 完了できない場合は、到達できた地点と具体的なブロッカー（ログの該当箇所）を報告すること。「たぶん」で済ませない
