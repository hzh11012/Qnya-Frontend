import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  useParams,
  useNavigate,
  useLocation,
  ScrollRestoration
} from 'react-router-dom';
import {
  keepPreviousData,
  useQuery,
  useMutation,
  useQueryClient
} from '@tanstack/react-query';
import {
  getPlayDetail,
  getDanmakuList,
  danmakuCreate,
  incrementPlayCount,
  saveHistory,
  toggleCollection,
  createRating,
  type DanmakuData,
  type DanmakuItem,
  type PlayDetail
} from '@/apis/play';
import { toast } from 'sonner';
import { createFeedback } from '@/apis/feedback';
import { useDocumentTitle } from '@/hooks/use-document-title';
import FeedbackDialog, {
  type FeedbackFormValues
} from '@/pages/anime/feedback-dialog';
import Player, { type PlayerHandle } from '@/components/custom/player';
import IconMenu, { type IconMenuItem } from '@/components/custom/icon-menu';
import PlayShell, {
  PLAY_SIDEBAR_BODY_CLASS,
  PLAY_SIDEBAR_DIVIDER_CLASS,
  PLAY_SIDEBAR_HEADER_CLASS
} from '@/components/custom/play-shell';
import { Skeleton } from '@/components/ui/skeleton';
import { useSetting } from '@/lib/settings';
import { usePlayTheme } from '@/hooks/use-play-theme';
import AnimeDescription from '@/pages/anime/anime-description';
import AnimeEpisode from '@/pages/anime/anime-episode';
import AnimeSideList from '@/pages/anime/anime-side-list';
import PlayHeader from '@/pages/anime/play-header';
import type { RatingFormValues } from '@/pages/anime/anime-rating';
import {
  Clapperboard,
  EllipsisVertical,
  MessageSquareWarning,
  RefreshCcw
} from 'lucide-react';
import { useAuthStore } from '@/store/auth';
import { getWatchRoomSocket } from '@/apis/watch-room-socket';
import { ROOM_NAME_MAX } from '@/pages/watch-room/constants';
import type { WatchRoomCreatingState } from '@/pages/watch-room/creating';

/** 弹幕存储的字符串 mode 与 artplayer 数值 mode 互转 */
const toPluginMode = (mode: 'scroll' | 'top' | 'bottom') =>
  ({ scroll: 0, top: 1, bottom: 2 })[mode] as 0 | 1 | 2;

const toStorageMode = (mode: 0 | 1 | 2) =>
  ({ 0: 'scroll', 1: 'top', 2: 'bottom' })[mode] as 'scroll' | 'top' | 'bottom';

const AnimeDropdownMenu: React.FC<{ detail: PlayDetail }> = ({ detail }) => {
  const navigate = useNavigate();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const user = useAuthStore(state => state.user);
  // 建房要 user 及以上角色（游客会被服务端拒），没有权限就别给入口
  const canCreateRoom = !!user && user.role !== 'guest';

  const { mutate: handleFeedback, isPending: feedbackLoading } = useMutation({
    mutationFn: (values: FeedbackFormValues) =>
      createFeedback(detail.animeId, values)
  });

  /** 用当前这集开场：房间名与过渡页封面都直接拿播放详情 */
  const createRoom = () => {
    // 先把 socket 连上，过渡页只需一次 ACK 往返
    getWatchRoomSocket();
    const state: WatchRoomCreatingState = {
      name: `${detail.name} 第${detail.video.episode}话`.slice(
        0,
        ROOM_NAME_MAX
      ),
      videoId: detail.video.id,
      animeName: detail.name,
      episode: detail.video.episode,
      cover: detail.cover
    };
    navigate('/watch-room/creating', { state });
  };

  const menuItems: IconMenuItem[] = [
    ...(canCreateRoom
      ? [{ icon: Clapperboard, label: '创建放映室', onClick: createRoom }]
      : []),
    { icon: RefreshCcw, label: '重新加载', onClick: () => navigate(0) },
    {
      icon: MessageSquareWarning,
      label: '问题反馈',
      onClick: () => setFeedbackOpen(true)
    }
  ];

  return (
    <>
      <IconMenu
        title='更多'
        icon={EllipsisVertical}
        items={menuItems}
      />
      <FeedbackDialog
        loading={feedbackLoading}
        open={feedbackOpen}
        onOpenChange={setFeedbackOpen}
        onSubmit={(values, cb) => handleFeedback(values, { onSuccess: cb })}
      />
    </>
  );
};

