import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarCheckIcon,
  CalendarPlusIcon,
  Loader2Icon,
  PackageIcon,
  SparklesIcon
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { ANIME_GRID } from '@/lib/layout';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { PageTab, PageTabsList } from '@/components/custom/page-tabs';
import ListSearch from '@/components/custom/list-search';
import ListEmpty from '@/components/custom/list-empty';
import FormDialog from '@/components/custom/form-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthStore } from '@/store/auth';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { usePagedList } from '@/hooks/use-paged-list';
import { useInfiniteScroll } from '@/hooks/use-infinite-scroll';
import {
  checkin as apiCheckin,
  craft as apiCraft,
  decomposeAll as apiDecomposeAll,
  getBinder,
  getOverview,
  getPacks,
  openPacks
} from '@/apis/cards';
import type { BinderCard, BinderPage, CardTier, PackGroup } from '@/apis/cards';
import PackThumb, {
  PackThumbSkeleton
} from '@/components/custom/cards/pack-thumb';
import CardFace from '@/components/custom/cards/card-face';
import OpenStage from '@/components/custom/cards/open-stage';
import CardStage from '@/components/custom/cards/card-stage';
import '@/style/cards.css';

/** 合成一包要的星尘：按钮文案、禁用门槛、tooltip 读同一个数 */
const CRAFT_COST = 50;

/** 卡包页顶部副标题：说明卡包/星尘/集卡的关系 */
const PACK_DESC = '开包集卡，重复卡分解换星尘';

/** 顶部信息卡：结构照「我的」页的 MineCard——左侧身份、右侧统计与主操作，
 * 移动端统计独占一行。卡包页的「头像位」换成包裹图标，统计是星尘/已收集卡片/集齐部数。
 * 未开通账号时不显示统计与签到（否则是一排 0 加一个按不动的按钮）。 */
const PackHeader: React.FC<{
  dust: number;
  owned: number;
  tiers: number;
  fourFull: number;
  checkedIn: boolean;
  busy: boolean;
  canUse: boolean;
  crafting: boolean;
  onCheckin: () => void;
  onCraft: () => void;
}> = ({
  dust,
  owned,
  tiers,
  fourFull,
  checkedIn,
  busy,
  canUse,
  crafting,
  onCheckin,
  onCraft
}) => {
  const stats = [
    { label: '星尘', value: dust },
    { label: '已收集卡片', value: `${owned}/${tiers}` },
    { label: '已集齐番剧', value: fourFull }
  ];

  // 与 MineStats 同一套字：数值 text-base/leading-6 + md:text-lg、不加粗、
  // muted-foreground；标签 text-xs muted。间距也照 mine 的 gap-3 / md:gap-6。
  const statsRow = (className: string) => (
    <div className={cn('items-center gap-3 select-none md:gap-6', className)}>
      {stats.map(({ label, value }) => (
        <div
          key={label}
          className='text-center'
        >
          <div className='text-base leading-6 text-muted-foreground tabular-nums md:text-lg'>
            {value}
          </div>
          <div className='text-xs text-muted-foreground'>{label}</div>
        </div>
      ))}
    </div>
  );

  return (
    <div
      className={cn(
        'flex shrink-0 flex-col rounded-sm bg-card px-4 py-3 select-none',
        'md:h-32 md:flex-row md:items-center md:px-8 md:py-0'
      )}
    >
      <div className='flex w-full items-center justify-between'>
        {/* 左侧：标题/副标题两行（不放大圆图标，卡包页不需要照搬 MineCard 的头像位） */}
        <div className='mr-4 flex min-w-0 flex-1 items-center gap-4'>
          <div className='flex h-14 min-w-0 flex-col justify-between'>
            <div className='flex items-center gap-2'>
              <h1 className='line-clamp-1 break-all text-lg font-bold'>卡包</h1>
            </div>
            {/* 副标题照 MineCard 的邮箱行：标题下方 text-sm muted，超宽单行省略；
                两端同结构，移动端同样不另起一行 */}
            <div
              className='line-clamp-1 break-all text-sm text-muted-foreground'
              title={PACK_DESC}
            >
              {PACK_DESC}
            </div>
          </div>
        </div>
        {canUse && (
          <div className='flex shrink-0 items-center gap-3 md:gap-4'>
            {statsRow('hidden md:flex')}
            <div className='hidden h-8 w-px bg-border md:block' />
            {/* 合成 / 签到：照 MineCard 右侧的纯 icon 入口（无文字，hover 变主题色，
                含义与规则放 title），宽窄屏都只占一个图标位 */}
            <button
              type='button'
              onClick={onCraft}
              disabled={dust < CRAFT_COST || crafting}
              title={`合成卡包：多余的卡片分解成星尘，${CRAFT_COST} 星尘合成一个基础包（封顶 SR）`}
              aria-label='合成卡包'
              className='flex size-9 shrink-0 cursor-pointer items-center justify-center text-muted-foreground transition-colors duration-200 select-none hover:text-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-muted-foreground'
            >
              {crafting ? (
                <Loader2Icon className='size-5 animate-spin' />
              ) : (
                <SparklesIcon className='size-5' />
              )}
            </button>
            <button
              type='button'
              onClick={onCheckin}
              disabled={checkedIn || busy}
              title={checkedIn ? '今日已签到' : '签到领卡包'}
              aria-label={checkedIn ? '已签到' : '签到'}
              className='flex size-9 shrink-0 cursor-pointer items-center justify-center text-muted-foreground transition-colors duration-200 select-none hover:text-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-muted-foreground'
            >
              {busy ? (
                <Loader2Icon className='size-5 animate-spin' />
              ) : checkedIn ? (
                <CalendarCheckIcon className='size-5' />
              ) : (
                <CalendarPlusIcon className='size-5' />
              )}
            </button>
          </div>
        )}
      </div>
      {canUse &&
        statsRow(
          'mt-3 flex justify-around border-t border-border pt-3 md:hidden'
        )}
    </div>
  );
};

