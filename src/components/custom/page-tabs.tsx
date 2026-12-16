import * as React from 'react';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

/**
 * 页面级 tab 条（「我的」的追番/历史、卡包的卡包/图鉴）。
 *
 * 这两处曾经各写一套：一边 `min-h-12.5` + 通栏 `border-b`，另一边留着 TabsList
 * 默认的 `h-9` 与 `w-fit`，于是高度 50 vs 36、分隔线通栏 vs 只到最后一个 tab。
 * 统一收在这里，页面只传 value，不再各自写宽度和内衬。
 */
const PAGE_TABS_LIST =
  'w-full min-h-12.5 justify-start gap-6 border-b border-border dark:border-border/60';

/** 固定 72px 宽，下划线两侧各让 28px（16px 短横）；四字与两字标签都居中不飘 */
const PAGE_TAB = 'w-18 flex-none text-base after:inset-x-7';

const PageTabsList: React.FC<React.ComponentProps<typeof TabsList>> = ({
  className,
  ...props
}) => (
  <TabsList
    className={cn(PAGE_TABS_LIST, className)}
    {...props}
  />
);

const PageTab: React.FC<React.ComponentProps<typeof TabsTrigger>> = ({
  className,
  ...props
}) => (
  <TabsTrigger
    className={cn(PAGE_TAB, className)}
    {...props}
  />
);

export { PageTab, PageTabsList };
