/**
 * 卡包美术：纯程序绘制，不碰外部图片。
 * 画布固定 104 × 150（设计稿单位），按目标像素宽等比缩放，缩略图与 WebGL 纹理共用。
 * 层次：底色 → 图案 → 箔带 → 徽章 → 星屑 → 封条 → 内框 → 铭牌 → 档位条 →
 * 数量标签 → 高光 → 暗角 → 锯齿边。
 */

export interface PackArtOptions {
  /** 包的主色相 0~360 */
  hue: number;
  /** 图案标识，见设计文档 §3.1 */
  pattern: string;
  title: string;
  subtitle: string;
  /** 每包出几张卡（写在包面上） */
  cardCount: number;
  /** 封顶档位（决定档位条的显示范围） */
  maxTier: string;
  /** season / year / tag / craft，决定底色材质 */
  layer: string;
  width: number;
  height: number;
}

/** 顶部封边宽度（占包高）。撕掉的就是这一条：撕口压在这条边的内缘上 */
export const SEAL_RATIO = 0.118;

/** 齿孔线（封边中间那排小孔） */
export const STRIP_RATIO = 0.078;

/** 设计稿单位 */
const U_W = 104;
const U_H = 150;

const TIER_ORDER = ['N', 'R', 'SR', 'SSR', 'UR'] as const;

/** 档位徽章配色：[暗, 亮, 字色] */
const TIER_CHIPS: Record<string, [string, string, string]> = {
  N: ['#b9b1a2', '#ece5d8', '#413a30'],
  R: ['#1d4590', '#4a86e6', '#eef6ff'],
  SR: ['#4f2796', '#9c6cf0', '#f8efff'],
  SSR: ['#a86c0d', '#f6d470', '#3a2500'],
  UR: ['#ff3d7f', '#f5c400', '#ffffff']
};

const hsla = (h: number, s: number, l: number, a = 1) =>
  `hsla(${((h % 360) + 360) % 360}, ${s}%, ${l}%, ${a})`;

/** 确定性伪随机：同一包每次绘制完全一致 */
const rng = (seed: number) => {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
};

const seedOf = (options: PackArtOptions) =>
  Math.round(options.hue) * 131 +
  options.pattern.length * 977 +
  options.title.length * 37 +
  options.cardCount * 7919;

const FONT =
  '"PingFang SC","Noto Sans SC","Microsoft YaHei",system-ui,sans-serif';

const setFont = (ctx: CanvasRenderingContext2D, size: number, weight = 700) => {
  ctx.font = `${weight} ${size}px ${FONT}`;
};

/** 带字距的居中文字 */
const spacedText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  tracking: number
) => {
  const chars = [...text];
  const width =
    chars.reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) +
    tracking * Math.max(0, chars.length - 1);
  let x = cx - width / 2;
  const align = ctx.textAlign;
  ctx.textAlign = 'left';
  for (const ch of chars) {
    ctx.fillText(ch, x, y);
    x += ctx.measureText(ch).width + tracking;
  }
  ctx.textAlign = align;
};

/* ------------------------------------------------------------------ */
/* 背景                                                                */
/* ------------------------------------------------------------------ */

