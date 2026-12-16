import request from '@/lib/request';
import type { ApiBody, ApiQuery, ApiResult } from './openapi';

/**
 * 卡包 / 图鉴 / 分解 / 合成接口
 *
 * wire 类型一律从 api-types.gen.ts（后端 openapi.json 生成）提取，不再手写重复
 * interface；后端改 schema 后：后端 `pnpm openapi:export` → 前端 `pnpm gen:api`，
 * tsc 编译报错即暴露前后端类型漂移。
 */

/** 卡档位（N/R/SR/SSR/UR） */
export type CardTier = ApiResult<
  '/api/client/cards/overview',
  'get'
>['available'][number]['maxTier'];

/** 卡包定义（包面图案 / 档位上限） */
export type PublicDef = ApiResult<
  '/api/client/cards/overview',
  'get'
>['available'][number];

/** 页面顶部信息卡：签到 / 星尘 / 卡包 / 已收集卡数 / 可合成卡包池 */
export type CardsOverview = ApiResult<'/api/client/cards/overview', 'get'>;

/** 库存分组：同 def 的未开包合成一张卡，total 是分组数 */
export type PackGroup = ApiResult<
  '/api/client/cards/packs',
  'get'
>['items'][number];
export type PackPage = ApiResult<'/api/client/cards/packs', 'get'>;

/** 签到结果：pack 为本次签到的产出（已签到时为 null） */
export type CheckinResult = ApiResult<'/api/client/cards/checkin', 'post'>;

/** 开卡结果里的单张卡（番剧 × 档位） */
export type CardItem = ApiResult<
  '/api/client/cards/packs/open',
  'post'
>['packs'][number]['cards'][number];
export type OpenPacksResult = ApiResult<'/api/client/cards/packs/open', 'post'>;

/** 图鉴条目：一张卡（番剧 × 档位），count 是持有张数（含重复） */
export type BinderCard = ApiResult<
  '/api/client/cards/binder',
  'get'
>['items'][number];

/** 图鉴统计（全量口径，不随筛选变化） */
export type BinderStats = ApiResult<'/api/client/cards/binder', 'get'>['stats'];

/** 图鉴分页：total 是当前筛选下的卡种数，粒度是「卡」不是番剧 */
export type BinderPage = ApiResult<'/api/client/cards/binder', 'get'>;

/** 各档位数量（图鉴统计按档位细分 / 卡详情各档持有数共用） */
export type TierCounts = BinderStats['tierOwned'];

/** 卡片详情（图鉴点开某张卡时展示） */
export type CardDetail = ApiResult<'/api/client/cards/anime/{animeId}', 'get'>;

export type DecomposePlanItem = ApiResult<
  '/api/client/cards/decompose',
  'post'
>['plan'][number];
export type DecomposeResult = ApiResult<'/api/client/cards/decompose', 'post'>;

/** 一键分解：全账号所有重复卡（每档留 1 张）一次分完 */
export type DecomposeAllResult = ApiResult<
  '/api/client/cards/decompose-all',
  'post'
>;

export type CraftResult = ApiResult<'/api/client/cards/craft', 'post'>;

/** 看番掉落的进度口径 */
export type WatchProgress = ApiResult<
  '/api/client/cards/watch-progress',
  'get'
>;

const getOverview = () =>
  request.get<CardsOverview>('/api/client/cards/overview');

const getPacks = (params: ApiQuery<'/api/client/cards/packs', 'get'>) =>
  request.get<PackPage>('/api/client/cards/packs', { params });

/** 写操作统一由 axios 拦截器弹错误 toast：页面 catch 里不用再各自 toast */
const checkin = () =>
  request.post<CheckinResult>('/api/client/cards/checkin', null, {
    showErrorToast: true
  });

const openPacks = (packIds: string[]) =>
  request.post<OpenPacksResult>(
    '/api/client/cards/packs/open',
    { packIds } satisfies ApiBody<'/api/client/cards/packs/open', 'post'>,
    { showErrorToast: true }
  );

const getBinder = (params: ApiQuery<'/api/client/cards/binder', 'get'>) =>
  request.get<BinderPage>('/api/client/cards/binder', { params });

const getCardDetail = (animeId: string) =>
  request.get<CardDetail>(`/api/client/cards/anime/${animeId}`);

const decompose = (
  items: ApiBody<'/api/client/cards/decompose', 'post'>['items'],
  dryRun = false
) =>
  request.post<DecomposeResult>(
    '/api/client/cards/decompose',
    { items, dryRun } satisfies ApiBody<'/api/client/cards/decompose', 'post'>,
    { showErrorToast: true }
  );

const decomposeAll = () =>
  request.post<DecomposeAllResult>('/api/client/cards/decompose-all', null, {
    showErrorToast: true
  });

const craft = (count: number) =>
  request.post<CraftResult>(
    '/api/client/cards/craft',
    { count } satisfies ApiBody<'/api/client/cards/craft', 'post'>,
    { showErrorToast: true }
  );

const getWatchProgress = () =>
  request.get<WatchProgress>('/api/client/cards/watch-progress');

export {
  checkin,
  craft,
  decompose,
  decomposeAll,
  getBinder,
  getCardDetail,
  getOverview,
  getPacks,
  getWatchProgress,
  openPacks
};
