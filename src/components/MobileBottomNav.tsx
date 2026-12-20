import React from 'react';
import { BarChart3, Calculator, LineChart, Sprout } from 'lucide-react';

export type MobileTabId = 'chart' | 'crops' | 'analytics' | 'calculator';

interface MobileBottomNavProps {
  activeTab: MobileTabId;
  onChange: (tab: MobileTabId) => void;
  selectedCount: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onChange,
  selectedCount,
}) => {
  const items: {
    id: MobileTabId;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    {
      id: 'chart',
      label: 'Графік',
      icon: <LineChart className="h-[18px] w-[18px]" strokeWidth={1.9} />,
    },
    {
      id: 'crops',
      label: 'Культури',
      icon: <Sprout className="h-[18px] w-[18px]" strokeWidth={1.9} />,
      badge: selectedCount,
    },
    {
      id: 'analytics',
      label: 'Аналітика',
      icon: <BarChart3 className="h-[18px] w-[18px]" strokeWidth={1.9} />,
    },
    {
      id: 'calculator',
      label: 'Калькулятор',
      icon: <Calculator className="h-[18px] w-[18px]" strokeWidth={1.9} />,
    },
  ];

  const activeIndex = Math.max(0, items.findIndex((i) => i.id === activeTab));

  return (
    <nav
      aria-label="Мобільна навігація"
      data-testid="mobile-bottom-nav"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-strong)] backdrop-blur-md lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="landscape-nav-bar relative grid h-14 grid-cols-4">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 h-[2.5px] w-1/4 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ transform: `translate3d(${activeIndex * 100}%, 0, 0)` }}
        >
          <span className="mx-auto block h-full w-9 rounded-full bg-[var(--accent-primary)]" />
        </span>
        {items.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`mobile-nav-${item.id}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onChange(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 active:scale-95 ${
                active ? 'text-[var(--accent-primary)]' : 'text-[var(--ink-secondary)]'
              }`}
            >
              <span className="relative">
                {item.icon}
                {item.badge !== undefined && (
                  <span
                    className={`absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono-num text-[10px] font-bold transition-colors ${
                      active
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-solid-contrast)]'
                        : 'bg-[var(--bg-recess)] text-[var(--ink-primary)]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </span>
              <span className="text-[11px] font-bold leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
