/**
 * 「用 App 打开」的 UA 判定与链接构造（纯函数，不依赖 React）。
 *
 * Android 靠 App Links + intent:// 配合：装了 App 系统直接接管；未安装由
 * S.browser_fallback_url 落到下载页。微信 / QQ 内置浏览器两种协议都不认，
 * 只能引导用户去外部浏览器。
 *
 * 域名运行时取 `location.hostname`，换域名（测试、预览、灰度）不用改代码；
 * 包名与 Qnya-Mobile 的 applicationId、`/.well-known/assetlinks.json` 保持一致，
 * 改包名时三处一起改。
 */

/** 与 Qnya-Mobile 的 android/app/build.gradle.kts applicationId 一致 */
const APP_PACKAGE = 'cn.qnya.app';

export const isAndroid = (ua = navigator.userAgent) => /Android/i.test(ua);

/** iOS 暂时没有安装包，提示「用 App 打开」只会把人送进下载页，干脆不展示 */
export const isIOS = (ua = navigator.userAgent) => /iPhone|iPad|iPod/i.test(ua);

export type InAppBrowser = 'wechat' | 'qq';

/** 微信 / QQ 内置浏览器：不认 App Links，也不认 intent:// */
export const detectInAppBrowser = (
  ua = navigator.userAgent
): InAppBrowser | null => {
  if (/MicroMessenger/i.test(ua)) return 'wechat';
  // QQ 内置浏览器同时带 MQQBrowser 与 " QQ/8.x"；QQ 浏览器独立版没有后者
  if (/MQQBrowser/i.test(ua) && / QQ\/[\d.]+/.test(ua)) return 'qq';
  return null;
};

/** 已从主屏启动（PWA）或在 App 自己的 WebView 里，都不该再提示「用 App 打开」 */
export const shouldSkip = () => {
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  if ((navigator as Navigator & { standalone?: boolean }).standalone) {
    return true;
  }
  return /QnyaApp/i.test(navigator.userAgent);
};

export const downloadUrl = (from: string) =>
  `${window.location.origin}/download?from=${from}`;

/**
 * intent:// 兜底地址。
 *
 * 为什么不用普通 https 链接：当前就在这个 https 地址上，再跳一次不会触发
 * App Links。scheme=https 保证命中的是已验证的 App Links（而不是另开浏览器），
 * package 防止被别的注册了同域名的 App 抢走；browser_fallback_url 在未安装
 * 时直接把浏览器送到下载页。
 */
export const buildIntentUrl = () => {
  const { hostname, pathname, search } = window.location;
  const fallback = encodeURIComponent(downloadUrl('app_intent'));
  return `intent://${hostname}${pathname}${search}#Intent;scheme=https;package=${APP_PACKAGE};S.browser_fallback_url=${fallback};end`;
};
