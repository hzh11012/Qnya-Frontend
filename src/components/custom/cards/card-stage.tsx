import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2Icon, X } from 'lucide-react';
import { toast } from 'sonner';
import { getCardDetail, decompose as apiDecompose } from '@/apis/cards';
import type { CardTier, TierCounts } from '@/apis/cards';
import CardFace from './card-face';

const TIERS: CardTier[] = ['N', 'R', 'SR', 'SSR', 'UR'];

/** 右上角文字操作与开包舞台的「跳过动画」同一套样式 */
const TEXT_ACTION =
  'cursor-pointer text-xs text-white/45 transition-colors hover:text-white/80 disabled:cursor-default disabled:text-white/20 disabled:hover:text-white/20';

interface CardStageProps {
  animeId: string;
  /** 图鉴里点的是哪一档就展示哪一档；没传则退回最高持有档 */
  pickedTier?: CardTier;
  onClose: () => void;
  /** 分解成功后刷新图鉴/统计 */
  onChanged: () => void;
}

/**
 * 卡片展示舞台：与开包舞台（OpenStage）同一套全屏暗场 + 大卡摆放，
 * 把卡片当主角展示出来；右上角保留关闭、分解、去观看（样式同「跳过动画」）。
 * 仍走 portal：主布局容器可能带 transform，会把 position:fixed 变成相对它的定位。
 */
const CardStage: React.FC<CardStageProps> = ({
  animeId,
  pickedTier,
  onClose,
  onChanged
}) => {
  const navigate = useNavigate();
  const detail = useQuery({
    queryKey: ['cards', 'detail', animeId],
    queryFn: () => getCardDetail(animeId)
  });

  const counts: TierCounts = detail.data?.tiers ?? {
    N: 0,
    R: 0,
    SR: 0,
    SSR: 0,
    UR: 0
  };
  const bestTier = [...TIERS].reverse().find(tier => counts[tier] > 0) ?? 'N';
  const faceTier = pickedTier ?? bestTier;
  /** 只分解**当前展示档位**的重复卡，每档留 1 张 */
  const decomposable = Math.max(0, counts[faceTier] - 1);

  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleDecompose = async () => {
    if (!detail.data || decomposable === 0 || busy) return;
    setBusy(true);
    try {
      const result = await apiDecompose([
        { animeId: detail.data.anime.id, tier: faceTier, count: decomposable }
      ]);
      toast.success(
        `分解 ${faceTier} 重复卡 ${decomposable} 张，获得 ${result.gained} 星尘`
      );
      await detail.refetch();
      onChanged();
    } catch {
      // 拦截器已提示
    } finally {
      setBusy(false);
    }
  };

  const videoId = detail.data?.videoId;
  const name = detail.data?.anime.name ?? '';

  return createPortal(
    <div
      role='dialog'
      aria-modal='true'
      aria-label={name || '卡片'}
      className='open-stage card-stage fixed inset-0 z-100 flex flex-col bg-neutral-950/95 text-white backdrop-blur-md'
    >
      <div className='flex items-center justify-between gap-3 px-5 py-4 text-sm text-white/60'>
        <span className='min-w-0 truncate font-medium text-white/80'>
          {name || (detail.isLoading ? '加载中…' : '卡片')}
        </span>
        <div className='flex shrink-0 items-center gap-4'>
          {/* 没有可分解的重复卡就直接不渲染，和「去观看」一样看不了就隐藏 */}
          {detail.data && decomposable > 0 && (
            <button
              type='button'
              className={TEXT_ACTION}
              disabled={busy}
              title={`分解当前 ${faceTier} 档位的 ${decomposable} 张重复卡`}
              onClick={handleDecompose}
            >
              {busy ? '分解中…' : '分解'}
            </button>
          )}
          {videoId && (
            <button
              type='button'
              className={TEXT_ACTION}
              onClick={() => {
                onClose();
                navigate(`/anime/${videoId}`);
              }}
            >
              去观看
            </button>
          )}
          <button
            type='button'
            aria-label='关闭'
            className='rounded-full p-1.5 transition-colors hover:bg-white/10'
            onClick={onClose}
          >
            <X className='size-5' />
          </button>
        </div>
      </div>

      <div className='relative flex flex-1 flex-col items-center justify-center gap-6 overflow-y-auto px-6 pb-10'>
        {detail.isLoading || !detail.data ? (
          <div className='flex h-40 items-center justify-center'>
            <Loader2Icon className='size-5 animate-spin text-white/50' />
          </div>
        ) : (
          <>
            <div className='open-cards'>
              <CardFace
                card={{
                  animeId: detail.data.anime.id,
                  name: detail.data.anime.name,
                  cover: detail.data.anime.cover,
                  type: detail.data.anime.type,
                  year: detail.data.anime.year,
                  seasonName: detail.data.anime.seasonName,
                  tier: faceTier
                }}
                locked={counts[faceTier] === 0}
              />
            </div>

            {detail.data.anime.description && (
              <p className='line-clamp-3 max-w-md text-center text-xs leading-relaxed text-white/45'>
                {detail.data.anime.description}
              </p>
            )}
          </>
        )}
      </div>
    </div>,
    document.body
  );
};

export default CardStage;
