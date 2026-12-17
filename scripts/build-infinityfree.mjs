import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { optimizeImages } from './optimize-images.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
process.chdir(repo);
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const inputs = ['src', 'php', 'index.html', 'package.json', 'package-lock.json', 'scripts'];
if (git('status', '--porcelain', '--untracked-files=no', '--', ...inputs)) {
  throw Error('公開対象の変更をコミットしてから実行してください。');
}
const revision = git('rev-parse', '--short=12', 'HEAD');
const php = process.env.PHP_BIN || (fs.existsSync('C:/xampp/php/php.exe') ? 'C:/xampp/php/php.exe' : 'php');
execFileSync(php, ['-v']);
const config = 'scripts/infinityfree/';
const allowed = fs.readFileSync(config + 'files.txt', 'utf8').trim().split(/\r?\n/);
const selected = git('ls-files', '-z', '--', 'src', 'index.html').split('\0').filter(Boolean);
for (const file of allowed) {
  if (!/^[\w/-]+\.(php|json)$/.test(file) || /^(connection\.php|admin\/(?!player-character-config\.php$|town-content-config\.php$))/.test(file)) {
    throw Error('公開対象外 ' + file);
  }
  selected.push('php/' + file);
}

// Git の管理対象だけを作業用ディレクトリに展開する。未追跡の実験素材や .env は含めない。
fs.mkdirSync('dist/infinityfree', { recursive: true });
const work = fs.mkdtempSync(path.resolve('dist/infinityfree/.work-'));
const root = path.join(work, 'source');
const result = path.join(work, 'release');
const site = path.join(result, 'htdocs');
const phaser = path.resolve('node_modules/phaser/src');