/** 卡包 tab：按 def 分组，每组一张可撕的包。
 * 翻页粒度是「组」，与追番/历史/热门共用 usePagedList + 哨兵无限滚动；
 * 组数一般一屏放得下，超过时滚到底自动续页 */
const PACK_PAGE_SIZE = 20;

const PackGrid: React.FC<{
  onOpen: (group: PackGroup) => void;
}> = ({ onOpen }) => {
  const { list, fetchMore, isPending, isFetchingNextPage, hasNextPage } =
    usePagedList({
      queryKey: ['cards', 'packs'],
      fetchPage: page => getPacks({ page, pageSize: PACK_PAGE_SIZE })
    });

  const sentinelRef = useInfiniteScroll(
    fetchMore,
    !hasNextPage || isFetchingNextPage
  );

  if (isPending) {
    return (
      <div className={ANIME_GRID}>
        {Array.from({ length: 6 }, (_, i) => (
          <PackThumbSkeleton key={i} />
        ))}
      </div>
    );
  }

  if (!list.length) return <ListEmpty />;

  return (
    <div>
      <div className={ANIME_GRID}>
        {list.map(group => (
          <button
            key={group.def.id}
            type='button'
            data-pack={group.def.id}
            // 与 AnimeCard 同构：宽度上限、封面比例、标题/备注两行间距都对齐番剧列表。
            // button 的 UA 默认是箭头光标，必须自己给 pointer，否则悬停看不出能点
            className='group w-full max-w-56.25 cursor-pointer text-left max-md:max-w-none'
            onClick={() => onOpen(group)}
          >
            <PackThumb
              def={group.def}
              count={group.count}
            />
            {/* 卡下只留标题：副标题（季/年/标签）和「每包 1 张」都画在包面里了，
                张数固定为 CARD_PACK_CARD_COUNT=1，再写一行就是同一句话说两遍 */}
            <div
              className='mt-2.5 line-clamp-1 text-sm transition-[color] duration-200 group-hover:text-primary'
              title={group.def.title}
            >
              {group.def.title}
            </div>
          </button>
        ))}
        {/* 下一页在途：占位卡填进网格末尾，行高不塌 */}
        {isFetchingNextPage && <PackThumbSkeleton />}
      </div>
      {/* 无限滚动哨兵：进入视口时加载下一页 */}
      <div
        ref={sentinelRef}
        aria-hidden
      />
    </div>
  );
};

