import Phaser from 'phaser';

type Brush = CanvasRenderingContext2D;
type Painter = (ctx: Brush, progress: number) => void;
const tau = Math.PI * 2;
const white = '#ffffec';

// Draw in half-resolution pixels. Each strip is uploaded once and shared by all casts.
const strips = {
  flame: [112, 80, 9, 205, slash(false)],
  veil: [112, 80, 10, 290, slash(true)],
  sunbeam: [176, 60, 14, 415, sunbeam],
  surf: [90, 66, 13, 445, surf],
  lotus: [92, 76, 16, 690, lotus],
  vines: [76, 80, 14, 620, vines],
} satisfies Record<string, [number, number, number, number, Painter]>;

export function playSkillArt(scene: Phaser.Scene, name: keyof typeof strips, x: number, y: number) {
  const key = 'flower-art-' + name;
  const [width, height, count, duration, paint] = strips[name];
  if (!scene.anims.exists(key)) {
    const columns = 4;
    const sheet = scene.textures.createCanvas(key, width * columns, height * Math.ceil(count / columns))!;
    const ctx = sheet.context;
    const frames = Array.from({ length: count }, (_, i) => {
      const left = (i % columns) * width;
      const top = Math.floor(i / columns) * height;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, width, height);
      ctx.clip();
      ctx.translate(left + width / 2, top + height / 2);
      paint(ctx, i / (count - 1));
      ctx.restore();
      sheet.add(i, 0, left, top, width, height);
      return { key, frame: i };
    });
    sheet.setFilter(Phaser.Textures.FilterMode.NEAREST);
    sheet.refresh();
    scene.anims.create({ key, frames, duration, repeat: 0 });
  }
  const sprite = scene.add.sprite(x, y, key, 0).setDepth(32).setScale(2).play(key);
  sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => sprite.destroy());
  return sprite;
}

function shape(c: Brush, color: string, path: string) {
  c.fillStyle = color;
  c.fill(new Path2D(path));
}

function star(c: Brush, x: number, y: number, r: number, color = white) {
  c.fillStyle = color;
  const a = Math.round(x), b = Math.round(y), n = Math.ceil(r);
  c.fillRect(a - n, b, 2 * n + 1, 1);
  c.fillRect(a, b - n, 1, 2 * n + 1);
  if (r > 2) c.fillRect(a - 1, b - 1, 3, 3);
}

function slash(violet: boolean): Painter {
  const [shadow, edge, fire, core] = violet
    ? ['#501b9e', '#9e4df6', '#d48aff', '#89faff']
    : ['#ac1633', '#ff4116', '#ff9114', '#ffeb55'];
  return (c, t) => {
    const open = Math.min(1, .55 + t * 2.6);
    c.globalAlpha = 1 - t ** 2;
    c.translate(-8 + 18 * t, -9 + 15 * t);
    c.scale(open, open);
    c.rotate((t - .22) * .72);
    // The scalloped back of the blade breaks into embers as its bright edge thins.
    c.save();
    c.translate(0, -10 * t);
    c.scale(1, 1 - .42 * t);
    shape(c, shadow, 'M-45 -19 Q15 -34 43 30 Q21 8 -9 8 L5 6 L-23 -5 L-8 -4 Z');
    shape(c, edge, 'M-52 -22 Q19 -33 43 30 Q20 4 -13 3 L-1 1 L-33 -10 L-15 -8 Z');
    shape(c, fire, 'M-48 -22 Q20 -30 43 30 Q26 8 8 5 L16 6 L-18 -7 L-4 -6 Z');
    shape(c, core, 'M-48 -22 Q20 -31 43 30 Q14 -17 -48 -22');
    shape(c, white, 'M-48 -22 Q23 -32 43 30 Q17 -24 -48 -22');
    c.restore();
    shape(c, core, 'M-23 -28 Q27 -25 44 17 Q23 -23 -23 -28 M-30 0 Q1 2 29 23 Q3 5 -30 0');
    shape(c, edge, 'M-15 -32 Q13 -31 30 -12 Q11 -29 -15 -32 M-18 5 L8 14 L-5 8 Z');
    for (let i = 0; i < 19; i++) {
      const u = i / 19;
      const x = -34 + u * 73 - t * (7 + i % 5 * 4);
      const y = -20 + u * u * 44 + Math.sin(i * 7) * (9 + t * 14);
      star(c, x, y, i % 5 ? .6 : 2.6, [core, fire, white][i % 3]);
    }
  };
}

