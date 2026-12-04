import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Check, Copy, Loader2, Play, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  buildIntentUrl,
  detectInAppBrowser,
  downloadUrl,
  isAndroid,
  shouldSkip,
  type InAppBrowser
} from '@/lib/app-link';

/**
 * 不展示的页面：
 * - 登录流程、下载页本身；
 * - 播放页与放映室（/anime/、/watch-room/ 带斜杠，只排详情页不排列表页）：
 *   全屏播放时底部中央正压着进度条，胶囊会挡操作。
 */
const HIDE_ON = ['/login', '/download', '/anime/', '/watch-room/'];

/** 点「打开」后等多久还没切到 App，就认定唤不起来，直接送去下载页 */
const FALLBACK_DELAY = 2500;

/**
 * 「App 内打开」常驻胶囊（仅移动端 Android）。
 *
 * 固定在底部 tab 栏上方居中的小胶囊，不跟随内容滚动 —— 与 B 站网页端一致，
 * 无论滚到哪儿都留一个入口。点了才真的去唤起，不打扰阅读。
 *
 * - 外部浏览器：走 intent:// 唤起，未安装由 browser_fallback_url 落到下载页；
 *   浏览器不认 intent:// 时另有一道 2.5 秒兜底，同样直接去下载页；
 * - 微信 / QQ 内置浏览器：这两种协议都被拦，只弹「在浏览器打开」的引导；
 * - iOS 还没有安装包，不展示，免得点了只能去下载页空转。
 */
const OpenInApp = () => {
  const location = useLocation();
  /**
   * 关掉只在本次浏览内生效：不写 localStorage，刷新页面 / 换个标签就回来。
   * 胶囊本身就是「常驻入口」，一旦记到本地就等于永久放弃入口 —— 用户既没有
   * 地方重新打开，也没法自己找回。
   */
  const [hidden, setHidden] = useState(false);
  const [guide, setGuide] = useState<InAppBrowser | null>(null);
  /** 唤起中的短暂态：给 2.5 秒等待一个反馈，也避免连点重复跳转 */
  const [opening, setOpening] = useState(false);

  const inApp = detectInAppBrowser();
  // 派生出来而不是 effect + setState：少一轮渲染，也不会闪一下再消失
  const visible =
    !hidden &&
    isAndroid() &&
    !shouldSkip() &&
    !HIDE_ON.some(path => location.pathname.startsWith(path));

  const dismiss = useCallback(() => {
    setHidden(true);
    setGuide(null);
  }, []);

  const open = useCallback(() => {
    // 微信 / QQ 内置浏览器拦掉一切唤起协议，点了只会静默失败，改弹操作引导
    if (inApp) {
      setGuide(inApp);
      return;
    }
    if (opening) return;
    setOpening(true);

    /**
     * 唤起成功时页面会切到后台，visibilityState 变 hidden；
     * 一直是 visible 就说明这台机器要么没装 App，要么浏览器不认 intent://、
     * 连 browser_fallback_url 都没走。两种情况都直接送去下载页。
     */
    let left = false;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') left = true;
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.location.href = buildIntentUrl();
    window.setTimeout(() => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (!left && document.visibilityState === 'visible') {
        window.location.href = downloadUrl('app_intent_timeout');
        return;
      }
      setOpening(false);
    }, FALLBACK_DELAY);
  }, [inApp, opening]);

  if (!visible) return null;

  return (
    <>
      {/* 底部 tab 栏（4.25rem）之上再留 0.85rem；pointer-events-none 让两侧空白可穿透 */}
      <div className='pointer-events-none fixed inset-x-0 bottom-[5.1rem] z-20 flex justify-center md:hidden'>
        <div className='pointer-events-auto flex animate-fade-up items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-black/25'>
          <button
            type='button'
            className='flex cursor-pointer items-center gap-1.5 py-1.5 pl-2 pr-1'
            onClick={open}
          >
            <span className='flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-foreground'>
              {opening ? (
                <Loader2
                  size={11}
                  className='animate-spin text-primary'
                />
              ) : (
                <Play
                  size={11}
                  className='translate-x-px fill-primary text-primary'
                />
              )}
            </span>
            <span className='text-[13px] font-medium whitespace-nowrap'>
              {opening ? '正在打开…' : 'App 内打开'}
            </span>
          </button>
          <span className='h-4 w-px shrink-0 bg-primary-foreground/25' />
          <button
            type='button'
            aria-label='关闭提示'
            className='cursor-pointer py-1.5 pl-1 pr-2'
            onClick={dismiss}
          >
            <X
              size={13}
              className='opacity-70'
            />
          </button>
        </div>
      </div>
      {guide && (
        <OpenGuide
          browser={guide}
          onClose={() => setGuide(null)}
        />
      )}
    </>
  );
};

/** 微信 / QQ 内置浏览器的引导：只能教用户点菜单，再给复制链接兜底 */
const OpenGuide: React.FC<{
  browser: InAppBrowser;
  onClose: () => void;
}> = ({ browser, onClose }) => {
  const [copied, setCopied] = useState(false);

  // Esc 关闭：弹层挡住整页，键盘用户不该只能点「知道了」
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success('链接已复制');
    } catch {
      toast.error('复制失败，请长按地址栏手动复制');
    }
  };

  return (
    <div
      className='fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4'
      onClick={onClose}
    >
      <div
        role='dialog'
        aria-modal='true'
        aria-label={`在浏览器中打开（${browser === 'wechat' ? '微信' : 'QQ'} 内置浏览器）`}
        className='w-full max-w-md rounded-2xl bg-card p-5'
        onClick={event => event.stopPropagation()}
      >
        <div className='text-base font-medium'>请在浏览器中打开</div>
        <p className='mt-1.5 text-sm text-muted-foreground'>
          {browser === 'wechat' ? '微信' : 'QQ'}
          内置浏览器不支持直接打开 App，按下面两步操作即可。
        </p>
        <ol className='mt-4 space-y-2.5'>
          {['点右上角 ··· 打开菜单', '选择「在浏览器打开」'].map(
            (text, index) => (
              <li
                key={text}
                className='flex items-center gap-2.5 text-sm'
              >
                <span className='flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary'>
                  {index + 1}
                </span>
                {text}
              </li>
            )
          )}
        </ol>
        <p className='mt-3 text-xs text-muted-foreground'>
          菜单里没有这一项时，用下面的按钮复制链接，粘贴到浏览器打开。
        </p>
        <div className='mt-4 flex gap-2'>
          <Button
            variant='outline'
            className='flex-1'
            onClick={copy}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            复制链接
          </Button>
          <Button
            className='flex-1'
            onClick={onClose}
          >
            知道了
          </Button>
        </div>
      </div>
    </div>
  );
};

export default OpenInApp;
