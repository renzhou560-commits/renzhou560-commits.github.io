import type { PhotoItem } from '../types';

interface CardSpec {
  id: string;
  caption: string;
  english: string;
  bgTop: string;
  bgBottom: string;
  accent: string;
  motif: 'cabin' | 'aurora' | 'tree' | 'lantern' | 'moon' | 'gift';
}

const DEFAULT_SPECS: CardSpec[] = [
  {
    id: 'default-1',
    caption: '极光下的圣诞夜 · 愿你岁岁常欢愉',
    english: 'UNDER THE NORTHERN LIGHTS',
    bgTop: '#081b33',
    bgBottom: '#1c4f66',
    accent: '#59ffd0',
    motif: 'aurora',
  },
  {
    id: 'default-2',
    caption: '雪落满屋檐 · 温暖都在身边',
    english: 'COZY WINTER CABIN',
    bgTop: '#161b33',
    bgBottom: '#432e3c',
    accent: '#ffd079',
    motif: 'cabin',
  },
  {
    id: 'default-3',
    caption: '把一整年的星光 · 折成礼物送给你',
    english: 'GOLDEN CHRISTMAS EVE',
    bgTop: '#1c1124',
    bgBottom: '#4d2a2f',
    accent: '#ffe39c',
    motif: 'tree',
  },
  {
    id: 'default-4',
    caption: '冬日提灯漫步 · 平安喜乐',
    english: 'WARM WINTER LANTERN',
    bgTop: '#0e1f2d',
    bgBottom: '#2d3b42',
    accent: '#ffba6b',
    motif: 'lantern',
  },
  {
    id: 'default-5',
    caption: '抬头看月亮和雪 · 明天会更好',
    english: 'SILENT STARRY NIGHT',
    bgTop: '#071226',
    bgBottom: '#1b3559',
    accent: '#b7f4ff',
    motif: 'moon',
  },
  {
    id: 'default-6',
    caption: '拆开属于你的冬日惊喜 · Merry Christmas',
    english: 'A SPECIAL GIFT FOR YOU',
    bgTop: '#24101d',
    bgBottom: '#5a2232',
    accent: '#ffd884',
    motif: 'gift',
  },
];

