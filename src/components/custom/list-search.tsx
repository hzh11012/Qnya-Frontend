import React, { useRef } from 'react';
import { CircleXIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';

/** 列表搜索框（历史记录 / 卡片图鉴共用）：样式与顶部搜索框一致，
 * 无联想面板、不记搜索历史；回车才提交搜索，点 X 清空并立即提交空词。 */
const ListSearch: React.FC<{
  value: string;
  onChange: (value: string) => void;
  onSearch: (keyword: string) => void;
  placeholder: string;
  maxLength?: number;
}> = ({ value, onChange, onSearch, placeholder, maxLength = 50 }) => {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className='relative w-full'>
      <Input
        ref={inputRef}
        className={
          'h-9 bg-input border-transparent pr-7 pl-2.5 md:px-4 ' +
          'hover:bg-border focus-visible:bg-transparent!'
        }
        placeholder={placeholder}
        value={value}
        maxLength={maxLength}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onSearch(value);
          }
        }}
      />
      {/* 清空按钮（与顶部搜索框一致） */}
      {value && (
        <CircleXIcon
          className='absolute inset-e-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-foreground/40 transition-[color] duration-200 hover:text-muted-foreground'
          size={14}
          aria-label='清空输入'
          onClick={() => {
            onSearch('');
            inputRef.current?.focus();
          }}
        />
      )}
    </div>
  );
};

export default ListSearch;
