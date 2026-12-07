# 花博ゲーム（試作品）

## Windows での起動手順

1. XAMPP の `htdocs` にプロジェクトを置きます。標準の配置先は `C:\xampp\htdocs\application-Hanahaku` です。XAMPP Control Panel で **Apache** と **MySQL** を起動します。Node.js は 20.19 以降の 20 系、または 22.12 以降を使います。
2. プロジェクトのルートに `.env.local` を作り、以下を記入します。別のフォルダに置いた場合は、URL のパスを実際の配置に合わせてください。

   ```dotenv
   VITE_PHP_BASE_URL=http://localhost/application-Hanahaku/php
   ```

3. [phpMyAdmin](http://localhost/phpmyadmin/) の「インポート」から、`sql/` 内のファイルを以下の順に適用します。最初のファイルで `hanahaku` データベースが作成されます。

   1. `hanahaku_users.sql`
   2. `auth_sessions.sql`
   3. `hanahaku_flowers.sql`
   4. `player_flower_growth.sql`
   5. `player_skill_states.sql`

4. コマンドプロンプトでプロジェクトのルートに移動し、以下を実行します。

   ```cmd
   npm ci
   npm run dev
   ```

5. [http://localhost:5173/](http://localhost:5173/) を開き、メールアドレスで新規登録してログインします。Vite が別のポートを表示した場合は、そのポートを使ってください。自動ログインや戦闘で認証 Cookie を使うため、ゲームと API のホスト名はどちらも `localhost` に揃えます。
6. 試遊用アカウントを作成したら、プロジェクトルートで `C:\xampp\php\php.exe scripts/seed-player-flowers.php` を実行します。既存アカウントに花ID 1〜10の契約を追加します。繰り返しても既存のレベル・経験値は変更しません。すでに出撃している場合は、ホームへ戻って出撃し直すとスキルを読み込みます。

`.env.local` を変更したら、開発サーバーを再起動してください。

## DBとファイルの役割

固定データはPHPから読み込むJSONを編集します。SQLへの二重登録は不要です。

| 内容 | 管理場所 |
| --- | --- |
| 花の名前・画像・基礎能力・説明 | `php/flower/NNN.json`、`php/flower/path.json` |
| 戦闘スキル・状態異常 | `php/skill/skills.json`、`php/skill/statuses.json` |
| 図鑑用のスキル説明 | `php/flower/catalog-skills.json` |
| ステージ・敵配置 | `php/stage/stage*.json` |
| 敵の基礎能力 | `php/enemy/enemy*.json` |
| 味方・成長ルール | `php/ally/`、`php/flower/training.json` |
| 商品・価格 | `php/shop/items.json` |

DBにはユーザー情報、コイン・所持品、編成・攻略状況、花の契約・育成状況、認証セッション、APIが使うプレイヤー別スキル状態を保存します。`users.items`（所持数）と旧`items`テーブル（商品定義）は別物です。

### 既存DBの移行

1. phpMyAdminで`hanahaku`全体をSQL形式でエクスポートし、プロジェクトの公開フォルダ外に保管します。
2. 旧マスタを独自に編集していた場合は、対応する上記JSONへ反映します。現在のAPIはJSONを参照するため、DBの変更は自動反映されません。
3. `sql/migrations/001_remove_static_masters.sql`をインポートします。旧マスタ6テーブルと契約テーブルからの外部キーを削除し、プレイヤーの保存データを残します。新規構築にはこの移行SQLは不要です。

`sql/skill_seed.sql`は旧手順向けの案内のみです。試遊用の花の付与は上記PHPコマンドを使います。

## 自動ログインと認証

ログイン画面の「ログイン状態を保持する」はメール・Google共通で、初期値はOFFです。選択は端末に保存せず、ログイン画面を開くたびにOFFに戻します。

- OFF：ブラウザのセッションCookieを使用し、サーバー側の認証も発行から12時間で失効します。ブラウザの復元機能でCookieが残る場合があるため、共用端末では必ずログアウトしてください。
- ON：Cookieとサーバー側の認証を発行から30日間保持します。利用のたびに期限を延長する方式ではありません。
- ログイン時はランダムなトークンを新しく発行し、同じブラウザの古いトークンを無効にします。ログアウトでもDB側を失効させます。すでに発行済みの認証期限はこの変更では書き換えません。
- トークンはHttpOnly・SameSite=LaxのCookie、DBにはそのSHA-256ハッシュだけを保存します。名前などのlocalStorage情報を本人確認には使用しません。既存のauth_sessionsテーブルを使用し、新しいテーブルや列は不要です。

公開時はゲームとPHPを同じホストのHTTPSで提供してください。HTTPS接続ではCookieにSecure属性が付きます。HTTPSを終端するリバースプロキシを使う場合は、PHPにも正しいHTTPS状態を渡すサーバー設定が必要です。クライアントから自由に指定できる転送ヘッダーを信用する変更はしていません。

ゲームとAPIのポートなどが異なる場合は、サーバーの環境変数またはPHPが読むルートの`.env`に`HANAHAKU_ALLOWED_ORIGINS`を完全なOriginで列挙します。ワイルドカードは使用しません。localhostを自動許可するのはAPI自身もlocalhostの場合だけです。LANでスマホ確認する場合も、使用するゲーム側Origin（例：`http://192.168.1.20:5173`）を明示してください。

今回の点検範囲はログイン・認証セッションと主要APIの本人確認です。パスワード変更・再設定、ログイン試行の回数制限、公開サーバー全体や戦闘不正の防止を完了したという意味ではありません。

認証の実API検証（Apache・MySQLを起動した状態、一時ユーザーは終了時に削除）：

```powershell
C:\xampp\php\php.exe scripts/check-auth-session.php 'http://localhost/application-Hanahaku/php'
node scripts/check-auth-login-ui.mjs
```


## 試験版のベッドセーブと自動保存

現在のプレイ中状態と、再開に使用する確定セーブを分けています。初回の起動で既存DBの内容を確定セーブとして引き継ぎます。既存のユーザー・所持品を初期化する移行ではありません。`users.stage_data.saveSystem`に確定セーブを保持し、テーブル・カラム追加はありません。

- ベッド：「はい」でコイン・所持品・花の契約と育成・編成などをまとめて確定。
- 出撃：戦闘準備を確定。購入や育成もここで保存されます。
- ステージクリア：報酬と現在の所持状態を同じDBトランザクションで確定。同じクリア記録の再送では報酬を増やさず、その後の購入も誤って確定しません。
- 管理者による所持金・所持品などの変更も、意図した変更が復元で失われないよう確定します。
- アイテム使用・花との契約：消費と結果が食い違わないよう確定。この時点までの購入も含みます。
- エリア解放・物語の既読・チュートリアル・街の会話記録は、ベッドを使わなくても維持します。
- 音量・画面設定は従来の端末保存を維持します。

購入や育成だけをして、ベッド・出撃・クリア・アイテム使用・契約を行わずに再読み込みすると、最後に確定したコイン・所持品・育成・編成に戻ります。戦闘途中の位置・HP・敵状態を復元する機能ではありません。素材報酬の品目はまだ追加していませんが、所持品は確定セーブの対象です。

画面再読み込み後の最初の認証済みAPIで`stage/play-session.php`が確定セーブを復元します。同じページの同時リクエストは一度の復元にまとめます。新しいタブ・端末で再開すると古いプレイIDは無効となり、古い画面からの操作は拒否します。復元・更新はユーザー単位のロックで順番に処理します。

検証手順：

1. 所持コインと栄養剤Lv.3の個数を控え、ベッドで保存。
2. Lv.3を5個購入し、そのまま再読み込み。個数とコインが手順1へ戻る。
3. 再び5個購入し、ベッドで保存して再読み込み。購入後の個数とコインが残る。
4. ベッドを使わずに購入して出撃し、再読み込み。出撃時の支度が残る。
5. ステージをクリアして再読み込み。報酬・主人公経験値・アイテム消費が残り、二重受取しない。

自動テストは一時アカウントだけを作成して終了時に削除します：

```powershell
C:\xampp\php\php.exe scripts/check-home-save.php 'http://localhost/application-Hanahaku/php'
node scripts/check-play-session-ui.mjs
node scripts/check-home-bed.mjs
node scripts/check-progress-sync.mjs
node scripts/check-adventure-guide.mjs --tutorial-progress
```

施設・出口の案内プレートは近づいたときだけフェード表示します。境目で点滅しないよう表示／非表示の距離を分け、動きを減らす設定にも対応します。