function sunbeam(c: Brush, t: number) {
  const power = Math.min(1, .28 + 6 * t) * (1 - t ** 3);
  c.globalAlpha = Math.min(1, power * 2);
  c.save();
  c.scale(1, power);
  shape(c, '#ee550b', 'M-81 -13 L61 -7 L80 0 L61 7 L-81 13 Z');
  shape(c, '#ffba10', 'M-81 -11 L71 -6 L80 0 L71 6 L-81 11 Z');
  shape(c, '#fff578', 'M-81 -9 L78 -3 L80 0 L78 3 L-81 9 Z');
  shape(c, white, 'M-81 -6 L80 0 L-81 6 Z');
  for (const side of [-1, 1]) {
    c.save();
    c.scale(1, side);
    for (let i = 0; i < 8; i++) {
      const x = (i * 43 + t * 185) % 146 - 80;
      c.fillStyle = i % 2 ? white : '#ffc834';
      c.fillRect(Math.round(x), 9 + i % 4 * 2, Math.min(80 - x, 12 + i % 3 * 11), 1);
    }
    c.strokeStyle = '#ffed68';
    c.lineWidth = 1.5;
    c.beginPath();
    for (let x = -80; x <= 80; x += 2) {
      c.lineTo(x, Math.sin(x * .074 - t * 13) * (13 - .05 * x));
    }
    c.stroke();
    c.restore();
  }
  c.restore();
  for (let i = 0; i < 4; i++) {
    const u = (i / 4 + t * .79) % 1;
    c.strokeStyle = i % 2 ? '#ffad1b' : white;
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(-78 + u * 150, 0, 3 + u * 2, (25 - 13 * u) * power, -.18, 0, tau);
    c.stroke();
  }
  c.translate(78, 0);
  c.scale(power, power);
  shape(c, '#ffac18', 'M-9 0 L-3 -4 L0 -21 L3 -4 L10 0 L3 4 L0 21 L-3 4 Z');
  shape(c, white, 'M-17 0 L-2 -3 L0 -17 L2 -3 L8 0 L2 3 L0 17 L-2 3 Z');
}

function surf(c: Brush, t: number) {
  c.globalAlpha = Math.min(1, 1.7 * (1 - t));
  c.translate(-11 + 18 * t, 14);
  c.scale(1, .42 + .62 * Math.sin(t * Math.PI));
  shape(c, '#164ebc', 'M-42 1 Q-9 -2 4 -23 Q17 -46 32 -33 Q40 -26 32 -16 Q31 -27 24 -22 Q12 -10 36 0 Q11 6 -42 1');
  shape(c, '#018deb', 'M-42 0 Q-11 -4 3 -25 Q23 -49 35 -27 Q29 -34 21 -25 Q8 -10 29 0 Q7 3 -42 0');
  shape(c, '#32e5ff', 'M-43 0 Q-16 -3 0 -24 Q21 -49 35 -30 Q19 -39 7 -17 Q2 -8 -14 -4 Q6 -7 13 -18 Q5 0 -43 0');
  shape(c, white, 'M-36 -2 Q-15 -7 -1 -25 Q5 -35 10 -33 Q16 -41 21 -37 Q32 -38 35 -29 Q40 -26 34 -19 Q35 -27 28 -26 Q31 -33 21 -30 L24 -33 Q10 -30 9 -22 L8 -26 Q-8 -5 -36 -2');
  shape(c, '#9dffff', 'M-8 0 Q6 -3 14 -13 Q13 -6 25 -2 L21 -5 L39 1 L17 2 L22 0 Z');
  for (let i = 0; i < 18; i++) {
    const x = -15 + (i * 13 % 49) + 10 * t;
    const y = -19 - i % 6 * 3 - 14 * Math.sin(Math.PI * t) + 21 * t * t;
    star(c, x, y, i % 5 === 0 ? 2 : .8, i % 3 ? white : '#42eaff');
  }
}

function lotus(c: Brush, t: number) {
  c.globalAlpha = Math.min(1, (1 - t) * 2);
  c.translate(0, 17 - 10 * t);
  const open = 1 - (1 - t) ** 4;
  for (let i = -3; i <= 3; i++) {
    c.save();
    c.rotate(i * (.11 + .32 * open));
    c.scale(.5 + open * .5, (.45 + .55 * open) * (1 - Math.abs(i) * .07));
    shape(c, '#3272de', 'M0 1 Q-16 -14 0 -39 Q16 -14 0 1');
    shape(c, '#62daff', 'M0 -1 Q-13 -16 0 -38 Q12 -17 0 -1');
    shape(c, white, 'M0 -37 Q12 -17 0 -1 Q7 -16 0 -37 M0 -2 Q-12 -18 0 -37 Q-8 -17 0 -2');
    c.restore();
  }
  star(c, 0, -4, 8 * open);
  for (let i = 0; i < 9; i++) star(c, (i * 19 % 78) - 39, -(i % 4) * 7 - 26 * t, 1 + (i % 3));
}

function vines(c: Brush, t: number) {
  c.globalAlpha = Math.min(1, (1 - t) * 3);
  const rise = Math.min(1, .26 + 2.1 * t);
  for (const side of [-1, 1]) {
    c.save();
    c.translate(0, 25);
    c.scale(side, rise);
    shape(c, '#5129ae', 'M-25 3 Q-18 -13 15 -25 L21 -36 L20 -29 Q31 -39 20 -54 Q38 -43 23 -25 L31 -27 L16 -19 Q-5 -12 -25 3');
    shape(c, '#d6baff', 'M-25 3 Q-14 -11 15 -23 Q34 -35 20 -54 Q37 -38 15 -21 Q-6 -11 -25 3');
    shape(c, '#856aff', 'M21 -51 Q6 -44 9 -36 Q18 -39 21 -51 M24 -36 Q34 -35 35 -45 Q29 -45 24 -36');
    c.restore();
  }
  for (let i = 0; i < 6; i++) {
    const a = i * tau / 6 + t * .7;
    star(c, 27 * Math.cos(a), 27 * Math.sin(a), i % 2 ? 3 : 1.5, '#fbefff');
  }
}
