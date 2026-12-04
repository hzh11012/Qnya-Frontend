# Qnya Frontend

[![CI](https://github.com/hzh11012/Qnya-Frontend/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/hzh11012/Qnya-Frontend/actions/workflows/ci.yml)
[![Release](https://github.com/hzh11012/Qnya-Frontend/actions/workflows/release.yml/badge.svg?branch=master)](https://github.com/hzh11012/Qnya-Frontend/actions/workflows/release.yml)

Qnya 番剧平台 Web 客户端，面向访客与会员的番剧浏览、搜索、播放与多人放映站点，移动端自适应，自带明暗主题与设备级偏好。

## 页面模块

| 路径                   | 说明                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `/`                    | 首页：Banner 轮播（自动播放 + 手动切换）、按类型的推荐行、我的追番、猜你喜欢（会话内稳定随机 + 无限滚动）              |
| `/bangumi`             | 番剧库：类型/状态/年份/季度/标签筛选 + 综合/评分/播放/追番/更新五种排序，无限滚动分页                                  |
| `/rank`                | 热门排行：综合排序（贝叶斯加权 WR，均分为主、评分人数为权重），榜单式列表                                              |
| `/search`              | 搜索结果：网格 + 无限滚动；顶栏搜索支持联想（高亮 + 防抖）与本地搜索历史（Meilisearch，繁简互通）                      |
| `/topic` `/topic/:id`  | 专题列表 / 专题详情（三联封面卡片 + 网格简评）                                                                         |
| `/anime/:videoId`      | 播放页：Artplayer + HLS + 弹幕、选集、倍速（持久化）、清晰度跨集保持、续播、自动连播、追番、评分、反馈、分享、相关推荐 |
| `/watch-room`          | 放映室大厅：公开房间卡片（封面/在放内容/人数），进入或发起放映                                                         |
| `/watch-room/new`      | 选片页：搜索联想 + 热门榜 + 行内换片，点卡即开局                                                                       |
| `/watch-room/creating` | 建房过渡页：卡片飞入动画，房间在后台异步创建，落地即进房间                                                             |
| `/watch-room/:roomId`  | 房间页：与播放页同构（左播放器右信息栏），同步播放、聊天、成员列表与房主控制、邀请、私人房间密码                       |
| `/mine`                | 个人中心：资料卡与编辑、我的追番、观看历史（带关键词过滤、滑动删除/清空）                                              |
| `/settings`            | 设置：主/播放窗口配色、界面字体、老板键、自动连播、隐私模式（仅高级会员/管理员可见）、友情链接、切换/退出账号          |
| `/download`            | 客户端下载页：按平台取最新版本、二维码、移动端引导，免登录可访问                                                       |
| `/login`               | 登录 / 邮箱验证码注册                                                                                                  |

权限行为：

- 前台整站需登录，未登录访问由 `RequireAuth` 渲染 403 承载页（提供登录入口），不直接跳转；`/download` 与 `/login` 例外。
- 播放页与放映室房间页要求 `user` 及以上；游客角色只能看个人资料，追番/历史区块直接隐藏。
- 成人内容仅 `premium` / `admin` 可见（接口层过滤，前端只按类型决定是否打码/渲染）。
- 权限不足的整页展示 403 页面，局部无权限区块直接隐藏。

## 交互细节

- **移动端**：侧栏收起为底部 tab（首页/专题/放映/热门/我的，与侧栏共用 `links` 配置），搜索走顶栏输入框；右下角悬浮「回到顶部」，移动端另有主题切换按钮（桌面端在侧栏），Android 浏览器底部还有「App 内打开」常驻胶囊。
- **老板键**：`Ctrl+Q` 一键把整页伪装成在线文档并暂停视频，再按恢复；设置里可关闭。
- **隐私模式**：开启后成人类型封面模糊显示，适合公共场合浏览，默认开启。
- **播放器**：倍速存本地，换集、重进播放页仍生效；清晰度在同一播放页内跨集保持；支持键盘快捷键；放映室成员端锁定 1x 并跟随房主。
- **分享**：`推荐语 + 链接` 两行文案复制到剪贴板，微信/QQ 里能直接生成可点卡片；私人房间只提示「密码单独问我要」。
- **设置**：全部存在 localStorage（设备级），跨标签页通过 `storage` 事件同步，不落后端。

## 界面预览

|                                           |                                        |
| ----------------------------------------- | -------------------------------------- |
| ![登录](docs/screenshots/login.png)       | ![首页](docs/screenshots/home.png)     |
| ![番剧筛选](docs/screenshots/bangumi.png) | ![热门排行](docs/screenshots/hot.png)  |
| ![专题](docs/screenshots/topic.png)       | ![我的追番](docs/screenshots/mine.png) |
| ![播放页](docs/screenshots/anime.png)     |                                        |

## 技术栈

| 类别     | 技术                                                                      |
| -------- | ------------------------------------------------------------------------- |
| 框架     | React 19 + TypeScript（React Compiler）                                   |
| 构建     | Vite 8（rolldown）                                                        |
| 路由     | React Router DOM v7（路由级懒加载 + 权限守卫）                            |
| 数据层   | TanStack Query v5 + `usePagedList` / `useInfiniteScroll` 无限滚动         |
| 播放器   | Artplayer 5 + artplayer-plugin-danmuku + hls.js（清晰度档位、倍速持久化） |
| 状态管理 | Zustand v5 + Immer（auth、搜索历史）                                      |
| UI       | Radix UI + Tailwind CSS v4 + shadcn/ui、lucide-react、sonner（toast）     |
| 表单     | React Hook Form v7 + Zod v4                                               |
| 请求     | Axios（统一响应解包、401 处理与错误 toast）                               |
| 二维码   | qrcode.react（下载页扫码安装）                                            |
| 字体     | Space Grotesk Variable + Noto Sans SC Variable（自托管，可切换）          |
| 规范     | ESLint + Prettier + husky + Conventional Commits                          |

## API 类型生成

接口类型来自后端 OpenAPI 文档，**不手写**：

```bash
# 在 Qnya（后端）仓库先导出 openapi.json
pnpm openapi:export

# 在本仓库生成 wire 类型
pnpm gen:api   # ../Qnya/openapi.json → src/apis/api-types.gen.ts
```

`src/apis/openapi.ts` 提供 `ApiResult` / `ApiQuery` 等工具类型，各接口模块（`anime.ts`、`play.ts` 等）基于 wire 类型封装请求。

## 项目结构

```
src/
├── apis/            # 接口定义（类型源自 openapi.json 生成文件）
├── components/
│   ├── custom/      # 业务组件（auth 守卫、anime-card、player、play-shell、sidebar、header、open-in-app）
│   └── ui/          # shadcn/ui 基础组件
├── hooks/           # usePagedList / useInfiniteScroll、认证初始化、退出登录等
├── lib/             # 请求封装、设置、分享、深链、封面与格式化工具
├── pages/           # 页面（home/bangumi/hot/search/topic/anime/watch-room/mine/settings/download/login）
├── store/           # Zustand（auth、搜索历史）
├── style/           # Tailwind v4 主题变量与全局样式
└── routes.tsx       # 路由配置（懒加载 + 嵌套布局 + 权限守卫）
```

## 开发

需要 Node 22+ 与 pnpm（`corepack enable`）。开发服务器把 `/api` 与 `/socket.io`（放映室实时通道）都代理到 `127.0.0.1:3000`。

```bash
# 1. 配置 hosts（配合后端 Cookie domain）
echo "127.0.0.1 localhost.qnya.cn" | sudo tee -a /etc/hosts

# 2. 安装依赖
pnpm install

# 3. 启动开发服务器（http://localhost.qnya.cn:5000）
pnpm dev

# 构建
pnpm build

# 打包体积分析
pnpm analyze

# 代码检查
pnpm lint
```

提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/) 规范，提交时自动执行 lint-staged。

### 移动端「App 内打开」

Android 手机上网页底部会出现一枚常驻胶囊，点了用 `intent://` 拉起 App，没装则落到下载页。
它依赖两样东西，都在本仓库内：

- `src/lib/app-link.ts` 的 `APP_PACKAGE`：与 Qnya-Mobile 的 `applicationId` 保持一致；
- `public/.well-known/assetlinks.json`：App Links 校验文件，含包名与签名指纹。

改包名或换签名时两处一起改。校验文件的写法与证书指纹的取法见
[Qnya-Mobile](https://github.com/hzh11012/Qnya-Mobile) 的 README「App Links 校验文件」一节。

## 发布

推 `v*` tag 触发 `.github/workflows/release.yml`，构建后把 `dist/` 打成 `dist.zip` 挂到 Release：

```bash
git tag v1.2.3 && git push origin v1.2.3
```

服务端镜像直接下载这个产物（`Qnya/Dockerfile` 里取 `releases/latest/download/dist.zip`，
可用 `FRONTEND_VERSION` 指定版本），所以前端发版只需要打 tag，不必单独构建镜像。
PR / master push 由 `ci.yml` 跑 `pnpm lint` + `pnpm build`。

## 相关仓库

- [Qnya](https://github.com/hzh11012/Qnya) — 核心 API 服务
- [Qnya-Backend](https://github.com/hzh11012/Qnya-Backend) — 管理后台
