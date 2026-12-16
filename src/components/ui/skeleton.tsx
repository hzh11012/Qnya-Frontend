import { cn } from '@/lib/utils';

function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      // bg-accent 在主题里没有对应 --color-accent（Tailwind v4 不生成该类），
      // 骨架一直是全透明等于没有加载反馈；改用 border 充当灰底，亮暗都可辨
      className={cn('bg-border/70 animate-pulse rounded-md', className)}
      {...props}
    />
  );
}

export { Skeleton };
