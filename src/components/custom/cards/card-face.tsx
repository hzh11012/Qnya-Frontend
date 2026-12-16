import React from 'react';
import { cn } from '@/lib/utils';
import CoverImage from '@/components/custom/cover-image';
import { typeLabel } from '@/lib/labels';
import type { CardTier } from '@/apis/cards';

/**
 * animeId + 档位 → 9 位卡号
 *
 * 一部番有五个档位就是五张独立的卡，所以号必须按 (番, 档) 派生——只按
 * animeId 算会让同一部番的五张卡共用一个号，摆在一起一眼就是假的。
 * FNV-1a 取模 1e9：确定性、跨设备跨帐号一致，所以它是「这张卡在图鉴里的
 * 号」，不是随手编的随机数。真要按用户收藏顺序发号得后端发卡时落库。
 */
const serialOf = (animeId: string, tier: string) => {
  const key = `${animeId}|${tier}`;
  let h = 0x811c;
  for (let i = 0; i < key.length; i += 1) {
    h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  }
  return String(h % 1_000_000_000).padStart(9, '0');
};

export interface CardFaceData {
  animeId: string;
  name: string;
  cover: string;
  type: string;
  year: number;
  seasonName: string | null;
  tier: CardTier;
}

interface CardFaceProps {
  card: CardFaceData;
  /** 已翻面（正面朝上） */
  revealed?: boolean;
  isNew?: boolean;
  /** 未获得：显示灰底 + 银色问号，不渲染封面 */
  locked?: boolean;
  className?: string;
  onClick?: () => void;
}

/**
 * 卡片：DOM + CSS 装帧
 *
 * 不用 Canvas：`anime.cover` 是外链，`<img>` 没有 crossorigin，
 * 一旦画进画布就污染，`toDataURL` 也会失败。DOM 让浏览器自己处理跨域，
 * 而且文字永远清晰、无障碍天然可用。
 *
 * 五个档位只差装帧层（滤镜/边框/材质/角标），零美术成本。
 */
const CardFace: React.FC<CardFaceProps> = ({
  card,
  revealed = true,
  isNew = false,
  locked = false,
  className,
  onClick
}) => {
  const meta = [card.year || null, card.seasonName, typeLabel(card.type)]
    .filter(Boolean)
    .join(' · ');

  // 扫光相位：SR 以上会自动来回扫（见 cards.css 的 qcard-shimmer）。
  // 相位由卡号派生，列表里每张卡错开 0~6.4s，不然一屏 20 多张齐刷刷地闪。
  const serial = serialOf(card.animeId, card.tier);
  const shimmerDelay = `-${(Number(serial.slice(-4)) % 6400) / 1000}s`;

  // 光泽跟手：直接写 CSS 变量，不走 setState——pointermove 是每帧都来的，
  // 用 state 会让整张卡（含封面 img）每帧重渲染。
  // 参考稿的取值：--mx 从 120%（指针在左）走到 -30%（在右），倾斜 ±13deg / ±8deg。
  const rootRef = React.useRef<HTMLDivElement>(null);

  const resetTilt = React.useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    el.classList.remove('is-tilting');
    el.style.removeProperty('--rx');
    el.style.removeProperty('--ry');
    el.style.removeProperty('--mx');
  }, []);

  const handlePointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      // 触屏上手指会把卡整个盖住，转向看不到还挡拖动，只给鼠标做
      if (event.pointerType !== 'mouse') return;
      const el = rootRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = Math.min(
        1,
        Math.max(0, (event.clientX - rect.left) / rect.width)
      );
      const y = Math.min(
        1,
        Math.max(0, (event.clientY - rect.top) / rect.height)
      );
      el.classList.add('is-tilting');
      el.style.setProperty('--rx', `${((0.5 - y) * 8).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${((x - 0.5) * 13).toFixed(2)}deg`);
      el.style.setProperty('--mx', `${(120 - x * 150).toFixed(1)}%`);
    },
    []
  );

  return (
    <div
      ref={rootRef}
      style={{ '--shimmer-delay': shimmerDelay } as React.CSSProperties}
      className={cn(
        'qcard',
        `qcard-${card.tier.toLowerCase()}`,
        revealed && 'is-revealed',
        locked && 'is-locked',
        onClick && 'cursor-pointer',
        className
      )}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      onPointerCancel={resetTilt}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <div className='qcard-tilt'>
        <div className='qcard-inner'>
          {/* 卡背 */}
          <div className='qcard-face qcard-back'>
            <div
              className='qcard-back-pattern'
              aria-hidden
            />
            <span className='qcard-back-mark'>Q</span>
          </div>

          {/* 卡面 */}
          <div className='qcard-face qcard-front'>
            {locked ? (
              <div className='qcard-locked-fill'>
                <span className='qcard-locked-mark'>?</span>
              </div>
            ) : (
              <CoverImage
                src={card.cover}
                className='qcard-window'
                imageClassName='qcard-cover'
                adult={card.type === 'adult'}
              />
            )}

            <span
              className='qcard-shade'
              aria-hidden
            />
            <span
              className='qcard-foil'
              aria-hidden
            />
            <span
              className='qcard-holo'
              aria-hidden
            />

            {/* 档位不再挂角标：只有边框材质/厚薄/扫光在说话，
              卡面左上角留给封面本身 */}
            {isNew && <span className='qcard-new'>NEW</span>}

            {/* 卡号：左上角，像卡牌上印的流水号。放底部会和番名/元信息
              挤成三行，也不像卡号该在的位置 */}
            {!locked && (
              <div className='qcard-serial'>
                <span className='qcard-serial-no'>NO.</span>
                {serial}
              </div>
            )}

            {!locked && (
              <div className='qcard-info'>
                <div className='qcard-name'>{card.name}</div>
                {meta && <div className='qcard-meta'>{meta}</div>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CardFace;
