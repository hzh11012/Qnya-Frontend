import React, { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { drawPackArt, drawPackBack } from './pack-art';
import type { PublicDef } from '@/apis/cards';

/**
 * 顶点着色器。同一份网格画三趟：0 = 正面膜（鼓向 +z），1 = 背面膜（鼓向 -z，
 * 侧看才有「肚子」），2 = 撕下来的封条。高度一律来自 pillow()，法线的导数
 * 与几何同源。
 */
const VERT = `
precision highp float;
attribute vec3 aPos;
uniform mat3 uM;
uniform float uTear;
uniform float uKappa;
uniform float uPass;
uniform float uAspect;
uniform float uScale;
uniform float uYOff;
varying vec2 vUv;

const float HH = 1.4423;
const float V0 = 0.118;
/** 卷起来的带子朝镜头抬多高（每个包面单位） */
const float ZLIFT = 0.12;

float pillow(vec2 uv) {
  float x = abs(uv.x * 2.0 - 1.0);
  float fu = pow(max(1.0 - x * x * x, 0.0), 0.7);
  float gv = smoothstep(0.02, 0.36, uv.y) * smoothstep(0.98, 0.64, uv.y);
  return 0.17 * fu * gv + 0.004;
}

void main() {
  vec2 uv = aPos.xy;
  float backLayer = step(0.5, uPass) * (1.0 - step(1.5, uPass));
  float sgn = mix(1.0, -1.0, backLayer);
  vec3 p = vec3(uv.x * 2.0 - 1.0, (1.0 - 2.0 * uv.y) * HH, aPos.z * pillow(uv) * sgn);

  if (uPass > 1.5) {
    // 撕下来的封条是被卷成筒的，不是掀开的一片。内边贴着撕口线，绕着半径
    // 1/uKappa 的圆滚过去；th = 0 时与包面逐点重合，所以根部没有缝。
    float yl = (1.0 - 2.0 * V0) * HH;
    float hgt = clamp(p.y - yl, 0.0, HH - yl);
    // 撕口前沿（包面坐标里 -1 是左边）：只有它左边的部分被剥走，剥走的弧长
    // 就是它到前沿的距离，卷得紧不紧天然跟着撕开进度走
    float px = uTear * 2.0 - 1.0;
    float d = max(0.0, px - p.x);
    float th = uKappa * d;
    vec2 base = vec2(px, yl) + vec2(-sin(th), 1.0 - cos(th)) / uKappa;
    p.xy = base + hgt * vec2(sin(th), cos(th));
    // 抬离包面，卷才不会和它糊在一起
    p.z = aPos.z * pillow(uv) + 0.006 + ZLIFT * d;
  }

  vUv = uv;

  vec3 q = uM * (p * uScale);
  float w = 9.0 - q.z;
  // uScale < 1 给卷起来的封条留余量，uYOff 整体下压，上方才够卷
  gl_Position = vec4(q.x * 4.333 / uAspect, q.y * 4.333 - uYOff, -q.z * 0.3, w);
}
`;

/**
 * 片元着色器：两盏平行光 + Blinn-Phong + 环境反射 + 菲涅尔。
 * 贴图负责图案，这里负责「有厚度的金属复合膜」。
 */
const FRAG = `
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uTexB;
uniform mat3 uM;
uniform float uTear;
uniform float uPass;
uniform float uTime;
uniform float uAlpha;
uniform float uFade;
varying vec2 vUv;

const float HH = 1.4423;
const float V0 = 0.118;
/** 撕口齿：34 齿（与 paintSeals 的齿孔一一对应）、深 0.006——撕开是顺齿孔
 *  崩开的，边上的齿只有半个孔距那么深。再深就成一排梳齿了 */
const float TOOTH = 0.0508;

float tri(float x) { return abs(fract(x) - 0.5) * 2.0 - 0.5; }

float pillow(vec2 uv) {
  float x = abs(uv.x * 2.0 - 1.0);
  float fu = pow(max(1.0 - x * x * x, 0.0), 0.7);
  float gv = smoothstep(0.02, 0.36, uv.y) * smoothstep(0.98, 0.64, uv.y);
  return 0.17 * fu * gv + 0.004;
}

// 高度场：鼓包 + 大尺度起伏。封边不额外画压痕沟——那里几乎平坦，
// 一点法线偏斜就会被读成横贯卡包的黑线。
float height(vec2 uv) {
  float h = pillow(uv);
  h += 0.0035 * sin(uv.x * 7.0 + uv.y * 5.0 + sin(uv.y * 11.0) * 2.0);
  return h;
}

void main() {
  vec2 uv = vUv;
  float isBack = step(0.5, uPass) * (1.0 - step(1.5, uPass));
  bool stripPass = uPass > 1.5;

  // 撕口线：齿距与相位必须和封口的锯齿（paintJagged 的 25 齿）一致，否则
  // 撕下来那一条的上下两条边齿峰错开，像拉链没咬上
  float jag = V0 - TOOTH * V0 * (tri(uv.x * 34.0) + 0.5);
  // 撕开前沿也要毛；公式必须和顶点里逐字一致，否则撕下来的那条会被裁出锯齿缝
  float rough = smoothstep(0.04, 0.18, uTear);
  float jagX = uTear + (0.016 * tri(uv.y * 15.3 + 0.4)
                      + 0.008 * tri(uv.y * 37.7 + 0.1)) * rough;

  if (stripPass) {
    // 卷走的就是包面「撕口以上」这一块，边界与包体的 jag 是同一条线。
    // 再沿内边砍一层齿，卷起来的根部就会缺一道口子——齿已经由 jag 给出。
    if (uv.y >= jag || uv.x > jagX) discard;
  } else if (uv.y < jag && uv.x < jagX - 0.012) {
    // 前后两瓣一起撕：封口是两层压合的，撕开就是两片同时下来。留一瓣内壁
    // 会把撕口变成一条灰雾似的墙——比透空更像「剪了个洞」。
    // 前沿留 0.012 垫在带子底下：带子根部比包面高 0.006，不垫就会在两者
    // 之间露出一条透空的黑缝。
    discard;
  }

  float sg = mix(1.0, -1.0, isBack);
  float e = 0.0022;
  float hx = (height(uv + vec2(e, 0.0)) - height(uv - vec2(e, 0.0))) / (4.0 * e);
  float hy = -(height(uv + vec2(0.0, e)) - height(uv - vec2(0.0, e))) / (4.0 * e * HH);
  // 带子和包面共用同一个法线：同一张图、同一个 uv、同一处的弧度，撕开前后
  // 同一个点上着色逐像素相同。换过平坦法线，带子和包面的接缝会露出一条
  // 硬边——两边收的是不同的光。
  vec3 N = normalize(vec3(-hx * sg, -hy * sg, 1.0));
  vec3 Nw = normalize(uM * N);
  if (Nw.z < 0.0) Nw = -Nw;

  // 带子和包面采同一张图、同一个 uv：它本来就是包顶那条封边，卷起来而已。
  // 贴图里两条封边已经被压到袋身同一档亮度（见 pack-art 的 paintSealTone），
  // 所以搬原位不会亮一截——「一致」在贴图里就定死了，不靠着色器补。
  vec4 texel = isBack > 0.5
    ? texture2D(uTexB, vec2(1.0 - uv.x, uv.y))
    : texture2D(uTex, uv);
  // 齿边是挖出来的，边缘留着 0~1 的半透明渐变；不收紧就是一条 8~9px 的暗边
  float aMask = smoothstep(0.10, 0.60, texel.a);
  if (aMask < 0.02) discard;
  vec3 alb = texel.rgb;

  vec3 L1 = normalize(vec3(-0.5, 0.75, 0.8));
  vec3 L2 = normalize(vec3(0.75, 0.15, 0.5));
  vec3 V = vec3(0.0, 0.0, 1.0);
  float diff = 0.46 + 0.6 * max(dot(Nw, L1), 0.0) + 0.16 * max(dot(Nw, L2), 0.0);
  float sp = pow(max(dot(Nw, normalize(L1 + V)), 0.0), 70.0) * 0.6
           + pow(max(dot(Nw, normalize(L2 + V)), 0.0), 22.0) * 0.22;
  if (isBack > 0.5) {
    // 背面是纯色内衬，没有图案帮忙交代体积：光要更集中、边缘更快压暗
    diff = 0.30 + 1.02 * max(dot(Nw, L1), 0.0) + 0.22 * max(dot(Nw, L2), 0.0);
    sp *= 0.8;
  }

  // 环境反射：金属膜上的灰白流光
  vec3 R = reflect(-V, Nw);
  float env = pow(0.5 + 0.5 * sin(R.y * 7.0 + R.x * 3.5 + 1.2), 7.0) * 0.18
            + pow(0.5 + 0.5 * sin(R.x * 5.0 - R.y * 2.0 + 3.0), 10.0) * 0.12;

  // 缓慢扫过的高光，静态图上也能看出是光泽材质
  float sweep = pow(max(dot(Nw, normalize(vec3(sin(uTime * 0.5) * 0.9, 0.4, 0.85))), 0.0), 40.0) * 0.18;

  float fres = pow(1.0 - Nw.z, 3.0);

  vec3 col = alb * diff + (sp + env + sweep) * vec3(1.0, 0.98, 0.94) + fres * vec3(0.62, 0.68, 1.0) * 0.22;
  col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.1);

  // 断口：撕开的铝箔边缘是裸金属，正对光就是一道银白。只沿着撕口线亮一道，
  // 两条膜都亮同一处，于是合成一条连续的亮唇——它同时也是卷起来的那个
  // 圆筒的「内壁」。带子两条长边再各描一圈的话，整条带子会比包面亮一档。
  float cutEdge = smoothstep(0.0055, 0.0, abs(uv.y - jag))
                * step(uv.x, jagX + 0.004)
                * (stripPass ? 0.5 : 1.0);
  col = mix(col, vec3(0.96, 0.95, 1.0), cutEdge * 0.85);

  // 撕口内壁的暗：两瓣都挖掉后撕口是透空的，紧贴着 jag 压一小段暗，
  // 撕口那条亮唇才有「厚度」——不然它像一条贴在边缘的白线。
  if (!stripPass && isBack > 0.5) {
    float mouth = smoothstep(0.024, 0.0, uv.y - jag)
                * smoothstep(jagX, jagX - 0.026, uv.x);
    col *= 1.0 - 0.3 * mouth;
  }

  gl_FragColor = vec4(col * uAlpha, aMask * uAlpha * (1.0 - uFade));
}
`;

/**
 * 包面在画布里占的比例。撕的过程中它一个字都不变——一旦把卷起来的封条也算进
 * 「要收进画布的轮廓」，撕到深处缩放就会被压小，手感上像包自己在逃。
 * 封条的空间改由 Y_OFF 一次性预留。
 */
const SCALE_BASE = 0.94;
/** 画布内整体下移（clip space）：上方留出卷起来的封条要占的高度 */
const Y_OFF = 0.6;
/** 与着色器保持一致的几何常量 */
const HH = 1.4423;
const V0 = 0.118;
/** 投影常数：x/y 的视野系数与深度分母 */
const FOV = 4.333;
const DEPTH_W = 9;
/** 画布内可用范围（NDC 绝对值），留一点边防抗锯齿贴边 */
const FIT_LIMIT = 0.95;
/**
 * 卷的半径倒数。反直觉的是：kappa 越大卷得越紧，但卷的花样反而越矮——
 * 圆心高度是 (1-cos th)/kappa，kappa 一大就被压下去了。所以「卷紧」和
 * 「不出画布」是同一个方向，可以一起要。参考稿用的也是 0.55 + 1.25p。
 */
const kappaOf = (progress: number) => 0.55 + 1.25 * progress;

/**
 * 把包缩进画布。投影在 s 上不是线性的（透视），用几次不动点迭代：
 * 按当前 s 算超界比例，再除回去。
 *
 * 只看包体四角：封条是「被撕走的」，它顶出包顶边属于撕开动作本身，不该
 * 反过来让包变小。更不能用封条的预留高度当角点——那个虚构的角转到镜头
 * 前侧时会放大超界，拖拽旋转时包就会被一路缩下去。
 */
const fitToCanvas = (m: Float32Array, base: number, aspect: number) => {
  const corners: [number, number][] = [
    [-1, -HH],
    [1, -HH],
    [-1, HH],
    [1, HH]
  ];
  let s = base;
  for (let iter = 0; iter < 3; iter += 1) {
    let over = 1;
    for (const [x, y] of corners) {
      const qx = s * (m[0] * x + m[3] * y);
      const qy = s * (m[1] * x + m[4] * y);
      const qz = s * (m[2] * x + m[5] * y);
      const w = Math.max(0.5, DEPTH_W - qz);
      over = Math.max(
        over,
        Math.abs((qx * FOV) / aspect / w) / FIT_LIMIT,
        Math.abs((qy * FOV - Y_OFF) / w) / FIT_LIMIT
      );
    }
    if (over <= 1) break;
    s /= over;
  }
  return s;
};

/**
 * 撕口辉光取包自身的主色相，而不是封顶档位色：档位色（UR 桃红之类）压在
 * 一只青色的包上，那团光是另一个色系，一眼是两层东西。
 */
const glowOf = (hue: number): [string, string] => [
  `hsl(${hue} 82% 64%)`,
  `hsl(${hue} 95% 89%)`
];

interface PackStageProps {
  def: PublicDef;
  /** 第一次接触包面就上报（幂等），上层据此提交开包 */
  onTearStart?: () => void;
  /** 撕开动画结束（包已淡出）→ 上层开始发牌 */
  onTorn: () => void;
  className?: string;
}

const compile = (gl: WebGLRenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
};

const paintToCanvas = (
  options: Parameters<typeof drawPackArt>[1],
  which: 'front' | 'back'
) => {
  const canvas = document.createElement('canvas');
  // 画布尺寸必须与传进去的 width/height 一致：drawPackArt 按 width/104 自己缩放，
  // 两者不一致会把包面拉扁、并且裁掉底部的档位条
  canvas.width = options.width;
  canvas.height = options.height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (which === 'back') drawPackBack(ctx, options);
    else drawPackArt(ctx, options);
  }
  return canvas;
};