const Anime: React.FC = () => {
  const { videoId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const playerRef = useRef<PlayerHandle>(null);

  // 续播进度：从 location.state 渲染期派生（跳转时携带，避免 detail 缓存 30s 导致
  // 续播到旧位置）。无明确集意图的入口（热门/专题/追番/搜索「立即观看」）在
  // detail 返回后自动跳转到最后观看的集（见下方 effect）；
  // 搜索集数列表点进的具体集带 fixed 标记，明确想看该集，跳过跳转
  const [skipResume] = useState(
    () => !!(location.state as { fixed?: boolean } | null)?.fixed
  );
  const resumeTime = (location.state as { time?: number } | null)?.time;
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data: detail, isPending } = useQuery({
    queryKey: ['play-detail', videoId],
    queryFn: () => getPlayDetail(videoId),
    enabled: !!videoId,
    // 换集时保留旧数据，播放器走 switchUrl 平滑切源，避免整页骨架闪烁
    placeholderData: keepPreviousData
  });

  // 标题随番名动态变化（换集保留旧数据时标题也不闪烁）
  useDocumentTitle(detail?.name);

  const { data: danmakuRes } = useQuery({
    queryKey: ['danmakus', videoId],
    queryFn: () => getDanmakuList(videoId),
    enabled: !!videoId,
    placeholderData: keepPreviousData
  });

  // 手动切集的目标集从头播放（不恢复历史进度），刷新页面后自动失效
  const [manualVideoId, setManualVideoId] = useState<string | null>(null);

  // 无明确集意图的入口：若该番最后观看的不是当前集，跳转过去并恢复进度；
  // 每次挂载最多跳一次（redirectedRef），避免跳转窗口内心跳保存造成来回跳
  const redirectedRef = useRef(false);
  useEffect(() => {
    if (redirectedRef.current || !detail || manualVideoId || skipResume) return;
    const history = detail.history;
    if (history?.videoId && history.videoId !== videoId) {
      redirectedRef.current = true;
      navigate(`/anime/${history.videoId}`, {
        state: history.time > 1 ? { time: history.time } : undefined,
        replace: true
      });
    }
  }, [detail, videoId, manualVideoId, skipResume, navigate]);

  /** 弹幕数据转 artplayer 插件结构（useMemo 稳定引用，避免 Player 内弹幕加载 effect 反复重载） */
  const danmakus: DanmakuItem[] = useMemo(
    () =>
      (danmakuRes?.items ?? []).map(d => ({
        text: d.text,
        color: d.color,
        mode: toPluginMode(d.mode),
        time: d.time
      })),
    [danmakuRes]
  );

  const handleSelectVideo = (id: string) => {
    if (!id) return;
    // 切走前先保存当前集进度（点击时刻 videoId/时间还是上一集的）
    persistProgress();
    setManualVideoId(id);
    navigate(`/anime/${id}`);
    // 立即把「最后观看」指向新集（进度 0）：历史记录是续播决策的事实来源，
    // 必须与切集意图同步，否则在首次心跳（10s）前刷新会被续播逻辑弹回上一集，
    // 上一集从结尾秒触发 ended 又自动连播回来，形成「切回上一集再切回」的闪烁
    saveHistory(id, 0).catch(() => {});
  };

  const invalidateDetail = () => {
    queryClient.invalidateQueries({ queryKey: ['play-detail', videoId] });
  };

  const { mutate: incrementPlay } = useMutation({
    mutationFn: () => incrementPlayCount(videoId),
    // 同步本地缓存，避免 staleTime 内播放数显示旧值
    onSuccess: () => {
      queryClient.setQueryData<PlayDetail>(
        ['play-detail', videoId],
        prev => prev && { ...prev, playCount: prev.playCount + 1 }
      );
    }
  });

  /** 保存进度（静默失败），videoId 与 time 必须来自同一集；定时心跳用，不动缓存 */
  const persistProgress = useCallback(
    (time?: number) => {
      const vid = playingVideoRef.current;
      const t = time ?? playerRef.current?.getTime() ?? 0;
      if (vid && t > 1) {
        saveHistory(vid, t)
          .then(result => {
            // 观看掉落：40 分钟判一次、8% 命中，命中才提示
            if (result?.drop) {
              toast.success('看番掉落了一个卡包', {
                description: `「${result.drop.def.title}」已放进你的卡包`,
                action: {
                  label: '去开包',
                  onClick: () => navigate('/cards')
                }
              });
              void queryClient.invalidateQueries({ queryKey: ['cards'] });
            }
          })
          .catch(() => {});
      }
    },
    [navigate, queryClient]
  );

  /** 卸载补存：落库后失效依赖进度的缓存，消除「返回列表页时 GET 先于 POST 入库」
   * 的竞态（已挂载的页面立即重取，未挂载的标记 stale，挂载时拉到新数据） */
  const flushProgress = (time: number) => {
    const vid = playingVideoRef.current;
    if (!vid || time <= 1) return;
    saveHistory(vid, time)
      .catch(() => {})
      .finally(() => {
        void queryClient.invalidateQueries({ queryKey: ['play-detail'] });
        void queryClient.invalidateQueries({ queryKey: ['home'] });
        void queryClient.invalidateQueries({ queryKey: ['mine-collections'] });
        void queryClient.invalidateQueries({ queryKey: ['mine-histories'] });
      });
  };

  // 播放器实际内容与 detail.video 同步，用它确定进度所属的集
  // （keepPreviousData 期间路由 videoId 已变但播放的还是上一集）
  const playingVideoRef = useRef<string | null>(null);
  useEffect(() => {
    // 镜像当前集：播放器实际内容与路由参数可能短暂不同步（keepPreviousData），
    // 这个 ref 就是心跳归属的唯一依据，必须每帧跟随 detail 更新
    // eslint-disable-next-line react-hooks/immutability
    playingVideoRef.current = detail?.video.id ?? null;
  }, [detail]);

  // 自动连播：开关读本地设置（默认开）；下一集 = 选集列表中 episode 大于当前集的最小者，
  // 复用 handleSelectVideo 切集（保存本集进度 + 下一集从头播），最后一集停在原地；
  // 1s 时间窗防抖（避免极少数浏览器 ended 重复触发导致重复切集，不阻翌重播再看完）
  const autoNext = useSetting('autoNext');
  // 播放页主题独立于平台主题（如 B 站的播放窗口颜色模式），见 usePlayTheme
  usePlayTheme();
  const lastEndedAtRef = useRef(0);

  /** 选集列表中当前集的下一集（episode 大于当前集的最小者），无则 null */
  const findNextVideo = () => {
    if (!detail) return null;
    const current = detail.video.episode;
    // 线性扫一遍取最小者的下一集：不复制数组、不整体排序（选集最多几十集，
    // 但 ended/预取都会调用，排序的 O(n log n) 与数组分配没必要）
    let next: (typeof detail.videos)[number] | null = null;
    for (const item of detail.videos) {
      if (item.episode <= current) continue;
      if (!next || item.episode < next.episode) next = item;
    }
    return next;
  };

  // 临近结尾（播放器剩 NEAR_END_SECONDS，小于全局 staleTime 30s）预取下一集
  // 详情+弹幕，ended 时缓存命中，switchUrl 立即执行，消除详情请求的串行等待
  const handleNearEnd = () => {
    const next = findNextVideo();
    if (!next) return;
    void queryClient.prefetchQuery({
      queryKey: ['play-detail', next.id],
      queryFn: () => getPlayDetail(next.id)
    });
    void queryClient.prefetchQuery({
      queryKey: ['danmakus', next.id],
      queryFn: () => getDanmakuList(next.id)
    });
  };

  const handleEnded = () => {
    if (!detail || Date.now() - lastEndedAtRef.current < 1000) return;
    lastEndedAtRef.current = Date.now();
    if (!autoNext) return;
    const next = findNextVideo();
    if (next) handleSelectVideo(next.id);
  };

  // 每 10s 心跳保存进度，刷新最多丢几秒；卸载补存由 Player onUnmounted 回调触发
  // （卸载时子组件 Player 先清理，ref 已不可用，不能再从 getTime 读）
  useEffect(() => {
    const timer = setInterval(persistProgress, 10_000);
    return () => clearInterval(timer);
    // persistProgress 只读 ref 与稳定引用，不需要随渲染重建定时器
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 刷新/关闭/切后台时补存进度：
  // - F5/关页时 React unmount 不会执行，onUnmounted 补存失效，只能靠这里
  // - 页面卸载后普通 fetch 会被浏览器取消，必须用 keepalive
  // - 不走 axios：拦截器/异步链路在卸载阶段不可靠，且 CSRF 头需手动携带
  //   （后端对写操作校验 X-XSRF-TOKEN，token 存在 JS 可读的 XSRF-TOKEN Cookie）
  useEffect(() => {
    const flushKeepalive = () => {
      const vid = playingVideoRef.current;
      const t = playerRef.current?.getTime() ?? 0;
      if (!vid || t <= 1) return;
      const token = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]*)/)?.[1];
      void fetch(`/api/client/play/${vid}/history`, {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'X-XSRF-TOKEN': token } : {})
        },
        body: JSON.stringify({ time: t })
      }).catch(() => {});
    };

    // pagehide 覆盖刷新/关闭/跳转外站；visibilitychange 覆盖切 tab/最小化
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushKeepalive();
    };

    window.addEventListener('pagehide', flushKeepalive);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushKeepalive);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const { mutate: handleRating, isPending: ratingLoading } = useMutation({
    mutationFn: (data: RatingFormValues) =>
      createRating(videoId, {
        score: Number(data.score),
        content: data.content
      }),
    onSuccess: invalidateDetail
  });

  const { mutate: handleCollected } = useMutation({
    mutationFn: () => toggleCollection(videoId),
    onSuccess: res => {
      queryClient.setQueryData<PlayDetail>(
        ['play-detail', videoId],
        prev =>
          prev && {
            ...prev,
            isCollected: res.collected,
            collectionCount: prev.collectionCount + (res.collected ? 1 : -1)
          }
      );
    }
  });

  const handleDanmuEmit = async (danmu: DanmakuItem): Promise<boolean> => {
    if (!videoId) return false;
    const data = {
      text: danmu.text,
      color: danmu.color!,
      mode: toStorageMode(danmu.mode!),
      time: danmu.time!
    };
    try {
      await danmakuCreate(videoId, data);
      // 追加到本地缓存，避免 staleTime 内重进该集看不到刚发的弹幕
      queryClient.setQueryData<{ items: DanmakuData[] }>(
        ['danmakus', videoId],
        prev => prev && { items: [...prev.items, data] }
      );
      return true;
    } catch {
      return false;
    }
  };

  if (isPending || !detail) {
    return (
      <>
        <PlayHeader />
        <div className='flex flex-col gap-4 p-6 lg:flex-row'>
          <Skeleton className='aspect-video flex-1' />
          <div className='flex w-full flex-col gap-3 lg:w-90'>
            <Skeleton className='h-40' />
            <Skeleton className='h-20' />
            <Skeleton className='h-20' />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {/* 路由切换（如切集）重置窗口滚动条；前进/后退时按位置恢复。
          桌面端侧栏为内部滚动容器，不受影响 */}
      <ScrollRestoration />
      <PlayHeader
        share={{
          // 与 Qnya-Mobile 播放页的分享文案保持一致：剧场版之类的 episode 为 0 时不带集数
          title: `我在看《${detail.name}》${
            detail.video.episode > 0 ? `第${detail.video.episode}话` : ''
          }，一起来追番吧！`
        }}
      />
      <PlayShell
        player={
          <Player
            ref={playerRef}
            url={detail.video.url}
            time={
              manualVideoId === videoId
                ? 0
                : typeof resumeTime === 'number' && resumeTime > 1
                  ? resumeTime
                  : detail.time
            }
            danmaku={danmakus}
            onDanmuEmit={handleDanmuEmit}
            onIncrementPlay={incrementPlay}
            onUnmounted={flushProgress}
            onEnded={handleEnded}
            onNearEnd={handleNearEnd}
          />
        }
        sidebar={
          <>
            <div className={PLAY_SIDEBAR_HEADER_CLASS}>
              简介
              <AnimeDropdownMenu detail={detail} />
            </div>
            <div className={PLAY_SIDEBAR_BODY_CLASS}>
              <div className='px-5'>
                <AnimeDescription
                  detail={detail}
                  isCollected={detail.isCollected}
                  isRating={detail.isRating}
                  onCollected={handleCollected}
                  ratingLoading={ratingLoading}
                  onRating={(values, cb) =>
                    handleRating(values, { onSuccess: cb })
                  }
                />
                <hr className={PLAY_SIDEBAR_DIVIDER_CLASS} />
                <AnimeEpisode
                  detail={detail}
                  onSelectVideo={handleSelectVideo}
                />
                {/* 系列/推荐都空时不留下孤零零的分隔线 */}
                {(!!detail.series.length ||
                  !!detail.recommendations.length) && (
                  <hr className={PLAY_SIDEBAR_DIVIDER_CLASS} />
                )}
              </div>
              <AnimeSideList
                title={`${detail.seriesName} 系列`}
                list={detail.series}
                onAnimeClick={handleSelectVideo}
                className='-my-2'
              />
              {/* 推荐为空时，系列下面也不该拖一条横线 */}
              {!!detail.series.length && !!detail.recommendations.length && (
                <hr className={PLAY_SIDEBAR_DIVIDER_CLASS} />
              )}
              <AnimeSideList
                list={detail.recommendations}
                showRating
                onAnimeClick={handleSelectVideo}
                className='-my-2'
              />
            </div>
          </>
        }
      />
    </>
  );
};

export default Anime;