function drawCardCanvas(spec: CardSpec): string {
  const w = 640;
  const h = 760;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, spec.bgTop);
  grad.addColorStop(1, spec.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft bokeh glow
  const radial = ctx.createRadialGradient(w * 0.5, h * 0.42, 20, w * 0.5, h * 0.42, 300);
  radial.addColorStop(0, `${spec.accent}44`);
  radial.addColorStop(0.55, `${spec.accent}14`);
  radial.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, w, h);

  // Tiny background stars
  ctx.fillStyle = 'rgba(255, 250, 235, 0.72)';
  for (let i = 0; i < 65; i++) {
    const sx = ((i * 97 + 43) % (w - 40)) + 20;
    const sy = ((i * 61 + 29) % (h * 0.62)) + 24;
    const sr = (i % 3) * 0.8 + 0.9;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw artistic winter motif
  ctx.save();
  if (spec.motif === 'aurora') {
    for (let k = 0; k < 3; k++) {
      const aGrad = ctx.createLinearGradient(80, 120 + k * 45, 560, 290 + k * 45);
      aGrad.addColorStop(0, 'rgba(77,242,197,0)');
      aGrad.addColorStop(0.45, 'rgba(77,242,197,0.48)');
      aGrad.addColorStop(0.75, 'rgba(92,165,255,0.34)');
      aGrad.addColorStop(1, 'rgba(130,90,255,0)');
      ctx.strokeStyle = aGrad;
      ctx.lineWidth = 44 - k * 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(60, 260 + k * 25);
      ctx.bezierCurveTo(210, 120 + k * 35, 400, 310 - k * 20, 580, 170 + k * 20);
      ctx.stroke();
    }
    // Mountain silhouette
    ctx.fillStyle = '#071424';
    ctx.beginPath();
    ctx.moveTo(0, 570);
    ctx.lineTo(130, 415);
    ctx.lineTo(250, 500);
    ctx.lineTo(395, 375);
    ctx.lineTo(540, 495);
    ctx.lineTo(640, 435);
    ctx.lineTo(640, 760);
    ctx.lineTo(0, 760);
    ctx.closePath();
    ctx.fill();
  } else if (spec.motif === 'cabin') {
    // Snow hill
    ctx.fillStyle = '#dfe9f5';
    ctx.beginPath();
    ctx.ellipse(320, 625, 420, 160, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cabin body
    ctx.fillStyle = '#472a23';
    ctx.fillRect(215, 385, 210, 145);
    // Snowy roof
    ctx.fillStyle = '#f5f8fc';
    ctx.beginPath();
    ctx.moveTo(185, 395);
    ctx.lineTo(320, 290);
    ctx.lineTo(455, 395);
    ctx.closePath();
    ctx.fill();
    // Glowing warm window
    ctx.shadowColor = '#ffbe55';
    ctx.shadowBlur = 32;
    ctx.fillStyle = '#ffe299';
    ctx.fillRect(285, 428, 70, 56);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#5c3624';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(320, 428);
    ctx.lineTo(320, 484);
    ctx.moveTo(285, 456);
    ctx.lineTo(355, 456);
    ctx.stroke();
  } else if (spec.motif === 'tree') {
    // Golden layered tree illustration
    ctx.shadowColor = '#ffd573';
    ctx.shadowBlur = 24;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#1d6f56' : '#258768';
      ctx.beginPath();
      const topY = 205 + i * 68;
      const halfW = 68 + i * 38;
      ctx.moveTo(320, topY);
      ctx.lineTo(320 - halfW, topY + 115);
      ctx.lineTo(320 + halfW, topY + 115);
      ctx.closePath();
      ctx.fill();
    }
    // Star on top
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(320, 195, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Ornaments
    const dots = [
      [300, 285], [345, 310], [280, 365], [358, 385],
      [255, 450], [320, 440], [385, 460],
    ];
    for (const [dx, dy] of dots) {
      ctx.fillStyle = '#ffd578';
      ctx.beginPath();
      ctx.arc(dx, dy, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (spec.motif === 'lantern') {
    ctx.strokeStyle = '#f5d790';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(320, 120);
    ctx.lineTo(320, 235);
    ctx.stroke();
    ctx.shadowColor = '#ffae47';
    ctx.shadowBlur = 46;
    ctx.fillStyle = '#ffe4a1';
    ctx.beginPath();
    ctx.roundRect(245, 245, 150, 210, 24);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#3b2416';
    ctx.lineWidth = 10;
    ctx.strokeRect(245, 245, 150, 210);
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(225, 228, 190, 22);
    ctx.fillRect(225, 452, 190, 22);
  } else if (spec.motif === 'moon') {
    ctx.shadowColor = '#d4f6ff';
    ctx.shadowBlur = 42;
    ctx.fillStyle = '#f8fbff';
    ctx.beginPath();
    ctx.arc(320, 305, 102, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = spec.bgTop;
    ctx.beginPath();
    ctx.arc(358, 282, 92, 0, Math.PI * 2);
    ctx.fill();
    // Snowflakes
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2.5;
    for (const [fx, fy, fr] of [[180, 460, 16], [460, 420, 20], [315, 495, 14]]) {
      for (let a = 0; a < 3; a++) {
        const ang = (a * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(fx - Math.cos(ang) * fr, fy - Math.sin(ang) * fr);
        ctx.lineTo(fx + Math.cos(ang) * fr, fy + Math.sin(ang) * fr);
        ctx.stroke();
      }
    }
  } else {
    // Festive wrapped gift box
    ctx.shadowColor = '#ffd275';
    ctx.shadowBlur = 32;
    ctx.fillStyle = '#c92f47';
    ctx.beginPath();
    ctx.roundRect(205, 290, 230, 210, 16);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffd77a';
    ctx.fillRect(302, 290, 36, 210);
    ctx.fillRect(205, 378, 230, 34);
    // Ribbon bow
    ctx.strokeStyle = '#ffe5a3';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.ellipse(278, 266, 44, 24, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(362, 266, 44, 24, 0.35, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Elegant bottom gold divider & typography
  ctx.strokeStyle = 'rgba(255, 234, 178, 0.48)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(110, 618);
  ctx.lineTo(530, 618);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffebb6';
  ctx.font = '600 18px Georgia, serif';
  ctx.fillText(spec.english, w / 2, 654);

  ctx.fillStyle = 'rgba(255, 250, 240, 0.92)';
  ctx.font = '400 24px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif';
  ctx.fillText(spec.caption, w / 2, 698);

  return canvas.toDataURL('image/png');
}

export function createDefaultPhotoItems(): PhotoItem[] {
  return DEFAULT_SPECS.map((spec) => ({
    id: spec.id,
    url: drawCardCanvas(spec),
    caption: spec.caption,
  }));
}
