import React, { useState } from 'react';
import { cn } from '@/lib/utils';
import FailAvatar from '@/components/custom/fail-avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { useSettings } from '@/lib/settings';
import { useAuthStore } from '@/store/auth';

interface CoverImageProps {
  src?: string | null;
  className?: string;
  /** 仅在图片成功渲染时应用（如 hover 缩放类），失败兜底的 SVG 不响应 hover 效果 */
  imageClassName?: string;
  /** 该封面属于里番：隐私模式（设置里的「隐私模式」）开着时打码 */
  adult?: boolean;
}

/**
 * 封面图：加载失败或无图时兜底 base64 占位图；加载完成前隐藏避免裂图闪现。
 * 尺寸类（w-*、aspect-*、flex-none 等）只挂在 wrapper 上，内部元素统一
 * absolute inset-0 填充——避免 size-full 与 w-* 同时出现导致宽度随 CSS
 * 生成顺序漂移（曾引发图片未加载时侧栏文字被挤成竖排的闪烁）
 *
 * 里番封面（`adult`）在隐私模式下模糊：放大 + blur 让边缘不发虚，
 * 只剩一层色块，公共场合扫一眼看不出内容。
 */
const CoverImage: React.FC<CoverImageProps> = ({
  src,
  className,
  imageClassName,
  adult = false
}) => {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const { blurAdultCover } = useSettings();
  // 只有高级会员/管理员看得到里番，其他人开了这个开关也没有可糊的内容
  const role = useAuthStore(state => state.user?.role);
  // 登录态还没初始化时按「有权限」处理：宁可先糊着，也不要首页先亮一下
  // 里番封面再变模糊（普通账号根本看不到里番，多糊一下没有副作用）
  const privileged = !role || role === 'admin' || role === 'premium';
  const blurred = adult && blurAdultCover && privileged;

  if (!src || failed) {
    return (
      <div className={cn('relative overflow-hidden', className)}>
        <FailAvatar className='absolute inset-0' />
      </div>
    );
  }

  return (
    <div className={cn('relative overflow-hidden', className)}>
      {/* 加载中占位：骨架屏脉冲，图片在上层淡入盖住 */}
      {!loaded && <Skeleton className='absolute inset-0' />}
      <img
        src={src}
        alt=''
        loading='lazy'
        draggable={false}
        onError={() => setFailed(true)}
        onLoad={() => setLoaded(true)}
        className={cn(
          'absolute inset-0 size-full object-cover transition-opacity duration-200',
          loaded ? 'opacity-100' : 'opacity-0',
          blurred && 'blur-xl scale-110',
          imageClassName
        )}
      />
    </div>
  );
};

export default CoverImage;
