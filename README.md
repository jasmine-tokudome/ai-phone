# AI電話 v1 ― 第1段階（接続だけを通す）

## 目的

自作のAI電話エージェントの土台として、商用の音声AI基盤を使わず、
Asterisk + AudioSocket + 自作のTypeScriptサーバーで「電話がつながり、
サーバーが音声を返せる」状態をまず作ることが、この段階の目的です。

この段階では会話はしません。サーバーは通話UUIDと相手の音声（8kHz PCM）を
受け取り、固定音声（ビープ音のパターン）を電話側へ送り返すだけです。
音声認識・LLM・TTSによる会話ループは第2段階で追加します。

## 構成

```
 [ソフトフォン] --SIP/RTP--> [Asterisk] --AudioSocket(TCP)--> [TypeScriptサーバー]
   内線1000                    Docker                          src/server.ts
                                                              - UUID受信
                                                              - PCM受信（8kHz/16bit）
                                                              - 固定PCMを20ms単位で送出
```

- AudioSocketのフレーミング（3バイトヘッダ＋ペイロード）のパーサは
  `src/protocol.ts`。TCPの分割受信・結合受信に耐える実装です。
- 固定音声は `src/fixedAudio.ts` が生成するPCM（880Hz→無音→660Hz→無音、
  約0.6秒、8kHz/16bit）。TTSは第2段階で差し替えます。
- 会話シナリオ（一次受け／予約受付／秘書など）は未決定で、後から
  差し替えられるよう、この段階のコードには含めていません。

## 起動手順

### サーバーだけを手元で動かす（Dockerなし）

```sh
npm install
npm run build
npm start            # 9092番ポートで待ち受け（AUDIOSOCKET_PORTで変更可）
```

動作確認:

```sh
npm test             # フレームパーサのテスト
npm run integration  # 疑似クライアントでサーバーとの往復を確認
```

### Asterisk込みで動かす（Docker、本人のMac側）

```sh
cp .env.example .env   # SIP_PASSWORD を必ず変更する
docker compose up --build
```

Asterisk（`andrius/asterisk` イメージ）とサーバーが起動し、
Asteriskがサーバーへ `app:9092` で接続します。
サーバーをコンテナではなくホスト側で動かす場合は、
`asterisk/extensions.conf` の接続先を `host.docker.internal:9092` に
書き換えてください。

## ソフトフォンの設定

任意のSIPソフトフォン（スマホ／PC）で、以下を登録します。

| 項目 | 値 |
|---|---|
| サーバー／ドメイン | Asteriskを動かすマシンのIPアドレス（同一LAN内） |
| ポート | 5060 (UDP) |
| ユーザー名 | 1000 |
| パスワード | `.env` の `SIP_PASSWORD` |
| コーデック | G.711 (ulaw/alaw) |

登録後、内線 **1000** に発信すると Asterisk が応答し、
サーバーから固定音声（ピッ、ピッというビープ音）が聞こえる想定です。

## 第1段階の受け入れ条件と確認結果

| 条件 | 結果 |
|---|---|
| AudioSocketフレームパーサが分割／結合／ランダムなチャンク分割でも壊れない | ✅ テストで確認（`npm test`、5件パス。ランダム分割はシード60通りで検証） |
| 疑似クライアントがUUID＋音声を送ると、固定音声フレーム（320バイト＝20ms）が返る | ✅ 統合確認スクリプトで確認（`npm run integration`）。送出後も相手音声の受信を継続し、受信バイト数をログ出力 |
| 型チェック | ✅ `npm run typecheck` パス |
| Asterisk経由で実際に内線通話がつながり、電話で固定音声が聞こえる | ⏳ 未実施（下記） |

## 未実施事項・注意

- **実機での通話確認は未実施**です。この開発環境（VM）にはDockerが
  無いため、`docker-compose.yml` と Asterisk設定ファイルは静的な
  妥当性（YAML構文、設定の整合）の確認までで止めています。
  `docker compose up` からの起動確認と、ソフトフォンからの発信確認は
  本人のMac側で行う作業です。
- Asteriskイメージ内で `app_audiosocket` モジュールが自動ロードされる
  前提です。接続できない場合は Asterisk のモジュール読み込みと
  ログ（`asterisk -rvvv`）を確認してください。
- 外線（PSTN）接続、音声認識、LLM、TTSは v1 の範囲外です（第2段階以降）。

## ディレクトリ

```
src/protocol.ts        AudioSocketフレーミング（パーサ／エンコーダ）
src/fixedAudio.ts      固定音声PCMの生成と20msフレーム分割
src/server.ts          AudioSocket TCPサーバー
test/protocol.test.ts  パーサのプロパティテスト的検証
scripts/integration-check.mjs  疑似クライアントによる統合確認
asterisk/              pjsip.conf テンプレート、extensions.conf、起動スクリプト
docker-compose.yml     Asterisk + サーバー
```
