import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

// Vite が実際に出力した画像だけを処理し、元のゲーム素材は変更しない。
export async function optimizeImages(site) {
  const dir = path.join(site, 'assets');
  const names = fs.readdirSync(dir);
  const replacements = new Map();
  let before = 0, after = 0;
  for (const name of names) {
    if (!name.endsWith('.png')) continue;
    const source = path.join(dir, name);
    const bytes = fs.statSync(source).size;
    if (!/^(title_|training_button_wood-|auth-meadow-)/.test(name) && bytes < 1_850_000) continue;

    // 固定座標で切り出すスタートボタンやスプライトは縦横のピクセル数を維持。
    const image = sharp(source);
    if (/^title_f[1-4]-/.test(name)) image.resize({ width: 110, withoutEnlargement: true });
    if (/^title_logo-/.test(name)) image.resize({ width: 1100, withoutEnlargement: true });
    if (/^(title_background|auth-meadow)-/.test(name)) image.resize({ width: 1500, withoutEnlargement: true });
    const data = await image.webp({ quality: 86, alphaQuality: 95 }).toBuffer();
    if (data.length >= bytes) continue;
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
    const target = 'fl-' + hash + '.webp';
    fs.writeFileSync(path.join(dir, target), data);
    replacements.set(name, target);
    before += bytes;
    after += data.length;
  }
  const used = new Set();
  const entries = names.filter(n => /\.(js|css)$/.test(n)).map(n => path.join(dir, n));
  for (const file of [...entries, path.join(site, 'index.html')]) {
    let text = fs.readFileSync(file, 'utf8');
    for (const [name, target] of replacements) {
      if (!text.includes(name)) continue;
      used.add(name);
      text = text.replaceAll(name, target);
    }
    fs.writeFileSync(file, text);
  }
  for (const name of replacements.keys()) {
    if (!used.has(name)) throw Error('画像の参照が見つかりません ' + name);
    fs.unlinkSync(path.join(dir, name));
  }
  console.log('WebP', used.size, 'images', before, '->', after, 'bytes');
}
