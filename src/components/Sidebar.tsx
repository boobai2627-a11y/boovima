import {
  ArrowRight,
  ChevronRight,
  Heart,
  History,
  MessageSquareText,
  Navigation,
  Settings,
  User,
} from 'lucide-react';
import type { AuthUser } from '../services/locationSharing';

export type SidebarNavSection = 'find' | 'chat' | 'saved' | 'history' | 'settings';

interface SidebarProps {
  activeSection: SidebarNavSection;
  favoritesCount: number;
  authUser: AuthUser | null;
  onSelectSection: (section: SidebarNavSection) => void;
  onDiscoverNow: () => void;
  onOpenAccount: () => void;
}

export function Sidebar({
  activeSection,
  favoritesCount,
  authUser,
  onSelectSection,
  onDiscoverNow,
  onOpenAccount,
}: SidebarProps) {
  const navItems: Array<{
    id: SidebarNavSection;
    label: string;
    icon: typeof Navigation;
    badge?: string;
    count?: number;
  }> = [
    { id: 'find', label: 'Find Near Me', icon: Navigation },
    { id: 'chat', label: 'Ask NearMe', icon: MessageSquareText, badge: 'AI' },
    {
      id: 'saved',
      label: 'Saved Places',
      icon: Heart,
      count: favoritesCount > 0 ? favoritesCount : undefined,
    },
    { id: 'history', label: 'History', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const userInitial = authUser?.name?.trim()?.[0]?.toUpperCase() || null;

  return (
    <aside
      aria-label="Primary navigation"
      className="flex h-full w-[236px] shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white/85 px-3.5 py-4 backdrop-blur-xl dark:border-[#32CD32]/20 dark:bg-[#0B0B0C]/95"
    >
      {/* Top: Brand + Nav */}
      <div className="space-y-6">
        {/* Brand */}
        <div className="px-0.5">
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-black px-2.5 py-2 shadow-sm dark:border-zinc-800/80">
            <img
              src="/nearme-logo.png"
              alt="NearMe AI Assistant"
              className="mx-auto h-[72px] w-full object-contain"
            />
          </div>
          <h1 className="sr-only">NearMe AI Assistant</h1>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-1.5" aria-label="Workspace sections">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group flex w-full items-center justify-between rounded-full px-3.5 py-2.5 text-[13px] font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-[#32CD32]/45 ${
                  isActive
                    ? 'border border-[#32CD32] bg-[#32CD32] text-[#0B0B0C] shadow-[0_0_24px_rgba(50,205,50,0.35)]'
                    : 'border border-transparent font-medium text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-zinc-300 dark:hover:border-[#32CD32]/25 dark:hover:bg-white/[0.04] dark:hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 transition ${
                      isActive
                        ? 'text-[#0B0B0C]'
                        : 'text-slate-400 group-hover:text-slate-700 dark:text-zinc-400 dark:group-hover:text-[#32CD32]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>

                {item.badge && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wider ${
                      isActive
                        ? 'bg-[#0B0B0C] text-[#32CD32]'
                        : 'border border-[#32CD32]/40 bg-[#32CD32] text-[#0B0B0C]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
                {item.count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      isActive
                        ? 'bg-[#0B0B0C]/15 text-[#0B0B0C]'
                        : 'bg-slate-200/80 text-slate-700 dark:bg-[#32CD32]/20 dark:text-[#32CD32]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom: Explore Promo Card + Account Profile */}
      <div className="space-y-3 pt-4">
        <div className="relative overflow-hidden rounded-2xl border border-[#32CD32]/25 bg-gradient-to-b from-emerald-50 to-white p-3.5 text-center shadow-sm dark:border-[#32CD32]/25 dark:bg-gradient-to-b dark:from-[#141619] dark:to-[#0B0B0C]">
          {/* Vector Landmark Silhouette */}
          <div className="mx-auto mb-2.5 flex h-16 w-24 items-center justify-center rounded-xl bg-gradient-to-b from-[#32CD32]/15 to-transparent">
            <svg
              viewBox="0 0 96 64"
              className="h-14 w-20 text-emerald-600 dark:text-[#32CD32]"
              fill="none"
              aria-hidden="true"
            >
              <ellipse
                cx="48"
                cy="54"
                rx="34"
                ry="6"
                fill="currentColor"
                fillOpacity="0.16"
              />
              <path
                d="M28 50V32h40v18M34 32v-8h28v8M42 24v-6h12v6M48 10l5 8H43l5-8Z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M36 50v-9a4 4 0 0 1 8 0v9M52 50v-9a4 4 0 0 1 8 0v9"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <circle cx="20" cy="24" r="1.8" fill="currentColor" fillOpacity="0.6" />
              <circle cx="76" cy="20" r="1.5" fill="currentColor" fillOpacity="0.5" />
            </svg>
          </div>

          <p className="text-xs font-semibold leading-snug text-slate-800 dark:text-slate-100">
            Explore Your City
            <br />
            Like Never Before
          </p>

          <button
            type="button"
            onClick={onDiscoverNow}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#32CD32] px-3 py-2 text-xs font-bold text-[#0B0B0C] shadow-[0_0_18px_rgba(50,205,50,0.4)] transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-[#32CD32]"
          >
            <span>Discover Now</span>
            <ArrowRight className="h-3.5 w-3.5 stroke-[2.5]" />
          </button>
        </div>

        {/* User Profile / Account Card */}
        <button
          type="button"
          onClick={onOpenAccount}
          className="flex w-full items-center justify-between gap-2.5 rounded-xl border border-slate-200/90 bg-slate-50/90 px-3 py-2.5 text-left transition hover:border-[#32CD32]/50 hover:bg-white focus:outline-none focus:ring-2 focus:ring-[#32CD32]/40 dark:border-[#32CD32]/20 dark:bg-[#141518] dark:hover:border-[#32CD32]/55 dark:hover:bg-[#191b1f]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#32CD32]/40 bg-[#32CD32]/15 text-xs font-bold text-emerald-700 dark:text-[#32CD32]">
              {userInitial ?? <User className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {authUser ? authUser.name : 'Sign In'}
              </div>
              <div className="truncate text-[10.5px] text-slate-500 dark:text-zinc-400">
                {authUser ? 'Synced Account' : 'Guest • Sync places'}
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 dark:text-[#32CD32]" />
        </button>
      </div>
    </aside>
  );
}
