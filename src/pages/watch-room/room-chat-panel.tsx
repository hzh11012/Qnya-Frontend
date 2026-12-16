import React, { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Socket } from 'socket.io-client';
import { getRoomMessages, type WatchRoomMessage } from '@/apis/watch-room';
import { emitAck, ROOM_EVENT } from '@/apis/watch-room-socket';
import RoomChat from './room-chat';
import type { RoomMessageStore } from './room-message-store';

interface RoomChatPanelProps {
  roomId: string;
  socket: Socket;
  /** 房间页持有的实时消息存储（与 socket 订阅分开，面板卸载也不丢消息） */
  messages: RoomMessageStore;
  currentUserId?: string;
  /** 不在房间成员列表中（已被移出等）：只读，不能发言 */
  disabled?: boolean;
}

/**
 * 聊天面板：历史分页 + 实时消息 + 发送。
 * 实时消息只订阅外部存储，兄弟组件（播放器 / 选集）不会跟着重绘。
 */
const RoomChatPanel: React.FC<RoomChatPanelProps> = ({
  roomId,
  socket,
  messages: store,
  currentUserId,
  disabled
}) => {
  const realtimeMessages = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot
  );

  // 面板只在加入房间后渲染，不必再等 state 落地
  const historyQuery = useInfiniteQuery({
    queryKey: ['watch-room-messages', roomId],
    queryFn: ({ pageParam }) =>
      getRoomMessages(roomId, { page: pageParam, pageSize: 30 }),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) => {
      const fetched = allPages.reduce((sum, p) => sum + p.items.length, 0);
      return fetched < lastPage.total && lastPage.items.length > 0
        ? allPages.length + 1
        : undefined;
    },
    enabled: !!roomId
  });

  /** 历史（倒序分页）+ 实时流，按 messageId 去重后按时间正序合并 */
  const merged = useMemo(() => {
    const seen = new Set<string>();
    const all: { message: WatchRoomMessage; at: number }[] = [];
    const push = (message: WatchRoomMessage) => {
      if (seen.has(message.messageId)) return;
      seen.add(message.messageId);
      all.push({ message, at: new Date(message.createdAt).getTime() });
    };
    // 历史每页按时间倒序返回，逐页翻回正序
    for (const page of historyQuery.data?.pages ?? []) {
      for (let i = page.items.length - 1; i >= 0; i -= 1) push(page.items[i]);
    }
    for (const message of realtimeMessages) push(message);
    // 时间戳仅在入列时解析一次，排序只比数字（不在比较器里反复 new Date）
    all.sort((a, b) => a.at - b.at);
    return all.map(item => item.message);
  }, [historyQuery.data, realtimeMessages]);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = historyQuery;
  const handleLoadMore = useCallback(() => {
    // 加载更早的消息按钮可能被连点：与 usePagedList 一样在触发前防重入
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const handleSend = useCallback(
    (content: string) => {
      void emitAck(socket, ROOM_EVENT.chat, { roomId, content }).then(
        result => {
          if (!result.success) {
            toast.error(result.error?.message ?? '发送失败');
          }
        }
      );
    },
    [roomId, socket]
  );

  return (
    <RoomChat
      messages={merged}
      disabled={disabled}
      currentUserId={currentUserId}
      onSend={handleSend}
      onLoadMore={handleLoadMore}
      hasMore={hasNextPage}
      loadingMore={isFetchingNextPage}
    />
  );
};

export default RoomChatPanel;
