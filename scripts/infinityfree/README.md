# InfinityFree 用の公開ビルド

Node.js 24、Git、PHP 8.2 CLI を使用。PHP は C:/xampp/php/php.exe または PATH から検索する。別の場所なら環境変数 PHP_BIN で指定する。

1. 公開したい main に切り替え、変更をコミットする。初回と依存関係の変更時は npm ci を実行する。
2. リポジトリ直下で `npm run build:infinityfree` を実行する。
3. 成功時に表示された `dist/infinityfree/<コミットID>-<識別子>/htdocs` の中身が本編。ビルドはアップロードやデータベースの変更を行わない。

## 更新

公開先の htdocs に assets と php の変更を追加し、最後に index.html を更新する。既存の php/connection.php を残し、フォルダの同期削除は行わない。既存のデータベースには初期化用 SQL を実行しない。公開後はタイトル、ログイン、戦闘、セーブを確認する。

## 新規設置

空の MySQL に限り、htdocs の隣の schema.sql を読み込む。connection.example.php はサーバー側で php/connection.php として設定する。SQL とテンプレートは公開フォルダに置かない。PHP とゲームは同一オリジンを使う。公開版はメールログイン専用。

## 保守

- 未追跡の素材は含まれない。ビルド元は現在のコミット。PHP やゲーム用 JSON を追加したら files.txt も更新する。admin 配下は設定読み込み用の PHP 2件のみ。
- DB 接続は公開用コピーで settings.php に切り替える。テーブル変更時は空の DB 用の schema.sql も更新する。
- 画像圧縮は scripts/optimize-images.mjs で行う。固定座標で切り出すボタンの画像サイズは変更しない。

## GitHub から公開
Actions →「フラワーリンクを公開」→ Run workflow。初回は「本番に反映する」をオフにして検証し、準備後はオンにする。
この仕組みは main の押しボタンのみで動き、push では本番へ送らない。GitHub Settings → Environments で flowerlink-production を作成し、公開元は main のみに制限し、必要な承認者を設定する。その環境の Environment secrets に FLOWERLINK_FTP_USER と FLOWERLINK_FTP_PASSWORD を一度登録する。値はコード・コミット・チャットへ記載しない。
フロントエンドのみを FTPS で更新する。PHP・DB・認証情報・既存ファイルは同期削除しない。PHP の変更は別途手順を確認する。失敗時は公開 index を削除しない。
