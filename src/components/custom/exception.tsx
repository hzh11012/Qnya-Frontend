import { cn } from '@/lib/utils';
import NotFound from '@/assets/not-found.png';
import Ban from '@/assets/ban.png';
import Error from '@/assets/error.png';
import Offline from '@/assets/offline.png';
import Empty from '@/assets/empty.png';
import Loading from '@/assets/loading.png';

interface ExceptionProps {
  type?: 'not-found' | 'ban' | 'error' | 'offline' | 'empty' | 'loading';
  className?: string;
}

const Exception: React.FC<ExceptionProps> = ({
  type = 'not-found',
  className
}) => {
  const states: Record<
    NonNullable<ExceptionProps['type']>,
    { src: string; alt: string }
  > = {
    'not-found': { src: NotFound, alt: '页面不存在' },
    ban: { src: Ban, alt: '无权访问' },
    error: { src: Error, alt: '加载出错' },
    offline: { src: Offline, alt: '网络已断开' },
    empty: { src: Empty, alt: '暂无内容' },
    loading: { src: Loading, alt: '加载中' }
  };
  const state = states[type];

  return (
    <div className={cn('size-full flex items-center justify-center')}>
      <img
        src={state.src}
        alt={state.alt}
        draggable={false}
        className={cn(
          'w-full h-60 md:h-75 object-contain select-none pointer-events-none',
          className
        )}
      />
    </div>
  );
};

Exception.displayName = 'Exception';

export default Exception;