async function frontend() {
  await build({
    root, configFile: false, envDir: false, publicDir: false, base: './', logLevel: 'warn',
    resolve: { alias: { phaser: path.join(phaser, 'phaser.js') } },
    define: {
      'import.meta.env.VITE_PHP_BASE_URL': JSON.stringify('./php'),
      'import.meta.env.VITE_GOOGLE_CLIENT_ID': '""',
    },
    plugins: [{
      name: 'phaser-source-flags', enforce: 'pre',
      transform(code, id) {
        if (!id.includes('/phaser/src/') || !id.endsWith('.js')) return;
        return code.replace(/\btypeof (WEBGL_RENDERER|CANVAS_RENDERER|FEATURE_SOUND)\b/g, 'true')
          .replace(/\btypeof (WEBGL_DEBUG|EXPERIMENTAL|PLUGIN_3D|PLUGIN_CAMERA3D|PLUGIN_FBINSTANT)\b/g, 'false')
          .replace('global.Phaser = Phaser;', 'globalThis.Phaser = Phaser;');
      },
    }],
    build: {
      outDir: site, emptyOutDir: false, reportCompressedSize: false, chunkSizeWarningLimit: 975,
      rolldownOptions: { output: {
        // WebP 置換後も旧版の JS/CSS がキャッシュから使われないようにする。
        entryFileNames: 'assets/[name]-' + revision + '-[hash].js',
        chunkFileNames: 'assets/[name]-' + revision + '-[hash].js',
        assetFileNames(asset) {
          const name = asset.names[0] || '';
          if (name.endsWith('.css')) return 'assets/style-' + revision + '-[hash][extname]';
          return /^[\w.-]+$/.test(name) ? 'assets/[name]-[hash][extname]' : 'assets/media-[hash][extname]';
        },
        codeSplitting: { groups: [
          { name: 'phaser-engine', test: /\/phaser\/src\/(physics|renderer|math|geom|tweens|time|input|textures|animations|core|cameras)\//, priority: 20 },
          { name: 'phaser-objects', test: /\/phaser\/src\/gameobjects\//, priority: 15 },
          { name: 'phaser', test: /\/node_modules\//, priority: 10 },
          { name: 'scenes', test: /\/src\/Scene\//, priority: 5 },
        ] },
      } },
    },
  });
  const html = path.join(site, 'index.html');
  const icon = fs.readdirSync(path.join(site, 'assets')).find(n => /^sakura-.*\.png$/.test(n));
  if (!icon) throw Error('アイコンがありません');
  const redirect = '<script>if(location.hostname==="flowerlink.42web.io" && location.protocol==="http:") location.replace("https://flowerlink.42web.io/"+location.search+location.hash)</script>';
  fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('Phaser Game', 'フラワーリンク')
    .replace('<head>', '<head>\n    ' + redirect)
    .replace('</head>', '  <link rel="icon" href="./assets/' + icon + '">\n  </head>'));
  await optimizeImages(site);
  fs.copyFileSync('node_modules/phaser/LICENSE.md', path.join(site, 'phaser-license.txt'));
  for (const name of fs.readdirSync(path.join(site, 'assets'))) {
    const size = fs.statSync(path.join(site, 'assets', name)).size;
    if (!/^[\w.-]+$/.test(name) || size >= (/\.(js|css)$/.test(name) ? 1_000_000 : 10_000_000)) {
      throw Error('公開ファイルの名前またはサイズを確認してください ' + name + ' ' + size);
    }
  }
}

function verifyRelease() {
  const assets = path.join(site, 'assets');
  const names = new Set(fs.readdirSync(assets));
  const texts = [...names].filter(n => /\.(js|css)$/.test(n)).map(n => path.join(assets, n));
  for (const file of [path.join(site, 'index.html'), ...texts]) {
    const code = fs.readFileSync(file, 'utf8');
    for (const [, name] of code.matchAll(/(?:\.\/assets\/|\/assets\/|\.\/)([\w.-]+-[\w-]{8,}\.(?:png|webp|js|css|mp3|wav|ogg))/g)) {
      if (!names.has(name)) throw Error('参照先がありません ' + name);
    }
    for (const [name] of code.matchAll(/fl-[a-f0-9]{16}\.webp/g)) {
      if (!names.has(name)) throw Error('変換後の画像がありません ' + name);
    }
  }
  for (const file of ['.env', 'admin', 'php/connection.php', 'php/admin/manage.php', 'schema.sql']) {
    if (fs.existsSync(path.join(site, file))) throw Error('公開フォルダに含められません ' + file);
  }
}

function backend() {
  for (const file of allowed) {
    const src = path.join(root, 'php', file);
    const dest = path.join(site, 'php', file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (file.endsWith('.json')) {
      fs.writeFileSync(dest, JSON.stringify(JSON.parse(fs.readFileSync(src, 'utf8'))));
      continue;
    }
    if (file === 'db.php') {
      const code = fs.readFileSync(src, 'utf8');
      const start = code.indexOf("    $host = getenv('HANAHAKU_DB_HOST')");
      const end = code.indexOf('    $pdo = new PDO(', start);
      if (start < 0 || end < 0 || !code.includes('mysql:host={$host};dbname=')) throw Error('db.php の形式を確認してください');
      const settings = fs.readFileSync(config + 'settings.php', 'utf8').replace(/^<\?php\s*/, '');
      fs.writeFileSync(src, code.slice(0, start) + settings + '\n' +
        code.slice(end).replace('mysql:host={$host};dbname=', 'mysql:host={$host};port={$port};dbname='));
    }
    const stripped = execFileSync(php, ['-w', src], { encoding: 'utf8' });
    if (/学籍番号|氏名/.test(stripped)) throw Error(file);
    fs.writeFileSync(dest, stripped);
    execFileSync(php, ['-l', dest]);
  }
  fs.copyFileSync(config + '.htaccess', path.join(site, 'php/.htaccess'));
  for (const file of ['schema.sql', 'connection.example.php']) fs.copyFileSync(config + file, path.join(result, file));
}

try {
  execFileSync('git', ['checkout-index', '--prefix=' + root.replaceAll('\\', '/') + '/', '--stdin', '-z'],
    { input: selected.join('\0') + '\0' });
  await frontend();
  backend();
  verifyRelease();
  const release = path.resolve('dist/infinityfree', revision + '-' + path.basename(work).slice(-6));
  fs.renameSync(result, release);
  console.log('公開用フォルダ', path.join(release, 'htdocs'));
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
