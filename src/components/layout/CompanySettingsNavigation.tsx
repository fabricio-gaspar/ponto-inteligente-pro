import { Link, useLocation } from 'react-router-dom';
import { companySettings } from './settingsDestinations';
import { cn } from '@/lib/utils';

export function CompanySettingsNavigation() {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Abas de configurações" className="mb-6 overflow-x-auto border-b">
      <div className="flex min-w-max gap-1">
        {companySettings.map(({ title, href }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return <Link key={href} to={href} aria-current={active ? 'page' : undefined}
            className={cn('border-b-2 px-3 py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
              active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {title}
          </Link>;
        })}
      </div>
    </nav>
  );
}
