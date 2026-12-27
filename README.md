# AI電話 v1 ― 第1段階（接続だけを通す）

[![CI](https://github.com/jasmine-tokudome/ai-phone/actions/workflows/ci.yml/badge.svg)](https://github.com/jasmine-tokudome/ai-phone/actions/workflows/ci.yml)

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
  約0.6秒、8kHz/16bit）を5回繰り返したもの（約3秒）。回数は環境変数
  `FIXED_AUDIO_REPEAT` で変更可。TTSは第2段階で差し替えます。
- Asteriskは Ubuntu 24.04 の公式パッケージ（Asterisk 20.6、amd64／arm64）で
  `asterisk/Dockerfile` からビルドします。`app_audiosocket` を含むモジュール
  構成が固定され、Apple Silicon のMacでも動きます。
- 会話シナリオ（一次受け／予約受付／秘書など）は未決定で、後から
  差し替えられるよう、この段階のコードには含めていません。

## 起動手順

### サーバーだけを手元で動かす（Dockerなし）

```sh
nvm use              # .nvmrc の Node 24 に切り替え（nvm を使っている場合）
npm ci               # package-lock.json どおりに依存を入れる
npm run build
npm start            # 9092番ポートで待ち受け（AUDIOSOCKET_PORTで変更可）
```

動作確認:

```sh
npm test             # フレームパーサのテスト
npm run integration  # 疑似クライアントでサーバーとの往復を確認
npm run check        # 上の2つと型チェックをまとめて実行（CIと同じ内容）
```

### Asterisk込みで動かす（Docker、本人のMac側）

```sh
cp .env.example .env   # SIP_PASSWORD を必ず変更し、HOST_LAN_IP を設定する
ipconfig getifaddr en0 # MacのLAN IP（Wi-Fi）。これを HOST_LAN_IP に書く
docker compose up --build
```

Asterisk（`asterisk/Dockerfile`、Ubuntu 24.04 の Asterisk 20）とサーバーが
起動し、Asteriskがサーバーへ `app:9092` で接続します。

- `SIP_PASSWORD` が空だと起動を中止します（`.env` 経由のみで設定）。
- `HOST_LAN_IP` は、AsteriskがSIPとSDP（RTPの宛先）で名乗るアドレスです。
  空のままだとコンテナ内IP（172.x）を名乗るため、ソフトフォン側の音声が
  届かない原因になります。
- RTPは `asterisk/rtp.conf` で 10000〜10099 に制限し、
  `docker-compose.yml` の公開ポートと一致させています。
- サーバーの9092番は `127.0.0.1` にのみ公開しています（LANには出さない）。

起動後の確認（別ターミナル）:

```sh
docker compose exec asterisk asterisk -rx "module show like audiosocket"
docker compose exec asterisk asterisk -rx "pjsip show contacts"   # ソフトフォン登録後
docker compose logs -f app                                          # 通話時のサーバーログ
```
サーバーをコンテナではなくホスト側で動かす場合は、
`asterisk/extensions.conf` の接続先を `host.docker.internal:9092` に
書き換えてください。

## ソフトフォンの設定

任意のSIPソフトフォン（スマホ／PC）で、以下を登録します。

| 項目 | 値 |
|---|---|
| サーバー／ドメイン | `.env` の `HOST_LAN_IP`（Asteriskを動かすマシンのLAN IP） |
| ポート／トランスポート | 5060 / UDP |
| ユーザー名 | 1000 |
| パスワード | `.env` の `SIP_PASSWORD` |
| コーデック | G.711 (ulaw/alaw) |

登録後、内線 **1000** に発信すると Asterisk が応答し、
サーバーから固定音声（ピッ・ポッ、の繰り返し約3秒）が流れ、その後は無音で
通話が続きます（終了はソフトフォン側で切る）。

## 第1段階の受け入れ条件と確認結果

| 条件 | 結果 |
|---|---|
| AudioSocketフレームパーサが分割／結合／ランダムなチャンク分割でも壊れない | ✅ `npm test`（protocol 5件。ランダム分割はシード60通り） |
| 固定音声が20msフレームの整数倍で、指定回数繰り返される | ✅ `npm test`（fixedAudio 3件） |
| 疑似クライアントがUUID＋音声を送ると、固定音声フレーム（320バイト＝20ms）が返る | ✅ `npm run integration` |
| 型チェック | ✅ `npm run typecheck` |
| Asteriskで `app_audiosocket` がロードされる | ✅ Asterisk 20.6（Ubuntu 24.04 パッケージ、本番イメージと同じもの）で `module show like audiosocket` → app/chan/res の3モジュール Running |
| 内線1000へSIP登録・認証つき発信ができ、AudioSocket経由で固定音声がRTPで届く | ✅ SIPテストツール（sipp）で検証。REGISTER→401→認証→200、INVITE→認証→200 OK→ACK。ダイヤルプランが `AudioSocket(<uuid>,app:9092)` を実行し、サーバーが150フレーム送出。RTP（PCMU、送信元ポートは10000〜10099内）を復号すると 880Hz→無音→660Hz→無音 ×5 を確認。RTPエコーで相手音声48000バイトがサーバーに届くことも確認 |
| Docker Desktop（Mac）上で起動し、実機ソフトフォンで固定音声が聞こえる | ⏳ 未実施（下記） |

### 実機確認までに見つけて直した不具合

1. **AudioSocketの引数順が逆**（`AudioSocket(app:9092,${UUID()})`）。正しくは
   `AudioSocket(uuid,host:port)`。Asteriskログ:
   `app_audiosocket.c: Failed to parse UUID 'app:9092'` で即切断していた。
2. **`UUID()` 関数が Asterisk 20 に存在しない**。ログ:
   `pbx_functions.c: Function UUID not registered`。カーネルの乱数UUID
   （`/proc/sys/kernel/random/uuid` の先頭36文字）を `SHELL()` で取得する形に変更。
3. **RTPポート範囲の不一致**。Asterisk既定は 10000〜20000 だが、Dockerで
   公開しているのは 10000〜10099 のみ。範囲外が選ばれると無音になるため
   `asterisk/rtp.conf` で 10000〜10099 に制限。
4. **Docker越しのNAT設定がない**。コンテナIPをSDPに載せてしまうため、
   `external_media_address`／`external_signaling_address`（`.env` の
   `HOST_LAN_IP`）と `rtp_symmetric`・`force_rport`・`rewrite_contact` を追加。
5. **`andrius/asterisk:latest` の中身・版が固定できない**ため、Ubuntu 24.04
   公式パッケージの Asterisk 20 を使う `asterisk/Dockerfile` に置き換え。
   旧 `chan_sip` が5060番を取り合わないよう `modules.conf` で無効化し、
   AudioSocket関連モジュールを `require` 指定（無ければ起動時に失敗する）。
6. **pjsip.conf のコメントが `#`**（Asteriskでは `#` はディレクティブ扱い）→ `;` に修正。
7. **パスワードの特殊文字**（`/` `&` `;` `\`）で設定生成が壊れる・`;` 以降が
   コメント扱いになる問題を、エントリポイントでエスケープして解消。
   `SIP_PASSWORD` 未設定時は起動を止める。
8. 0.6秒のビープが通話開始直後に1回だけでは聞き逃しやすいため、
   5回（約3秒）繰り返す仕様に変更（`FIXED_AUDIO_REPEAT`）。テストも追加。

## 未実施事項・注意

- **Docker Desktop（Mac）上での起動と、実機ソフトフォンでの聴取確認は未実施**です。
  作業環境から Docker Hub に接続できず、コンテナイメージのビルドはできません
  でした。代わりに、イメージに入れるものと同じ Asterisk 20.6 パッケージを
  直接起動し、同じ設定ファイル・エントリポイント・サーバーで上記の検証を
  しています。Mac側では次を確認してください:
  1. `docker compose up --build` が通り、`module show like audiosocket` で3モジュールが Running
  2. ソフトフォンが登録され `pjsip show contacts` に出る
  3. 1000へ発信して約3秒のビープが聞こえ、`docker compose logs app` に
     `uuid:` と `fixed audio sent: 48000 bytes in 150 frames` が出る
- 聞こえない場合の切り分け: 登録できない→IP／パスワード／5060/UDP、
  `uuid:` が出ない→Asteriskログの `AudioSocket` 行、`fixed audio sent` は
  出るのに無音→`HOST_LAN_IP` の値、ソフトフォンのコーデック（G.711のみ有効に）、
  Macのファイアウォール。
- LANのアドレス帯が 172.16.0.0/12 の場合は、`pjsip.conf.template` の
  `local_net` と衝突するため調整が必要です。
- 外線（PSTN）接続、音声認識、LLM、TTSは v1 の範囲外です（第2段階以降）。

## ディレクトリ

```
src/protocol.ts        AudioSocketフレーミング（パーサ／エンコーダ）
src/fixedAudio.ts      固定音声PCMの生成と20msフレーム分割
src/server.ts          AudioSocket TCPサーバー
test/protocol.test.ts  パーサのプロパティテスト的検証
test/fixedAudio.test.ts 固定音声の長さ・繰り返しの検証
test/sip/call-1000.xml CIの通話試験で使うsippのシナリオ（認証つきで1000へ発信）
.github/workflows/ci.yml CI（テスト、Dockerビルド、sippでの通話試験）
scripts/integration-check.mjs  疑似クライアントによる統合確認
asterisk/              Dockerfile（Asterisk 20）、pjsip.conf テンプレート、
                       extensions.conf、modules.conf、rtp.conf、起動スクリプト
docker-compose.yml     Asterisk + サーバー
```

## ライセンス

[MIT License](LICENSE)
