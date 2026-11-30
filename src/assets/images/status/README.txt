状態アイコン一覧
既存28枚と新しい毒アイコンをこのフォルダに集約しています。
buff_*: 強化 / debuff_*: 弱体 / ailment_*: 状態異常
ailment_decline_1～5: 衰退の段階
ailment_poison_v2.png: 今回生成した毒アイコン（ゲームで使用）
ailment_poison.png: 既存素材（互換用に保存）

生成: built-in image_gen
Prompt: Create one square transparent-background status icon for a Japanese flower fantasy pixel-art RPG, 64x64 pixel-art aesthetic enlarged cleanly. A rounded dark-purple framed square badge with luminous violet interior, a small bright lime green poison droplet bearing a tiny ivory skull and two purple bubbles. Crisp dark outlines, simple readable silhouette at 28 pixels, restrained highlights, playful botanical magic, no text, no watermark. Centered badge fills 90% of canvas. This is a poison status UI icon.

今回決めた効果:
毒: 隠密の15秒の効果中、通常攻撃（地上・空中）の命中時に判定。
10秒間、毎秒花の攻撃力20%の防御無視ダメージ。重複せず再付与で期限更新。
衰退: 10秒間、1段階につき攻撃・防御5%低下、最大5段階。再付与で期限更新。
戦闘時計に追従し、ポーズ中は進まず、敵の死亡時にアイコンを消去。
検証: node scripts/check-battle-status.mjs / npm run build