/** 图鉴卡下的档位标签：亮暗两套都读得清（深色底上的档位条在 card-stage 里） */
const TIER_TEXT: Record<CardTier, string> = {
  N: 'text-muted-foreground',
  R: 'text-sky-600 dark:text-sky-300',
  SR: 'text-violet-600 dark:text-violet-300',
  SSR: 'text-amber-600 dark:text-amber-300',
  UR: 'text-fuchsia-600 dark:text-fuchsia-300'
};

/** 图鉴 tab：一条记录就是一张卡（番剧 × 档位）。
 * 旧版按番剧聚合成「一行 + 五档小方块」，看不到卡本身；现在档位筛选交给后端，
 * 翻页与卡包 / 追番 / 历史共用同一套 page/pageSize + 哨兵无限滚动 */
const BINDER_PAGE_SIZE = 24;

const TIER_FILTERS: { key: 'all' | CardTier; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'N', label: 'N' },
  { key: 'R', label: 'R' },
  { key: 'SR', label: 'SR' },
  { key: 'SSR', label: 'SSR' },
  { key: 'UR', label: 'UR' }
];

const BinderGrid: React.FC<{
  keyword: string;
  onSelect: (animeId: string, tier: CardTier) => void;
}> = ({ keyword, onSelect }) => {
  const [tier, setTier] = useState<'all' | CardTier>('all');

  const {
    list,
    data,
    fetchMore,
    isPending,
    isFetchingNextPage,
    hasNextPage,
    isPlaceholderData
  } = usePagedList<BinderCard>({
    queryKey: ['cards', 'binder', tier, keyword],
    fetchPage: page =>
      getBinder({
        page,
        pageSize: BINDER_PAGE_SIZE,
        tier: tier === 'all' ? undefined : tier,
        keyword: keyword || undefined
      }),
    // 切档位/搜词时留住上一份结果，避免整片骨架闪一下（用半透明表示正在换）
    keepPrevious: true
  });

  // 占位数据还在时不要触发翻页：那一页的页码是按旧条件算的
  const sentinelRef = useInfiniteScroll(
    fetchMore,
    !hasNextPage || isFetchingNextPage || isPlaceholderData
  );

  // stats 是全量口径，随首页返回（usePagedList 只约束 items/total，附加字段在这里收窄）；
  // 续页不会重复算
  const stats = (data?.pages[0] as BinderPage | undefined)?.stats;

  // 一键分解：作用于全账号所有重复卡（不受当前档位/搜索影响）
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const decomposeAll = useMutation({
    mutationFn: apiDecomposeAll,
    onSuccess: result => {
      toast.success(
        `分解重复卡 ${result.count} 张，获得 ${result.gained} 星尘`
      );
      setConfirmOpen(false);
      queryClient.invalidateQueries({ queryKey: ['cards'] });
    }
  });

  return (
    // 与 TabsContent 的 mt-4 md:mt-6 同档：桌面端控制栏到网格的间距要和
    // 「tab 栏到内容」的间距一致，否则两条横缝一宽一窄
    <div className='flex flex-1 flex-col gap-4 md:gap-6'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        {/* 档位筛选胶囊：样式同创建放映室页（搜索已移到 tabs 行右上角 / 移动端列表上方） */}
        <div className='-mx-1 flex min-w-0 items-center gap-1.5 overflow-x-auto px-1 py-1'>
          {TIER_FILTERS.map(item => {
            const active = tier === item.key;
            return (
              <button
                key={item.key}
                type='button'
                onClick={() => setTier(item.key)}
                className={cn(
                  'shrink-0 cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors',
                  active
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'text-muted-foreground hover:bg-card'
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        {/* 收集进度与集齐部数已上提到顶部信息卡；这里只留重复卡清理入口，
            样式对齐「清空历史记录」的文字按钮，点击弹确认框告知数量 */}
        {stats && stats.duplicates > 0 && (
          <FormDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            trigger={
              <button
                className='cursor-pointer text-xs text-muted-foreground transition-colors duration-200 select-none hover:text-primary disabled:opacity-50'
                disabled={decomposeAll.isPending}
              >
                分解
              </button>
            }
            title='分解重复卡？'
            description={`将分解全部 ${stats.duplicates} 张重复卡（每种卡保留 1 张），此操作无法撤销。`}
            confirmText='分解'
            loading={decomposeAll.isPending}
            onConfirm={() => decomposeAll.mutate()}
          />
        )}
      </div>

      {isPending ? (
        <div className={ANIME_GRID}>
          {Array.from({ length: 24 }, (_, i) => (
            <Skeleton
              key={i}
              className='aspect-[0.72] w-full rounded-sm'
            />
          ))}
        </div>
      ) : list.length > 0 ? (
        <div className={cn(ANIME_GRID, isPlaceholderData && 'opacity-60')}>
          {list.map(card => (
            <div
              key={`${card.animeId}-${card.tier}`}
              className='binder-cell flex flex-col'
            >
              <CardFace
                card={card}
                className='w-full'
                onClick={() => onSelect(card.animeId, card.tier)}
              />
              {/* 卡下只补卡面没印的两件事：档位与持有张数。
                  档位角标放进卡里会和左上角卡号抢位置（手机 3 列时卡只有 104px） */}
              <div className='mt-2 flex items-baseline justify-between gap-1 text-xs'>
                <span
                  className={cn(
                    'font-semibold tracking-wide',
                    TIER_TEXT[card.tier]
                  )}
                >
                  {card.tier}
                </span>
                {card.count > 1 && (
                  <span className='text-muted-foreground tabular-nums'>
                    ×{card.count}
                  </span>
                )}
              </div>
            </div>
          ))}
          {/* 下一页在途：占位卡填在网格末尾，行高不塌 */}
          {isFetchingNextPage &&
            Array.from({ length: 6 }, (_, i) => (
              <Skeleton
                key={`next-${i}`}
                className='aspect-[0.72] w-full rounded-sm'
              />
            ))}
        </div>
      ) : (
        // 无卡 / 无该档 / 搜不到：统一走站内列表空态插画（与其他列表页一致）
        <ListEmpty />
      )}

      {/* 无限滚动哨兵：进入视口时加载下一页 */}
      <div
        ref={sentinelRef}
        aria-hidden
      />
    </div>
  );
};

const CardsPage: React.FC = () => {
  useDocumentTitle('卡包');
  const role = useAuthStore(state => state.user?.role);
  const canUse = role === 'user' || role === 'premium' || role === 'admin';
  const queryClient = useQueryClient();

  const overview = useQuery({
    queryKey: ['cards', 'overview'],
    queryFn: getOverview,
    enabled: canUse
  });

  // 顶部信息卡展示图鉴统计（已收集档位 / 集齐部数）；stats 由首页返回且是全量口径
  const binderStats = useQuery({
    queryKey: ['cards', 'binder-stats'],
    queryFn: () => getBinder({ page: 1, pageSize: 1 }),
    enabled: canUse
  }).data?.stats;

  const [tab, setTab] = useState('packs');
  const [checkingIn, setCheckingIn] = useState(false);
  const [crafting, setCrafting] = useState(false);
  const [stageGroup, setStageGroup] = useState<PackGroup | null>(null);
  // 图鉴点哪张卡就开哪一张：舞台要展示用户点的那一档，而不是固定最高档
  const [detail, setDetail] = useState<{
    animeId: string;
    tier: CardTier;
  } | null>(null);
  // 图鉴搜索同历史记录：输入值与已提交关键字分开，回车/清空才提交
  const [binderInput, setBinderInput] = useState('');
  const [binderKeyword, setBinderKeyword] = useState('');

  const searchBinder = (value: string) => {
    setBinderInput(value);
    setBinderKeyword(value.trim());
  };

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['cards'] });
  };

  const handleCheckin = async () => {
    setCheckingIn(true);
    try {
      const result = await apiCheckin();
      toast.success(
        result.alreadyChecked
          ? '今天已经签过到了'
          : `签到成功，获得「${result.pack?.def.title ?? '卡包'}」`
      );
      refreshAll();
    } catch {
      // 拦截器已提示
    } finally {
      setCheckingIn(false);
    }
  };

  const handleOpen = (group: PackGroup) => {
    // 只是把包拿到舞台上展示，一包都还没提交；真正的开包发生在用户按下去撕的那一刻
    setStageGroup(group);
  };

  /** 舞台在用户开始撕某一包时调用：一次请求只开这一包 */
  const handleOpenPack = async (packId: string) => {
    const result = await openPacks([packId]);
    const pack = result.packs[0];
    if (!pack) throw new Error('开包失败');
    return pack;
  };

  const handleCraft = async () => {
    setCrafting(true);
    try {
      const result = await apiCraft(1);
      toast.success(`合成成功，星尘余额 ${result.dust}`);
      refreshAll();
    } catch {
      // 拦截器已提示
    } finally {
      setCrafting(false);
    }
  };

  return (
    <div className='relative my-4 flex h-full flex-col gap-4 md:my-8 md:gap-8'>
      <PackHeader
        dust={overview.data?.dust ?? 0}
        owned={binderStats?.owned ?? 0}
        tiers={binderStats?.tiers ?? 0}
        fourFull={binderStats?.fourFull ?? 0}
        checkedIn={overview.data?.checkedIn ?? false}
        busy={checkingIn}
        canUse={canUse}
        crafting={crafting}
        onCheckin={handleCheckin}
        onCraft={handleCraft}
      />

      {!canUse ? (
        <div className='flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-border py-20 text-center'>
          <PackageIcon className='size-8 text-muted-foreground/60' />
          <p className='text-sm text-muted-foreground'>
            完成账号开通后可参与收集。
          </p>
        </div>
      ) : (
        <>
          <Tabs
            value={tab}
            onValueChange={setTab}
            className='min-h-0 flex-1 select-none'
          >
            <div className='relative'>
              <PageTabsList>
                <PageTab value='packs'>我的卡包</PageTab>
                <PageTab value='binder'>卡片图鉴</PageTab>
              </PageTabsList>
              {/* 图鉴搜索框：桌面端靠 tabs 行右端；移动端屏宽不够，移至内容区顶部通栏 */}
              {tab === 'binder' && (
                <div className='absolute inset-y-0 right-0 hidden w-40 items-center md:flex md:w-60'>
                  <ListSearch
                    value={binderInput}
                    onChange={setBinderInput}
                    onSearch={searchBinder}
                    placeholder='搜索番剧名'
                    maxLength={100}
                  />
                </div>
              )}
            </div>

            {/* mt 与「我的」页一致（Tab 不再用容器 gap 撑间距，否则会叠成两段） */}
            <TabsContent
              value='packs'
              className='mt-4 flex flex-col md:mt-6'
            >
              <PackGrid onOpen={handleOpen} />
            </TabsContent>

            <TabsContent
              value='binder'
              className='mt-4 flex flex-col md:mt-6'
            >
              {/* 移动端：搜索框通栏置于列表上方 */}
              {tab === 'binder' && (
                <div className='mb-4 md:hidden'>
                  <ListSearch
                    value={binderInput}
                    onChange={setBinderInput}
                    onSearch={searchBinder}
                    placeholder='搜索番剧名'
                    maxLength={100}
                  />
                </div>
              )}
              <BinderGrid
                keyword={binderKeyword}
                onSelect={(animeId, tier) => setDetail({ animeId, tier })}
              />
            </TabsContent>
          </Tabs>
        </>
      )}

      {stageGroup && (
        <OpenStage
          def={stageGroup.def}
          // 点进来的就是这个 def 的全部未开封包，开完为止；中途可以关掉，
          // 剩下的还在库存里。以前截到 10 包，遮罩里就显示「1 / 10」，
          // 和缩略图角标的真实库存数对不上，看着像丢包。
          packIds={stageGroup.packIds}
          onOpenPack={handleOpenPack}
          onClose={() => {
            setStageGroup(null);
            // 撕了一半就关掉也要刷新：已撕的那包已经进收藏了
            refreshAll();
          }}
          onFinished={refreshAll}
        />
      )}

      {detail && (
        <CardStage
          animeId={detail.animeId}
          pickedTier={detail.tier}
          onClose={() => setDetail(null)}
          onChanged={refreshAll}
        />
      )}
    </div>
  );
};

export default CardsPage;
