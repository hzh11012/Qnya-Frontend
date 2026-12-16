import { PackageIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';

/** 侧栏底部卡包入口（只留 icon，跳转 /cards 卡包与图鉴） */
const CardsEntry: React.FC<{ className?: string }> = ({ className }) => {
  const navigate = useNavigate();

  return (
    <div
      onClick={() => navigate('/cards')}
      title='卡包'
      className={cn(
        'cursor-pointer transition-colors text-button-foreground hover:text-primary select-none duration-200',
        className
      )}
    >
      <PackageIcon size={22} />
    </div>
  );
};

export default CardsEntry;