const paintGround = (
  ctx: CanvasRenderingContext2D,
  { hue, layer, pattern }: PackArtOptions,
  rnd: () => number
) => {
  const g = ctx.createLinearGradient(0, 0, U_W * 0.55, U_H);

  if (layer === 'craft') {
    // 星尘合成：冷银蓝烫箔，与年度总包的金色区分开
    ['#f4fbff', '#a9d8ee', '#4f84a8', '#d6eefc', '#ffffff', '#7fb6d2'].forEach(
      (c, i, arr) => g.addColorStop(i / (arr.length - 1), c)
    );
  } else if (layer === 'season') {
    // 夜番：深邃的夜空，靠星云与星点撑住画面
    g.addColorStop(0, hsla(hue, 62, 20));
    g.addColorStop(0.5, hsla(hue - 10, 58, 12));
    g.addColorStop(1, hsla(hue + 18, 52, 7));
  } else if (layer === 'year') {
    g.addColorStop(0, hsla(hue, 58, 44));
    g.addColorStop(0.55, hsla(hue - 12, 60, 26));
    g.addColorStop(1, hsla(hue + 10, 50, 13));
  } else {
    g.addColorStop(0, hsla(hue, 66, 46));
    g.addColorStop(0.55, hsla(hue - 12, 62, 30));
    g.addColorStop(1, hsla(hue + 14, 54, 15));
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, U_W, U_H);

  // 色块云斑：让底色不是一根直直的渐变
  for (const [x, y, rad, alpha] of [
    [0.18, 0.22, 0.55, 0.3],
    [0.86, 0.7, 0.6, 0.24],
    [0.62, 0.1, 0.4, 0.16],
    [0.2, 0.9, 0.45, 0.2]
  ] as const) {
    const neb = ctx.createRadialGradient(
      x * U_W,
      y * U_H,
      0,
      x * U_W,
      y * U_H,
      rad * U_W
    );
    neb.addColorStop(0, hsla(hue + 40, 90, 68, alpha));
    neb.addColorStop(1, hsla(hue + 40, 90, 68, 0));
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, U_W, U_H);
  }

  // 星点：夜番与年度包更密
  const density =
    layer === 'season'
      ? 78
      : layer === 'year'
        ? 52
        : layer === 'craft'
          ? 42
          : 26;
  for (let i = 0; i < density; i += 1) {
    const x = rnd() * U_W;
    const y = rnd() * U_H;
    const big = rnd() > 0.9;
    const r = big ? 0.34 + rnd() * 0.3 : 0.1 + rnd() * 0.18;
    ctx.fillStyle = `rgba(255,255,255,${0.22 + rnd() * 0.7})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 四芒星：箔面上的十字光
  for (let i = 0; i < (layer === 'craft' ? 8 : 6); i += 1) {
    const x = rnd() * U_W;
    const y = rnd() * U_H;
    const k = 0.7 + rnd() * 1.2;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, k * 3);
    glow.addColorStop(0, 'rgba(220,232,255,.5)');
    glow.addColorStop(1, 'rgba(220,232,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - k * 3, y - k * 3, k * 6, k * 6);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(x, y - k * 2);
    ctx.quadraticCurveTo(x, y, x + k * 2, y);
    ctx.quadraticCurveTo(x, y, x, y + k * 2);
    ctx.quadraticCurveTo(x, y, x - k * 2, y);
    ctx.quadraticCurveTo(x, y, x, y - k * 2);
    ctx.fill();
  }

  // 主题底纹
  paintMotif(ctx, pattern, hue, rnd);
};

/** 底纹：低对比，只负责「这包属于哪一族」的识别 */
const paintMotif = (
  ctx: CanvasRenderingContext2D,
  pattern: string,
  hue: number,
  rnd: () => number
) => {
  ctx.save();
  ctx.lineCap = 'round';
  const light = `rgba(255,255,255,0.16)`;
  const deep = hsla(hue, 70, 8, 0.3);

  switch (pattern) {
    case 'sakura': {
      // 花瓣雨：大小错落，密而不乱
      for (let i = 0; i < 34; i += 1) {
        const x = rnd() * U_W;
        const y = 14 + rnd() * 120;
        const r = 0.7 + rnd() * 1.5;
        ctx.globalAlpha = 0.16 + rnd() * 0.3;
        ctx.fillStyle = light;
        for (let p = 0; p < 5; p += 1) {
          const a = (p / 5) * Math.PI * 2 + rnd() * 0.2;
          ctx.beginPath();
          ctx.ellipse(
            x + Math.cos(a) * r * 0.75,
            y + Math.sin(a) * r * 0.75,
            r * 0.75,
            r * 0.45,
            a,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      }
      break;
    }
    case 'cloud': {
      ctx.globalAlpha = 0.15;
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.45;
      for (let row = 0; row < 5; row += 1) {
        const y = 26 + row * 22;
        ctx.beginPath();
        for (let x = -6; x < U_W + 8; x += 7) {
          const lift = 3 + rnd() * 1.5;
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + 2.5, y - lift, x + 5, y);
          ctx.quadraticCurveTo(x + 7, y + 1.6, x + 8.5, y);
        }
        ctx.stroke();
      }
      break;
    }
    case 'starwave': {
      ctx.globalAlpha = 0.14;
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.4;
      for (let i = 0; i < 6; i += 1) {
        const y = 24 + i * 20;
        ctx.beginPath();
        for (let x = 0; x <= U_W; x += 2) {
          const yy = y + Math.sin((x / U_W) * Math.PI * 4 + i * 0.8) * 2.4;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      break;
    }
    case 'ripple': {
      ctx.globalAlpha = 0.13;
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.45;
      for (let i = 0; i < 8; i += 1) {
        ctx.beginPath();
        ctx.ellipse(52, 78, 6 + i * 6.4, 4 + i * 4.4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'radial': {
      ctx.globalAlpha = 0.1;
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.55;
      for (let i = 0; i < 30; i += 1) {
        const a = (i / 30) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(52 + Math.cos(a) * 8, 78 + Math.sin(a) * 8);
        ctx.lineTo(52 + Math.cos(a) * 90, 78 + Math.sin(a) * 110);
        ctx.stroke();
      }
      break;
    }
    case 'lattice': {
      ctx.globalAlpha = 0.13;
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.35;
      const step = 9;
      for (let x = -U_H; x < U_W + U_H; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + U_H * 0.65, U_H);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, U_H);
        ctx.lineTo(x + U_H * 0.65, 0);
        ctx.stroke();
      }
      break;
    }
    case 'book': {
      ctx.globalAlpha = 0.14;
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.4;
      for (let i = 0; i < 9; i += 1) {
        const y = 20 + i * 14;
        ctx.beginPath();
        ctx.moveTo(8, y);
        ctx.lineTo(96, y + 2);
        ctx.stroke();
      }
      break;
    }
    case 'pad': {
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = deep;
      for (let i = 0; i < 18; i += 1) {
        const x = 8 + rnd() * 88;
        const y = 18 + rnd() * 112;
        ctx.beginPath();
        ctx.arc(x, y, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'film': {
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = light;
      for (let x = 4; x < U_W; x += 9) {
        ctx.fillRect(x, 15, 3.6, 4);
        ctx.fillRect(x, 131, 3.6, 4);
      }
      break;
    }
    case 'gear': {
      ctx.globalAlpha = 0.12;
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.4;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(52, 78, 18 + i * 16, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'flame': {
      // 火舌：自下而上摇曳，亮暗两层叠出层次
      for (let i = 0; i < 8; i += 1) {
        const x = 6 + rnd() * 92;
        const baseY = 112 + rnd() * 32;
        const h = 22 + rnd() * 32;
        ctx.globalAlpha = 1;
        ctx.fillStyle = i % 2 === 0 ? light : hsla(hue + 28, 95, 72, 0.2);
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.bezierCurveTo(
          x - h * 0.42,
          baseY - h * 0.32,
          x - h * 0.1,
          baseY - h * 0.55,
          x - h * 0.06,
          baseY - h * 0.84
        );
        ctx.bezierCurveTo(
          x + h * 0.18,
          baseY - h * 0.66,
          x + h * 0.42,
          baseY - h * 0.48,
          x + h * 0.34,
          baseY - h * 0.24
        );
        ctx.bezierCurveTo(
          x + h * 0.24,
          baseY - h * 0.1,
          x + h * 0.14,
          baseY - h * 0.02,
          x,
          baseY
        );
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'frost': {
      // 散落的六角冰晶
      ctx.globalAlpha = 0.16;
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.4;
      for (let i = 0; i < 9; i += 1) {
        const cx = rnd() * U_W;
        const cy = 20 + rnd() * 112;
        const r = 3.5 + rnd() * 5.5;
        for (let arm = 0; arm < 6; arm += 1) {
          const a = (arm / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          ctx.stroke();
          for (const t of [0.55, 0.8]) {
            const bx = cx + Math.cos(a) * r * t;
            const by = cy + Math.sin(a) * r * t;
            const len = r * 0.3;
            for (const s of [-1, 1]) {
              const ba = a + s * 0.85;
              ctx.beginPath();
              ctx.moveTo(bx, by);
              ctx.lineTo(bx + Math.cos(ba) * len, by + Math.sin(ba) * len);
              ctx.stroke();
            }
          }
        }
      }
      break;
    }
    case 'leaf': {
      // 斜向枝叶：主脉两侧对生叶片
      ctx.globalAlpha = 0.15;
      ctx.strokeStyle = light;
      ctx.fillStyle = light;
      ctx.lineWidth = 0.45;
      for (let i = 0; i < 5; i += 1) {
        const x0 = -8 + rnd() * 28;
        const y0 = 26 + i * 23 + rnd() * 8;
        const dx = 78 + rnd() * 20;
        const dy = 6 + rnd() * 12;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(x0 + dx * 0.5, y0 - 8, x0 + dx, y0 + dy);
        ctx.stroke();
        for (let j = 0; j < 5; j += 1) {
          const t = 0.16 + j * 0.15;
          const bx = x0 + dx * t;
          const by = y0 - Math.sin(t * Math.PI) * 5 + dy * t;
          for (const s of [-1, 1]) {
            ctx.save();
            ctx.translate(bx, by);
            ctx.rotate(Math.atan2(dy, dx) + s * 0.95);
            ctx.beginPath();
            ctx.ellipse(6, 0, 6.4, 2.3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }
      break;
    }
    case 'moon': {
      // 月牙与十字星
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = light;
      for (let i = 0; i < 4; i += 1) {
        const cx = 16 + i * 24 + rnd() * 4;
        const cy = 34 + (i % 2) * 42 + rnd() * 18;
        const r = 8 + rnd() * 7;
        ctx.beginPath();
        ctx.arc(cx, cy, r, Math.PI * 0.5, Math.PI * 1.5, false);
        ctx.quadraticCurveTo(cx + r * 0.52, cy, cx, cy - r);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 0.18;
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.45;
      for (let i = 0; i < 8; i += 1) {
        const x = rnd() * U_W;
        const y = 18 + rnd() * 112;
        const r = 1.2 + rnd() * 1.4;
        ctx.beginPath();
        ctx.moveTo(x - r * 2.2, y);
        ctx.lineTo(x + r * 2.2, y);
        ctx.moveTo(x, y - r * 2.2);
        ctx.lineTo(x, y + r * 2.2);
        ctx.stroke();
      }
      break;
    }
    case 'hex': {
      // 蜂巢：错位六边形网格
      ctx.globalAlpha = 0.13;
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.4;
      const r = 5.8;
      const stepX = Math.sqrt(3) * r;
      let row = 0;
      for (let y = 20; y < 134; y += r * 1.5) {
        for (let x = (row % 2 ? stepX / 2 : 0) - 4; x < U_W + 8; x += stepX) {
          ctx.beginPath();
          for (let k = 0; k < 6; k += 1) {
            const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
            const px = x + Math.cos(a) * r;
            const py = y + Math.sin(a) * r;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
        row += 1;
      }
      break;
    }
    case 'bolt': {
      // 折线闪电
      ctx.globalAlpha = 0.17;
      ctx.strokeStyle = light;
      ctx.lineWidth = 0.8;
      ctx.lineJoin = 'miter';
      for (let i = 0; i < 5; i += 1) {
        const x = 10 + rnd() * 78;
        const y = 18 + rnd() * 54;
        const s = 12 + rnd() * 12;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - s * 0.45, y + s * 0.95);
        ctx.lineTo(x - s * 0.02, y + s * 0.9);
        ctx.lineTo(x - s * 0.34, y + s * 1.8);
        ctx.moveTo(x - s * 0.22, y + s * 1.22);
        ctx.lineTo(x + s * 0.2, y + s * 0.88);
        ctx.stroke();
      }
      break;
    }
    case 'circuit': {
      // 电路走线与焊点
      ctx.globalAlpha = 0.16;
      ctx.strokeStyle = light;
      ctx.fillStyle = light;
      ctx.lineWidth = 0.45;
      for (let i = 0; i < 14; i += 1) {
        const x = 6 + Math.floor(rnd() * 10) * 9;
        const y = 20 + Math.floor(rnd() * 11) * 10;
        const len = 12 + rnd() * 24;
        const bend = 5 + rnd() * 9;
        const sx = rnd() > 0.5 ? 1 : -1;
        const sy = rnd() > 0.5 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        if (rnd() > 0.5) {
          const midX = x + len * 0.55;
          const endY = y + sy * bend;
          ctx.lineTo(midX, y);
          ctx.lineTo(midX + sx * bend, endY);
          ctx.lineTo(x + len, endY);
        } else {
          const midY = y + len * 0.55;
          const endX = x + sx * bend;
          ctx.lineTo(x, midY);
          ctx.lineTo(endX, midY + sy * bend);
          ctx.lineTo(endX, y + len);
        }
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'music': {
      // 两段弯曲五线谱与音符
      ctx.globalAlpha = 0.15;
      ctx.strokeStyle = light;
      ctx.fillStyle = light;
      ctx.lineWidth = 0.4;
      for (let row = 0; row < 2; row += 1) {
        const baseY = 38 + row * 58;
        for (let line = 0; line < 5; line += 1) {
          const y = baseY + line * 3.6;
          ctx.beginPath();
          for (let x = -4; x <= U_W + 4; x += 4) {
            const yy = y + Math.sin((x / U_W) * Math.PI * 2 + row) * 2;
            if (x === -4) ctx.moveTo(x, yy);
            else ctx.lineTo(x, yy);
          }
          ctx.stroke();
        }
        for (let n = 0; n < 3; n += 1) {
          const nx = 20 + n * 28 + rnd() * 6;
          const ny = baseY + 5 + (n % 2) * 4;
          ctx.beginPath();
          ctx.ellipse(nx, ny, 3.2, 2.2, -0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(nx + 2.9, ny - 0.8);
          ctx.lineTo(nx + 2.9, ny - 14);
          ctx.quadraticCurveTo(nx + 8, ny - 13, nx + 8, ny - 8);
          ctx.stroke();
        }
      }
      break;
    }
    default: {
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = light;
      for (let i = 0; i < 40; i += 1) {
        ctx.beginPath();
        ctx.arc(rnd() * U_W, rnd() * U_H, 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
};

/** 棱镜箔带：金属膜在光下的彩虹条纹 */
const paintPrism = (
  ctx: CanvasRenderingContext2D,
  hue: number,
  strength: number,
  rnd: () => number
) => {
  if (strength <= 0) return;
  const hues = [
    hsla(hue + 40, 90, 72, 0.5),
    hsla(hue + 160, 88, 70, 0.5),
    hsla(hue + 90, 92, 74, 0.5),
    hsla(hue + 240, 88, 72, 0.5),
    hsla(hue + 300, 90, 74, 0.5)
  ];
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = strength;
  for (let i = 0; i < 14; i += 1) {
    const x = -U_H + i * ((U_W + U_H) / 13);
    const bw = 2 + rnd() * 6;
    ctx.fillStyle = hues[i % hues.length];
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + bw, 0);
    ctx.lineTo(x + bw + U_H * 0.55, U_H);
    ctx.lineTo(x + U_H * 0.55, U_H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* 徽章                                                                */
/* ------------------------------------------------------------------ */

const paintEmblem = (
  ctx: CanvasRenderingContext2D,
  { pattern, hue, layer }: PackArtOptions
) => {
  const cx = 52;
  const cy = 67;
  const R = 21.5;
  const accent = hsla(hue, 90, 82);
  const glint = hsla(hue, 92, 96);

  // 背后的光晕
  const halo = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 2.1);
  halo.addColorStop(0, hsla(hue, 95, 72, 0.55));
  halo.addColorStop(0.55, hsla(hue, 95, 62, 0.16));
  halo.addColorStop(1, hsla(hue, 95, 62, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(cx - R * 2.1, cy - R * 2.1, R * 4.2, R * 4.2);

  // 底盘：内亮外深的圆形压印
  const disc = ctx.createRadialGradient(
    cx - R * 0.3,
    cy - R * 0.45,
    R * 0.1,
    cx,
    cy,
    R
  );
  disc.addColorStop(0, hsla(hue, 72, 40, 0.72));
  disc.addColorStop(0.72, hsla(hue, 66, 18, 0.78));
  disc.addColorStop(1, hsla(hue, 60, 10, 0.86));
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();

  // 双圈
  ctx.strokeStyle = 'rgba(255,255,255,.9)';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = hsla(hue, 85, 78, 0.55);
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 2.4, 0, Math.PI * 2);
  ctx.stroke();

  // 刻度点：像硬币边缘的齿
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  for (let i = 0; i < 36; i += 1) {
    const a = (i / 36) * Math.PI * 2;
    const big = i % 3 === 0;
    ctx.beginPath();
    ctx.arc(
      cx + Math.sin(a) * (R - 4.2),
      cy - Math.cos(a) * (R - 4.2),
      big ? 0.5 : 0.26,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // 图形本体
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(255,255,255,.92)';
  ctx.fillStyle = 'rgba(255,255,255,.16)';
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (pattern) {
    case 'sakura': {
      // 五瓣花 + 花蕊
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.ellipse(
          Math.cos(a) * 7.2,
          Math.sin(a) * 7.2,
          5.6,
          3.4,
          a,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = 'rgba(255,235,245,.42)';
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 2.2, Math.sin(a) * 2.2);
        ctx.lineTo(Math.cos(a) * 6, Math.sin(a) * 6);
        ctx.stroke();
      }
      break;
    }
    case 'cloud': {
      // 祥云：三个圆弧拼轮廓，下面挂三道雨丝
      ctx.beginPath();
      ctx.arc(-6.5, -2, 5.6, Math.PI * 0.5, Math.PI * 1.5);
      ctx.arc(-1, -6.5, 7.2, Math.PI * 1.05, Math.PI * 1.95);
      ctx.arc(7.5, -1.5, 6, Math.PI * 1.45, Math.PI * 0.55);
      ctx.lineTo(11.5, 4);
      ctx.lineTo(-11.5, 4);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,.28)';
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-7 + i * 7, 7.4);
        ctx.lineTo(-9.4 + i * 7, 14);
        ctx.stroke();
      }
      break;
    }
    case 'starwave': {
      // 主星 + 环绕小星 + 波浪
      const star = (r: number, points = 5) => {
        ctx.beginPath();
        for (let i = 0; i < points * 2; i += 1) {
          const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
          const rr = i % 2 === 0 ? r : r * 0.44;
          const x = Math.cos(a) * rr;
          const y = Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
      };
      star(13);
      ctx.fillStyle = 'rgba(255,248,214,.5)';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = glint;
      for (const [x, y, r] of [
        [-15, -12, 2.4],
        [14, -9, 1.8],
        [15, 13, 2.1]
      ] as const) {
        star(r, 4);
        ctx.save();
        ctx.translate(x, y);
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case 'ripple': {
      // 同心涟漪 + 中心水滴
      for (let i = 1; i <= 3; i += 1) {
        ctx.beginPath();
        ctx.ellipse(0, 2, 4 + i * 5.2, 2.6 + i * 3.4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.bezierCurveTo(5, -4, 6, 0, 0, 5);
      ctx.bezierCurveTo(-6, 0, -5, -4, 0, -11);
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'radial': {
      // 放射光 + 圆心
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2;
        const long = i % 2 === 0;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 5, Math.sin(a) * 5);
        ctx.lineTo(
          Math.cos(a) * (long ? 17 : 11),
          Math.sin(a) * (long ? 17 : 11)
        );
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'lattice': {
      // 菱形格 + 中心宝石
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 16.5, 0, Math.PI * 2);
      ctx.clip();
      ctx.lineWidth = 0.6;
      for (let i = -3; i <= 3; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-18, i * 5.4);
        ctx.lineTo(18, i * 5.4);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i * 5.4, -18);
        ctx.lineTo(i * 5.4, 18);
        ctx.stroke();
      }
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(0, -8.5);
      ctx.lineTo(7, 0);
      ctx.lineTo(0, 8.5);
      ctx.lineTo(-7, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'book': {
      // 摊开的书
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.bezierCurveTo(-6, -13, -13, -12, -15, -10);
      ctx.lineTo(-15, 11);
      ctx.bezierCurveTo(-12, 9, -6, 10, 0, 13);
      ctx.bezierCurveTo(6, 10, 12, 9, 15, 11);
      ctx.lineTo(15, -10);
      ctx.bezierCurveTo(13, -12, 6, -13, 0, -10);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 13);
      ctx.stroke();
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-11, -4 + i * 5);
        ctx.lineTo(-3, -3 + i * 5);
        ctx.moveTo(3, -3 + i * 5);
        ctx.lineTo(11, -4 + i * 5);
        ctx.stroke();
      }
      break;
    }
    case 'pad': {
      // 手柄
      ctx.beginPath();
      ctx.roundRect(-16, -9, 32, 18, 6);
      ctx.fillStyle = 'rgba(255,255,255,.28)';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-9, -3);
      ctx.lineTo(-9, 5);
      ctx.moveTo(-13, 1);
      ctx.lineTo(-5, 1);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(7, -1, 2.2, 0, Math.PI * 2);
      ctx.arc(11, 4, 2.2, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'film': {
      // 胶片 + 播放键
      ctx.beginPath();
      ctx.roundRect(-15, -11, 30, 22, 2.4);
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      for (let i = 0; i < 4; i += 1) {
        ctx.fillRect(-12 + i * 7.6, -9.4, 3.2, 3);
        ctx.fillRect(-12 + i * 7.6, 6.4, 3.2, 3);
      }
      ctx.beginPath();
      ctx.moveTo(-3.5, -3.6);
      ctx.lineTo(5.6, 0);
      ctx.lineTo(-3.5, 4);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.fill();
      break;
    }
    case 'gear': {
      // 齿轮
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
        ctx.lineTo(Math.cos(a) * 15, Math.sin(a) * 15);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.26)';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'flame': {
      // 外焰 + 内焰
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.bezierCurveTo(9, -8, 12, -2, 11, 5);
      ctx.bezierCurveTo(10, 13, 4, 17, 0, 17);
      ctx.bezierCurveTo(-5, 17, -11, 13, -11, 5);
      ctx.bezierCurveTo(-11, -2, -6, -6, -3, -11);
      ctx.bezierCurveTo(-2, -6, -1, -4, 0, -3);
      ctx.bezierCurveTo(1, -8, 0, -12, 0, -16);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,180,90,.36)';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -3);
      ctx.bezierCurveTo(4, 2, 5, 6, 3, 10);
      ctx.bezierCurveTo(1, 13, -2, 13, -4, 10);
      ctx.bezierCurveTo(-6, 6, -4, 2, 0, -3);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,240,180,.6)';
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'frost': {
      // 六角雪花
      for (let arm = 0; arm < 6; arm += 1) {
        const a = (arm / 6) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 14.5, Math.sin(a) * 14.5);
        ctx.stroke();
        for (const t of [0.55, 0.8]) {
          const bx = Math.cos(a) * 14.5 * t;
          const by = Math.sin(a) * 14.5 * t;
          for (const s of [-1, 1]) {
            const ba = a + s * 0.9;
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(ba) * 4.4, by + Math.sin(ba) * 4.4);
            ctx.stroke();
          }
        }
      }
      ctx.beginPath();
      ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.42)';
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'leaf': {
      // 单片叶 + 叶脉
      ctx.save();
      ctx.rotate(-0.55);
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.bezierCurveTo(11, -9, 11, 8, 0, 16);
      ctx.bezierCurveTo(-11, 8, -11, -9, 0, -16);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,.3)';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(0, 16);
      ctx.stroke();
      for (let i = 0; i < 4; i += 1) {
        const y = -7 + i * 5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(6 - i * 0.6, y + 4);
        ctx.moveTo(0, y);
        ctx.lineTo(-6 + i * 0.6, y + 4);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'moon': {
      // 月牙 + 伴星
      ctx.beginPath();
      ctx.arc(0, 0, 15, Math.PI * 0.5, Math.PI * 1.5, false);
      ctx.quadraticCurveTo(8, 0, 0, -15);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,.42)';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(9, -8, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = glint;
      ctx.fill();
      break;
    }
    case 'hex': {
      // 双层六边形 + 核心
      for (const [r, filled] of [
        [15.5, true],
        [9.5, false]
      ] as const) {
        ctx.beginPath();
        for (let k = 0; k < 6; k += 1) {
          const a = (k / 6) * Math.PI * 2;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        if (filled) {
          ctx.fillStyle = 'rgba(255,255,255,.28)';
          ctx.fill();
        }
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'bolt': {
      // 闪电
      ctx.beginPath();
      ctx.moveTo(4, -16);
      ctx.lineTo(-8, 1);
      ctx.lineTo(-1, 1);
      ctx.lineTo(-5, 16);
      ctx.lineTo(9, -3);
      ctx.lineTo(1, -3);
      ctx.lineTo(6, -16);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,240,170,.5)';
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'circuit': {
      // 芯片与引脚走线
      ctx.beginPath();
      ctx.roundRect(-8, -8, 16, 16, 2);
      ctx.fillStyle = 'rgba(255,255,255,.28)';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-3, -3, 6, 6, 1);
      ctx.stroke();
      for (const [sx, sy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0]
      ] as const) {
        for (let i = 0; i < 3; i += 1) {
          const off = (i - 1) * 4.5;
          const px = sx === 0 ? off : sx * 8;
          const py = sy === 0 ? off : sy * 8;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + sx * 4.5, py + sy * 4.5);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(sx * 13.5, sy * 13.5, 1.5, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case 'music': {
      // 双八分音符
      const note = (x: number, y: number) => {
        ctx.beginPath();
        ctx.ellipse(x, y, 4.2, 3, -0.35, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,.42)';
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + 3.7, y - 0.8);
        ctx.lineTo(x + 3.7, y - 16);
        ctx.stroke();
      };
      note(-7, 8);
      note(6, 5);
      ctx.beginPath();
      ctx.moveTo(-3.3, -8);
      ctx.lineTo(9.7, -11);
      ctx.lineTo(9.7, -6.5);
      ctx.lineTo(-3.3, -3.5);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,.4)';
      ctx.fill();
      ctx.stroke();
      break;
    }
    default: {
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(11, 11);
      ctx.lineTo(-11, 11);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,.3)';
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();

  // 顶端高光：徽章的玻璃感
  const top = ctx.createLinearGradient(cx, cy - R, cx, cy + R * 0.2);
  top.addColorStop(0, 'rgba(255,255,255,.34)');
  top.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = top;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  ctx.restore();

  if (layer === 'craft') {
    // 基础包：徽章下方加一道「合成」标记
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy + R + 2.4);
    ctx.lineTo(cx + 14, cy + R + 2.4);
    ctx.stroke();
  }
};

/* ------------------------------------------------------------------ */
/* 纸面元素                                                            */
/* ------------------------------------------------------------------ */

/**
 * 上下封口的压合纹与齿孔。封边不铺色、不画压痕沟——那些在 3D 上都会变成
 * 横贯卡包的线。但竖向的压合纹要留：撕下来那条被卷成筒时，这一列列竖纹
 * 就是卷层之间的一道道棱，没有它，卷起来只是一根光滑的塑料带。
 */
const paintSeals = (ctx: CanvasRenderingContext2D) => {
  const band = U_H * SEAL_RATIO;
  ctx.save();
  for (const y0 of [0.8, U_H - band + 0.8]) {
    const h = band - 1.6;
    for (let x = 0.7; x < U_W; x += 1.55) {
      ctx.fillStyle = 'rgba(255,255,255,.06)';
      ctx.fillRect(x, y0, 0.5, h);
      ctx.fillStyle = 'rgba(0,0,0,.075)';
      ctx.fillRect(x + 0.5, y0, 0.45, h);
    }
  }
  ctx.restore();

  for (const cy of [U_H * STRIP_RATIO, U_H - U_H * STRIP_RATIO]) {
    // 撕口齿孔：压在封边中间——撕开的线就是它，一排细小的孔
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    for (let i = 0; i < 34; i += 1) {
      ctx.beginPath();
      ctx.arc(
        (U_W / 34) * (i + 0.5),
        cy + (cy < U_H / 2 ? 0.4 : -0.4),
        0.42,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }
};

/**
 * 内框。上边离封口内缘留一段（20.6 对 17.7）：压上去会和封边并排，
 * 像两块料拼起来的。
 */
const paintFrame = (ctx: CanvasRenderingContext2D, hue: number) => {
  ctx.strokeStyle = 'rgba(255,255,255,.62)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.roundRect(5.2, 20.6, U_W - 10.4, 110, 1.6);
  ctx.stroke();
  ctx.strokeStyle = hsla(hue, 80, 74, 0.35);
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.roundRect(6.6, 22, U_W - 13.2, 107.2, 1.2);
  ctx.stroke();
};

const paintPlate = (ctx: CanvasRenderingContext2D, options: PackArtOptions) => {
  const { title, subtitle, hue, layer } = options;
  const accentInk = layer === 'craft' ? '#173a52' : hsla(hue, 70, 16);

  // 铭牌：半透明深底 + 细白边，标题长度自适应
  const chars = [...title];
  let size =
    chars.length <= 3
      ? 11
      : chars.length === 4
        ? 9.6
        : chars.length === 5
          ? 8.6
          : 7.4;
  let tracking = chars.length <= 3 ? 1.1 : 0.5;
  setFont(ctx, size);
  let width =
    chars.reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) +
    tracking * (chars.length - 1);
  while (width > 78 && size > 5.4) {
    size *= 0.94;
    tracking = 0.2;
    setFont(ctx, size);
    width =
      chars.reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) +
      tracking * (chars.length - 1);
  }

  const plateW = Math.min(86, width + 12);
  const plateX = 52 - plateW / 2;
  ctx.fillStyle = 'rgba(6,8,20,.52)';
  ctx.beginPath();
  ctx.roundRect(plateX, 91.5, plateW, 15, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.5)';
  ctx.lineWidth = 0.35;
  ctx.stroke();

  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  setFont(ctx, size);
  spacedText(ctx, title, 52, 102.2, tracking);

  if (subtitle) {
    setFont(ctx, 3.6, 600);
    // 基础包是浅色银蓝箔面，副标题用深色才看得清
    ctx.fillStyle =
      layer === 'craft' ? 'rgba(23,58,82,.78)' : 'rgba(255,255,255,.62)';
    spacedText(ctx, [...subtitle].slice(0, 22).join(''), 52, 113.4, 0.16);
  }

  // 数量标签：右上角白底胶囊。放在内框里侧——以前它横跨封边内缘，
  // 一半在封条上、一半在袋身上，正好把那条接缝又强调了一遍
  const count = `${options.cardCount}张`;
  setFont(ctx, 4.2, 800);
  const cw = ctx.measureText(count).width + 4.6;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(96 - cw, 22.4, cw, 8.2, 2);
  ctx.fill();
  ctx.fillStyle = accentInk;
  ctx.textAlign = 'center';
  ctx.fillText(count, 96 - cw / 2, 28);
  ctx.textAlign = 'left';
};

const paintTierRow = (
  ctx: CanvasRenderingContext2D,
  options: PackArtOptions
) => {
  const maxIndex = TIER_ORDER.indexOf(options.maxTier as 'N');
  const keys = TIER_ORDER.slice(0, maxIndex >= 0 ? maxIndex + 1 : 5);
  // 内框下边抬到 130.6，档位条跟着上移到 126：贴太近会被框线切到
  const y = 126;
  const h = 5.2;
  const gap = 1.5;
  setFont(ctx, 3.5, 800);

  const widths = keys.map(k => ctx.measureText(k).width + 2.8);
  let x =
    52 - (widths.reduce((a, b) => a + b, 0) + gap * (keys.length - 1)) / 2;

  keys.forEach((key, i) => {
    const [a, b, ink] = TIER_CHIPS[key];
    const w = widths[i];
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    if (key === 'UR') {
      [
        '#ff3d7f',
        '#ff9f0a',
        '#f5c400',
        '#18c98f',
        '#2f9bff',
        '#a855f7'
      ].forEach((c, j, arr) => g.addColorStop(j / (arr.length - 1), c));
    } else {
      g.addColorStop(0, a);
      g.addColorStop(0.5, b);
      g.addColorStop(1, a);
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x, y - h / 2, w, h, 1.1);
    ctx.fill();
    if (key === 'UR') {
      ctx.strokeStyle = 'rgba(255,255,255,.6)';
      ctx.lineWidth = 0.25;
      ctx.stroke();
    }
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(key, x + w / 2, y + 0.2);
    x += w + gap;
  });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
};

const paintGloss = (
  ctx: CanvasRenderingContext2D,
  options: PackArtOptions,
  rnd: () => number
) => {
  // 斜向高光带：塑料膜的反光
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i += 1) {
    const base = -U_H * 0.4 + (i * (U_W + U_H)) / 4;
    const g = ctx.createLinearGradient(base, 0, base + 16, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(255,255,255,${0.1 + rnd() * 0.07})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.transform(1, 0, 0.55, 1, 0, 0);
    ctx.fillStyle = g;
    ctx.fillRect(base - U_H * 0.3, 0, 16, U_H);
    ctx.restore();
  }
  ctx.restore();

  // 压暗只从下半段开始：纸袋的厚度在底边和两侧，顶部封口是被压合过的、
  // 甚至更亮的一块。用径向暗角会把顶部那条封边一起压掉三成——撕下来的封条
  // 采的就是那条，于是「撕开的和没撕开的亮度不一致」，怎么调增益都追不平。
  const vignette = ctx.createLinearGradient(0, U_H, 0, U_H * 0.42);
  vignette.addColorStop(
    0,
    'rgba(0,0,0,' + (options.layer === 'craft' ? 0.3 : 0.44) + ')'
  );
  vignette.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, U_W, U_H);

  // 左右封边
  const edge = ctx.createLinearGradient(0, 0, U_W, 0);
  edge.addColorStop(0, 'rgba(0,0,0,.28)');
  edge.addColorStop(0.06, 'rgba(255,255,255,.1)');
  edge.addColorStop(0.94, 'rgba(255,255,255,.1)');
  edge.addColorStop(1, 'rgba(0,0,0,.28)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, U_W, U_H);
};

/** 锯齿边：上下封口是真的「缺齿」，用 destination-out 挖掉，和着色器里的 discard 对齐 */
const paintJagged = (ctx: CanvasRenderingContext2D) => {
  // 齿数必须是奇数：包背是按 uv.x 镜像采样的（不然水印倒着读），
  // 齿数为偶数时镜像后正好错开半齿——侧着看，前后两片的上/下轮廓就对不上。
  const teeth = 25;
  const depth = U_H * 0.013;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';

  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let i = 0; i < teeth; i += 1) {
    const x = (U_W / teeth) * i;
    ctx.lineTo(x + U_W / teeth / 2, i % 2 === 0 ? depth : 0);
    ctx.lineTo(x + U_W / teeth, 0);
  }
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, U_H);
  for (let i = 0; i < teeth; i += 1) {
    const x = (U_W / teeth) * i;
    ctx.lineTo(x + U_W / teeth / 2, i % 2 === 0 ? U_H - depth : U_H);
    ctx.lineTo(x + U_W / teeth, U_H);
  }
  ctx.closePath();
  ctx.fill();

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* 对外                                                                */
/* ------------------------------------------------------------------ */

export const drawPackArt = (
  ctx: CanvasRenderingContext2D,
  options: PackArtOptions
) => {
  const s = options.width / U_W;
  ctx.clearRect(0, 0, options.width, options.height);
  ctx.save();
  ctx.setTransform(s, 0, 0, s, 0, 0);
  ctx.textBaseline = 'alphabetic';

  const rnd = rng(seedOf(options));
  paintGround(ctx, options, rnd);
  paintPrism(
    ctx,
    options.hue,
    options.layer === 'craft' ? 0.85 : options.layer === 'year' ? 0.4 : 0.12,
    rnd
  );
  paintEmblem(ctx, options);
  paintSeals(ctx);
  paintFrame(ctx, options.hue);
  paintPlate(ctx, options);
  paintTierRow(ctx, options);
  paintGloss(ctx, options, rnd);
  paintJagged(ctx);

  // 整体织纹：斜向细线，让平面读起来像复合膜
  ctx.save();
  ctx.globalAlpha = 0.05;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 0.25;
  for (let y = 0; y < U_H; y += 1.6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(U_W, y + 0.7);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
};

/** 包背：转到背面时看到的那一面（同族色的镀铝内衬） */
export const drawPackBack = (
  ctx: CanvasRenderingContext2D,
  options: PackArtOptions
) => {
  const s = options.width / U_W;
  ctx.clearRect(0, 0, options.width, options.height);
  ctx.save();
  ctx.setTransform(s, 0, 0, s, 0, 0);

  // 底色：比正面暗一档的同族色
  const g = ctx.createLinearGradient(0, 0, U_W * 0.4, U_H);
  g.addColorStop(0, hsla(options.hue, 42, 44));
  g.addColorStop(0.6, hsla(options.hue, 40, 32));
  g.addColorStop(1, hsla(options.hue, 38, 25));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, U_W, U_H);

  // 袋里那口气把内衬顶起来：中间亮、四周暗。
  // 这一笔是「背面看起来是鼓的」的关键——整块均匀的话，
  // 无论法线怎么算，眼睛都读成一张平膜。
  const puff = ctx.createRadialGradient(
    U_W * 0.5,
    U_H * 0.42,
    2,
    U_W * 0.5,
    U_H * 0.44,
    U_W * 0.8
  );
  puff.addColorStop(0, 'rgba(255,255,255,.34)');
  puff.addColorStop(0.5, 'rgba(255,255,255,.12)');
  puff.addColorStop(1, 'rgba(0,0,0,.2)');
  ctx.fillStyle = puff;
  ctx.fillRect(0, 0, U_W, U_H);

  // 斜向水印
  ctx.save();
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = '#fff';
  setFont(ctx, 6.4, 800);
  ctx.translate(52, 74);
  ctx.rotate(-0.5);
  for (let i = -3; i <= 3; i += 1) {
    ctx.fillText('QNYA', -45, i * 16);
  }
  ctx.restore();

  // 封边的压痕：只画一圈很淡的线，不做内框——
  // 厚重的内框会被读成「塌进去的暗板」
  ctx.strokeStyle = 'rgba(255,255,255,.22)';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.roundRect(4.6, 6.2, U_W - 9.2, U_H - 12.4, 2.4);
  ctx.stroke();

  // 中央徽记
  ctx.save();
  ctx.translate(U_W / 2, U_H * 0.44);
  ctx.strokeStyle = 'rgba(255,255,255,.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.12)';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.arc(0, 0, 9.8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.24)';
  setFont(ctx, 12.5, 800);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Q', 0, 0.5);
  ctx.restore();

  // 轮廓必须和正面完全一致：两层膜在封边处合拢，齿缺差一点就会在
  // 侧着看时从正面背后露出一条直边
  paintJagged(ctx);

  ctx.restore();
};
