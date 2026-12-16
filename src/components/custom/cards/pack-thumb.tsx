import React, { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { drawPackArt } from './pack-art';
import type { PublicDef } from '@/apis/cards';

interface PackThumbProps {
  def: PublicDef;
  count?: number;
  className?: string;
}

/** 设计稿比例 104:150，包面文字全画在纹理里，DOM 只留库存角标 */
const ART_W = 360;
const ART_H = Math.round((ART_W * 150) / 104);

/**
 * 卡包缩略图：纯 Canvas 2D 绘制，平面摆放
 *
 * 列表里一屏十几个包，悬停倾斜 + 投影那种 3D 摆法在密集网格里会互相打架，
 * 也让每格重心不稳；这里跟番剧列表卡保持一致：平面、悬停整体放大。
 * 真正的立体撕拉只发生在开包舞台（WebGL）。
 */
const PackThumb: React.FC<PackThumbProps> = ({ def, count, className }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(ART_W * dpr);
    const h = Math.round(ART_H * dpr);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // drawPackArt 内部按 width/104 自己缩放，这里必须传真实像素宽，否则会被 dpr 二次缩放成半幅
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
    <div
      className={cn('pack-thumb relative select-none', className)}
      style={
        {
          '--pack-hue': def.themeHue
        } as React.CSSProperties
      }
    >
      <div className='pack-thumb-inner'>
        <canvas
          ref={canvasRef}
          className='size-full'
          aria-hidden
        />
        {count !== undefined && count > 0 && (
          <span className='pack-count'>×{count}</span>
        )}
      </div>
    </div>
  );
};

export default PackThumb;

/** 卡包缩略图骨架：包面 + 标题一行，比例与 PackThumb 一致，翻页时不跳动 */
export const PackThumbSkeleton: React.FC = () => (
  <div className='w-full max-w-56.25 max-md:max-w-none'>
    <Skeleton className='aspect-104/150 w-full rounded-sm' />
    <Skeleton className='mt-2.5 h-5 w-3/4 rounded-sm' />
  </div>
);
