import { cn } from '@/lib/utils';
import Favicon from '@/assets/favicon.png';
import LogoSvg from '@/assets/logo.png';
import LoginLogo from '@/assets/login-logo.png';

interface LogoProps {
  type: 'favicon' | 'logo' | 'login';
  className?: string;
}

const Logo: React.FC<LogoProps> = ({ type, className }) => {
  return (
    <>
      {type === 'favicon' && (
        <img
          draggable='false'
          src={Favicon}
          className={cn('size-13 select-none pointer-events-none', className)}
          alt='favicon'
        />
      )}
      {type === 'logo' && (
        <img
          draggable='false'
          src={LogoSvg}
          className={cn('select-none pointer-events-none', className)}
          alt='logo'
        />
      )}
      {type === 'login' && (
        <img
          draggable='false'
          src={LoginLogo}
          className={cn('select-none pointer-events-none', className)}
          alt='login logo'
        />
      )}
    </>
  );
};

export default Logo;