/**
 * 卡包本体：原生 WebGL，不引 three.js。只用程序纹理，不碰番剧封面
 * （外链图没有 CORS 头，texImage2D 会把画布标记成污染源）。
 */
const PackStage: React.FC<PackStageProps> = ({
  def,
  onTearStart,
  onTorn,
  className
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const tearRef = useRef<() => void>(() => {});
  const onTornRef = useRef(onTorn);
  const onTearStartRef = useRef(onTearStart);
  /** 第一次接触包面就上报，之后的重试/二次拖拽不再重复触发 */
  const startedRef = useRef(false);
  const [fallback, setFallback] = useState(false);

  // 回调用 ref 转发，避免把 onTorn 放进 WebGL 初始化 effect 的依赖里（重挂整个上下文）
  useEffect(() => {
    onTornRef.current = onTorn;
  }, [onTorn]);

  useEffect(() => {
    onTearStartRef.current = onTearStart;
  }, [onTearStart]);

  /** 撕包开始（幂等）：只有它能让上层提交开包请求 */
  const markStart = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    onTearStartRef.current?.();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = canvas?.parentElement;
    if (!canvas || !wrap) return;

    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false
    });
    if (!gl) {
      setFallback(true);
      return;
    }

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      setFallback(true);
      return;
    }
    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setFallback(true);
      return;
    }
    gl.useProgram(program);

    // 网格要够密：卷起来的封条靠顶点细分，行数少了折出棱角、连弯都读不出来
    const NX = 64;
    const NY = 160;
    const vertices: number[] = [];
    const indices: number[] = [];

    for (let j = 0; j <= NY; j += 1) {
      for (let i = 0; i <= NX; i += 1) {
        vertices.push(i / NX, j / NY, 1);
      }
    }
    for (let j = 0; j < NY; j += 1) {
      for (let i = 0; i < NX; i += 1) {
        const a = j * (NX + 1) + i;
        const b = a + 1;
        const c = a + NX + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

    const indexBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      new Uint16Array(indices),
      gl.STATIC_DRAW
    );

    const artOptions = {
      hue: def.themeHue,
      pattern: def.pattern,
      title: def.title,
      subtitle: def.subtitle,
      cardCount: def.cardCount,
      maxTier: def.maxTier,
      layer: def.layer,
      width: 768,
      height: 1108
    };

    // WebGL1 里非 2 次幂纹理不能生成 mipmap，一旦 generateMipmap 就会让纹理
    // 变成「不完整」，采样全黑。包里是 104:150 的比例，天然不是 2 次幂，
    // 所以这里只用 LINEAR + CLAMP，放弃 mipmap。
    const upload = (source: HTMLCanvasElement) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        source
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };

    // 封条单独出一张「袋身色」贴图（见 drawPackStrip）：搬封边那条像素的话，
    // 它天生比袋身暗两三成，补增益又会在高亮包上爆白
    const front = upload(paintToCanvas(artOptions, 'front'));
    const back = upload(paintToCanvas(artOptions, 'back'));

    const u = {
      tex: gl.getUniformLocation(program, 'uTex'),
      texB: gl.getUniformLocation(program, 'uTexB'),
      m: gl.getUniformLocation(program, 'uM'),
      tear: gl.getUniformLocation(program, 'uTear'),
      kappa: gl.getUniformLocation(program, 'uKappa'),
      pass: gl.getUniformLocation(program, 'uPass'),
      aspect: gl.getUniformLocation(program, 'uAspect'),
      scale: gl.getUniformLocation(program, 'uScale'),
      yOff: gl.getUniformLocation(program, 'uYOff'),
      time: gl.getUniformLocation(program, 'uTime'),
      alpha: gl.getUniformLocation(program, 'uAlpha'),
      fade: gl.getUniformLocation(program, 'uFade')
    };

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, front);
    gl.uniform1i(u.tex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, back);
    gl.uniform1i(u.texB, 1);

    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.clearDepth(1);

    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    const state = {
      progress: 0,
      target: 0,
      fade: 0,
      torn: false,
      fired: false,
      fadeAt: 0,
      /** none / rotate（拖包体转圈） / tear（拖封条撕开） */
      mode: 'none' as 'none' | 'rotate' | 'tear',
      lastX: 0,
      lastY: 0,
      /** 用户拖出来的旋转（弧度），yaw 不夹紧所以能转满 360° */
      yaw: 0,
      pitch: 0,
      yawVel: 0,
      pitchVel: 0,
      time: 0,
      // 每帧缓存：命中测试与光效定位要用同一套投影参数
      m: new Float32Array(9),
      scale: SCALE_BASE,
      aspect: 1
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    // 光标由命中测试动态改（封条上是 ew-resize），这里给个默认值
    wrap.style.cursor = 'grab';

    let raf = 0;
    let last = performance.now();
    const start = last;

    const render = () => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      state.time = (now - start) / 1000;

      // 缓动按「时间」算而不是按帧：软件渲染/低帧率设备上，
      // 松手后包自己走完撕开的速度才不会跟着帧率一起变慢
      const rate = state.mode === 'tear' ? 10 : 4.5;
      const ease = 1 - Math.exp(-dt * rate);
      state.progress += (state.target - state.progress) * ease;
      if (Math.abs(state.target - state.progress) < 0.002) {
        state.progress = state.target;
      }

      // 旋转惯性：松手后继续滑一小段，手感更接近实物
      if (state.mode !== 'rotate') {
        state.yaw += state.yawVel * dt;
        state.pitch += state.pitchVel * dt;
        const damp = Math.exp(-dt * 3.6);
        state.yawVel *= damp;
        state.pitchVel *= damp;
        if (Math.abs(state.yawVel) < 0.02) state.yawVel = 0;
        if (Math.abs(state.pitchVel) < 0.02) state.pitchVel = 0;
      }
      state.pitch = Math.max(-1.15, Math.min(1.15, state.pitch));

      if (state.progress >= 0.999 && !state.fired) {
        state.fired = true;
        state.fadeAt = performance.now() + 420;
      }
      if (state.fired && now > state.fadeAt) {
        state.fade = Math.min(1, state.fade + dt * 3.2);
        if (state.fade >= 1 && !state.torn) {
          state.torn = true;
          onTornRef.current();
        }
      }

      const still = reduceMotion;
      const t = state.time;
      // 静止时轻微摆动；用户拖出来的旋转叠加上去，所以能停在任意角度（含背面）
      const yaw =
        (still ? 0 : -0.16 + 0.055 * Math.sin(t * 0.7)) +
        state.yaw +
        state.progress * 0.12;
      const pitch =
        (still ? 0.05 : 0.06 + 0.02 * Math.sin(t * 0.5 + 1)) + state.pitch;
      const roll = -0.03;

      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const m = new Float32Array([
        cy * cr + sy * sp * sr,
        cp * sr,
        -sy * cr + cy * sp * sr,
        -cy * sr + sy * sp * cr,
        cp * cr,
        sy * sr + cy * sp * cr,
        sy * cp,
        -sp,
        cy * cp
      ]);

      const aspect = canvas.width / Math.max(1, canvas.height);
      // 转到侧面时透视会把边角放大，固定的缩放不够用：按四个角反算出
      // 「刚好不出画布」的缩放，转多少都不会被画布裁掉。只看包体，
      // 撕开进度不参与——否则撕到一半包会一路缩小。
      const scale = fitToCanvas(m, SCALE_BASE, aspect);
      state.m = m;
      state.scale = scale;
      state.aspect = aspect;

      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix3fv(u.m, false, m);
      gl.uniform1f(u.aspect, aspect);
      gl.uniform1f(u.tear, state.progress);
      gl.uniform1f(u.kappa, kappaOf(state.progress));
      gl.uniform1f(u.scale, scale);
      gl.uniform1f(u.yOff, Y_OFF);
      gl.uniform1f(u.time, t);
      gl.uniform1f(u.fade, state.fade);
      gl.uniform1f(u.alpha, 1);

      // 正面那层膜
      gl.uniform1f(u.pass, 0);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);

      // 背面那层膜：共用网格、鼓包反着长，正对着看被正面挡住，侧着看才露出来
      // 于是轮廓是一只「有肚子」的袋子
      gl.uniform1f(u.pass, 1);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);

      // 剥下来的封条（最前，最后画）
      if (state.progress > 0) {
        gl.uniform1f(u.pass, 2);
        gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
      }

      // 撕口的辉光放在 DOM 层：画在 canvas 之上（screen 混合），所以包口外面
      // 也有一圈溢出。片元着色器做不到这点——它只能在包的轮廓里发光。
      if (glowRef.current) {
        const g = glowRef.current;
        const lit = state.progress > 0.002 && state.fade < 1;
        g.style.opacity = lit
          ? (Math.min(1, state.progress * 3) * 0.85 * (1 - state.fade)).toFixed(
              3
            )
          : '0';
        if (lit) {
          const rect = canvas.getBoundingClientRect();
          const at = (mx: number, my: number) => {
            const x = mx * scale;
            const y = my * scale;
            const qx = m[0] * x + m[3] * y;
            const qy = m[1] * x + m[4] * y;
            const qz = m[2] * x + m[5] * y;
            const w = Math.max(0.5, DEPTH_W - qz);
            return {
              x: (((qx * FOV) / aspect / w) * 0.5 + 0.5) * rect.width,
              y: (0.5 - ((qy * FOV - Y_OFF) / w) * 0.5) * rect.height
            };
          };
          const yl = (1 - 2 * V0) * HH;
          const head = at(state.progress * 2 - 1, yl);
          const tail = at(-1, yl);
          const cx = (head.x + tail.x) / 2;
          const half = Math.abs(head.x - tail.x) / 2;
          g.style.left = `${cx.toFixed(1)}px`;
          g.style.top = `${((head.y + tail.y) / 2).toFixed(1)}px`;
          g.style.width = `${Math.max(38, half * 2.0 + 30).toFixed(1)}px`;
        }
      }

      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);

    tearRef.current = () => {
      if (!state.fired) state.target = 1;
    };

    /**
     * 包面局部坐标 → NDC，和着色器同一套公式，转过之后命中测试也对得上
     */
    const ndcOf = (uvx: number, uvy: number): [number, number] => {
      const m = state.m;
      const s = state.scale;
      const x = (uvx * 2 - 1) * s;
      const y = (1 - 2 * uvy) * HH * s;
      const qx = m[0] * x + m[3] * y;
      const qy = m[1] * x + m[4] * y;
      const qz = m[2] * x + m[5] * y;
      const w = Math.max(0.5, 9 - qz);
      return [(qx * FOV) / state.aspect / w, (qy * FOV - Y_OFF) / w];
    };

    /** 把包面局部坐标投到画布像素 */
    const project = (uvx: number, uvy: number) => {
      const [ndcX, ndcY] = ndcOf(uvx, uvy);
      const rect = canvas.getBoundingClientRect();
      return {
        x: (ndcX * 0.5 + 0.5) * rect.width,
        y: (0.5 - ndcY * 0.5) * rect.height
      };
    };

    const distToSegment = (
      px: number,
      py: number,
      ax: number,
      ay: number,
      bx: number,
      by: number
    ) => {
      const vx = bx - ax;
      const vy = by - ay;
      const len = vx * vx + vy * vy;
      const t =
        len > 0
          ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len))
          : 0;
      return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
    };

    /** 指针是否落在封条上（封条是 uv.y = V0 那条横线），且包体正对镜头 */
    const hitSeal = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      // 只给封条一条窄带（画布的 8%，约包面高度的 13%），其他地方都是旋转
      const tol = rect.height * 0.08;
      if (state.m[8] < 0.2) return false;
      const a = project(0.06, V0);
      const b = project(0.94, V0);
      return distToSegment(px, py, a.x, a.y, b.x, b.y) <= tol;
    };

    const onDown = (event: PointerEvent) => {
      if (state.fired) return;
      wrap.setPointerCapture(event.pointerId);
      state.lastX = event.clientX;
      state.lastY = event.clientY;
      state.yawVel = 0;
      state.pitchVel = 0;

      if (hitSeal(event)) {
        // 只有按住封条才进入撕包，并且此刻才提交开包
        state.mode = 'tear';
        markStart();
      } else {
        // 包体其他位置都是「转着看」，绝不消耗卡包
        state.mode = 'rotate';
      }
    };

    const onMove = (event: PointerEvent) => {
      if (state.fired) return;

      if (state.mode === 'none') {
        // 悬停反馈：封条上是左右撕，包体上是抓取旋转
        wrap.style.cursor = hitSeal(event) ? 'ew-resize' : 'grab';
        return;
      }
      if (state.mode === 'rotate') {
        const dx = event.clientX - state.lastX;
        const dy = event.clientY - state.lastY;
        state.lastX = event.clientX;
        state.lastY = event.clientY;
        state.yaw += dx * 0.0075;
        state.pitch += dy * 0.0055;
        state.yawVel = dx * 0.075;
        state.pitchVel = dy * 0.055;
        return;
      }

      const dx = event.clientX - state.lastX;
      // 画布比包面宽，撕开距离按更小的基准算，手感才不会「拖一点就飞」
      state.target = Math.min(
        1,
        state.target + dx / (canvas.clientWidth * 0.5)
      );
      state.progress = Math.max(state.progress, state.target);
      state.lastX = event.clientX;
    };

    const onUp = () => {
      if (state.mode === 'tear') {
        // 撕到一半松手：回弹，别留个半开的包
        state.target = state.progress > 0.5 ? 1 : 0;
      }
      state.mode = 'none';
      wrap.style.cursor = 'grab';
    };

    wrap.addEventListener('pointerdown', onDown);
    wrap.addEventListener('pointermove', onMove);
    wrap.addEventListener('pointerup', onUp);
    wrap.addEventListener('pointercancel', onUp);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      wrap.removeEventListener('pointerdown', onDown);
      wrap.removeEventListener('pointermove', onMove);
      wrap.removeEventListener('pointerup', onUp);
      wrap.removeEventListener('pointercancel', onUp);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(posBuf);
      gl.deleteBuffer(indexBuf);
      gl.deleteTexture(front);
      gl.deleteTexture(back);
      // 注意：这里不能调 WEBGL_lose_context.loseContext()。StrictMode 下 effect 会
      // 挂载 → 清理 → 再挂载，同一 canvas 再次 getContext('webgl') 会拿回这个已丢失的
      // 上下文（所有调用失效）→ 编译失败回退成 2D 平面图。资源已被显式 delete，
      // 上下文交给浏览器按 canvas 生命周期回收。
    };
  }, [def, markStart]);

  if (fallback) {
    return (
      <div className={cn('pack-stage-fallback', className)}>
        <FallbackArt def={def} />
        <button
          type='button'
          className='absolute inset-0'
          aria-label={`撕开${def.title}`}
          onClick={() => {
            markStart();
            onTorn();
          }}
        />
      </div>
    );
  }

  const glow = glowOf(def.themeHue);

  return (
    <div className={cn('pack-stage touch-none', className)}>
      {/*
        撕口的辉光。以前这里是一条跟着撕口走的白色亮线，看起来像贴纸上的
        一道划痕；现在换成一片按档位色的宽辉光：横跨已经撕开的那一段，压在
        撕口线上，screen 混合，所以包口外面也有一圈溢出。位置和宽度每帧从
        WebGL 的投影里算（见 render 里的 glowRef），跟着旋转和进度一起动。
      */}
      <div
        ref={glowRef}
        className='pack-mouth'
        aria-hidden
        style={
          {
            '--pack-glow': glow[0],
            '--pack-glow2': glow[1]
          } as React.CSSProperties
        }
      />
      <canvas
        ref={canvasRef}
        className='pack-canvas size-full'
        aria-hidden
      />
      {/*
        热区就是包体本身，但手势按命中位置分流：封条上左右拖 = 撕开，
        包体其它位置 = 360° 旋转。单击不再自动撕包（那是误触的主要来源），
        键盘/读屏用 Enter / 空格 触发。
      */}
      <button
        type='button'
        className='absolute inset-0 touch-none bg-transparent'
        style={{ cursor: 'inherit' }}
        aria-label={`拖动封条撕开${def.title}，拖动包面旋转查看`}
        onKeyDown={event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          markStart();
          tearRef.current();
        }}
      />
    </div>
  );
};

/** WebGL 不可用时退化成 2D 图（同一份绘制函数），点击直接开包 */
const FallbackArt: React.FC<{ def: PublicDef }> = ({ def }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(432 * dpr);
    const h = Math.round((w * 150) / 104);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawPackArt(ctx, {
      hue: def.themeHue,
      pattern: def.pattern,
      title: def.title,
      subtitle: def.subtitle,
      cardCount: def.cardCount,
      maxTier: def.maxTier,
      layer: def.layer,
      width: w,
      height: h
    });
  }, [def]);
  return (
    <canvas
      ref={ref}
      className='max-h-full max-w-full rounded-[4%]'
      aria-hidden
    />
  );
};

export default PackStage;
