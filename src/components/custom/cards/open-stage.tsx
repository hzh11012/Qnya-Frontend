import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PackStage from './pack-stage';
import CardFace from './card-face';
import type { OpenPacksResult, PublicDef } from '@/apis/cards';

type PackResult = OpenPacksResult['packs'][number];

interface OpenStageProps {
  /** 这一批要撕的包所属的 def（同组共用一个包面） */
  def: PublicDef;
  /** 待撕的包 id，按库存顺序逐个演出 */
  packIds: string[];
  /** 真正开始撕这一包时才调用：点开舞台不算开包，没撕的原样留在库存 */
  onOpenPack: (packId: string) => Promise<PackResult>;
  onClose: () => void;
  /** 每包都收下后回调（用于刷新库存/图鉴） */
  onFinished: () => void;
}

/**
 * 开包舞台。只有用户第一次按住包面（或点「跳过动画」）才提交开包，一个包一次
 * 请求；后端对已开过的包回放流水，所以双击/弱网重试都安全。
 */
const OpenStage: React.FC<OpenStageProps> = ({
  def,
  packIds,
  onOpenPack,
  onClose,
  onFinished
}) => {
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<'tear' | 'cards'>('tear');
  const [current, setCurrent] = useState<PackResult | null>(null);
  const [opening, setOpening] = useState(false);
  const [revealed, setRevealed] = useState(0);

  // 已发过请求的包 id：拖拽会触发多次 pointerdown，靠它做幂等
  const requestedRef = useRef(new Set<string>());
  const onOpenPackRef = useRef(onOpenPack);

  useEffect(() => {
    onOpenPackRef.current = onOpenPack;
  }, [onOpenPack]);

  const packId = packIds[index];
  const cards = useMemo(() => current?.cards ?? [], [current]);
  const hasUr = cards.some(card => card.tier === 'UR');
  const allRevealed = cards.length > 0 && revealed >= cards.length;

  /** 开始撕 = 提交开包。失败就关舞台，错误提示交给 axios 拦截器 */
  const begin = useCallback(async () => {
    if (!packId || requestedRef.current.has(packId)) return;
    requestedRef.current.add(packId);
    setOpening(true);
    try {
      const pack = await onOpenPackRef.current(packId);
      setCurrent(pack);
    } catch {
      onClose();
    } finally {
      setOpening(false);
    }
  }, [packId, onClose]);

  // 翻面节奏：逐张亮出，点一下能提前翻
  useEffect(() => {
    if (phase !== 'cards') return;
    const timers = cards.map((_, i) =>
      window.setTimeout(
        () => setRevealed(v => Math.max(v, i + 1)),
        360 * (i + 1)
      )
    );
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [phase, index, cards]);

  const next = () => {
    if (index + 1 < packIds.length) {
      setIndex(index + 1);
      setPhase('tear');
      setRevealed(0);
      setCurrent(null);
    } else {
      onFinished();
      onClose();
    }
  };

  // 走 portal：主布局容器可能带 transform，会把 position:fixed 变成相对它的定位
  return createPortal(
    <div className='open-stage fixed inset-0 z-100 flex flex-col bg-neutral-950/95 backdrop-blur-md'>
      <div className='flex items-center justify-between px-5 py-4 text-sm text-white/60'>
        <span className='tabular-nums'>
          {index + 1} / {packIds.length}
        </span>
        <div className='flex items-center gap-3'>
          {phase === 'tear' && (
            <button
              type='button'
              className='text-xs text-white/45 transition-colors hover:text-white/80'
              onClick={() => {
                // 「跳过动画」等于替你撕：照样要提交，否则关掉就白看了
                void begin();
                setPhase('cards');
              }}
            >
              跳过动画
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

      <div className='relative flex flex-1 flex-col items-center justify-center gap-8 px-6 pb-10'>
        {phase === 'tear' ? (
          <>
            <PackStage
              key={`${packId}-tear`}
              def={def}
              // 画布比包面宽一圈：卷起来的封条要有地方卷，转到侧面时
              // 透视放大的边角也不能被画布切掉。高度放宽到 74vh——撕开时
              // 带子往上翻，上沿当年那一档会被裁掉
              className='aspect-[0.86] h-[min(76vh,41rem)] max-w-[94vw]'
              onTearStart={() => void begin()}
              onTorn={() => setPhase('cards')}
            />
            <p className='text-xs tracking-widest text-white/45'>
              拖动封条撕开 · 拖动包面旋转
            </p>
          </>
        ) : (
          <>
            {hasUr && (
              <span
                className='open-flash'
                aria-hidden
              />
            )}
            {cards.length > 0 ? (
              <div className='open-cards'>
                {cards.map((card, i) => (
                  <CardFace
                    key={`${card.animeId}-${card.tier}`}
                    card={card}
                    revealed={i < revealed}
                    isNew={card.isNew}
                    onClick={() => setRevealed(v => Math.max(v, i + 1))}
                  />
                ))}
              </div>
            ) : (
              // 撕到一半但结果还没回来：给个明确状态，别让舞台空着
              <p className='text-sm text-white/50'>
                {opening ? '拆封中…' : '这一包没有抽到卡片'}
              </p>
            )}

            <div className='flex min-h-10 items-center'>
              {allRevealed ? (
                <Button
                  onClick={next}
                  className='h-10 min-w-32 px-6'
                >
                  {index + 1 < packIds.length ? '下一包' : '收下'}
                </Button>
              ) : (
                <p className='text-xs tracking-widest text-white/40'>
                  {cards.length > 0 ? '点击卡片翻开' : ' '}
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};

export default OpenStage;
