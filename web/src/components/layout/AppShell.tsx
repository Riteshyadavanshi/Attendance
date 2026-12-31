'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Calendar,
  ClipboardCheck,
  Clock,
  GraduationCap,
  Home,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  School,
  User,
  Users,
} from 'lucide-react';
import { useState } from 'react';

import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';

type NavItem = { href: string; label: string; icon: React.ComponentType<{ className?: string }> };

const EMPLOYEE_TABS: NavItem[] = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/training', label: 'Courses', icon: GraduationCap },
  { href: '/training/mine', label: 'Picked', icon: ClipboardCheck },
  { href: '/attendance', label: 'History', icon: Calendar },
  { href: '/profile', label: 'Me', icon: User },
];

const HR_TABS: NavItem[] = [
  { href: '/hr', label: 'Home', icon: Home },
  { href: '/hr/training/selections', label: 'Trainings', icon: ClipboardCheck },
  { href: '/hr/employees', label: 'People', icon: Users },
  { href: '/more', label: 'More', icon: Menu },
];

const EMPLOYEE_SIDE: NavItem[] = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/training', label: 'Choose a course', icon: GraduationCap },
  { href: '/training/mine', label: 'My courses', icon: ClipboardCheck },
  { href: '/attendance', label: 'Attendance', icon: Calendar },
  { href: '/profile', label: 'Profile', icon: User },
];

const HR_SIDE: NavItem[] = [
  { href: '/hr', label: 'Home', icon: BarChart3 },
  { href: '/hr/training/selections', label: 'Employee trainings', icon: ClipboardCheck },
  { href: '/hr/training', label: 'Course list', icon: GraduationCap },
  { href: '/hr/training/reports', label: 'Training reports', icon: BarChart3 },
  { href: '/hr/training/feedback', label: 'Read feedback', icon: MessageSquare },
  { href: '/hr/feedback', label: 'Feedback forms', icon: School },
  { href: '/hr/employees', label: 'People', icon: Users },
  { href: '/hr/work-hours', label: 'Work hours', icon: Clock },
  { href: '/hr/geofence', label: 'Offices', icon: MapPin },
  { href: '/attendance', label: 'My attendance', icon: Calendar },
  { href: '/profile', label: 'Profile', icon: User },
];

function isActive(pathname: string, href: string) {
  if (href === '/' || href === '/hr' || href === '/training' || href === '/hr/training') {
    return pathname === href;
  }
  if (href === '/training/mine') {
    return pathname === '/training/mine' || pathname.startsWith('/training/mine/');
  }
  if (href === '/more') {
    return (
      pathname === '/more' ||
      (pathname.startsWith('/hr/training') && !pathname.startsWith('/hr/training/selections')) ||
      pathname.startsWith('/hr/feedback') ||
      pathname.startsWith('/hr/work-hours') ||
      pathname.startsWith('/hr/geofence') ||
      pathname.startsWith('/hr/late')
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function SideNav({ items, pathname }: { items: NavItem[]; pathname: string }) {
  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition',
              active
                ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground',
            )}
          >
            <Icon className="size-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const isHr = useAuthStore((s) => s.isHr);
  const hr = isHr();
  const tabs = hr ? HR_TABS : EMPLOYEE_TABS;
  const side = hr ? HR_SIDE : EMPLOYEE_SIDE;
  const [menuOpen, setMenuOpen] = useState(false);

  const signOut = () => {
    logout();
    window.location.href = '/login';
  };

  return (
    <div className="min-h-dvh bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-sidebar px-4 py-5 text-sidebar-foreground md:flex">
        <Link href={hr ? '/hr' : '/'} className="mb-6 flex items-center gap-3 px-2">
          <span className="flex size-10 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-bold text-sidebar-primary-foreground">
            EP
          </span>
          <span className="min-w-0">
            <span className="block truncate font-bold">Employee Portal</span>
            <span className="block truncate text-xs text-sidebar-foreground/70">{user?.email}</span>
          </span>
        </Link>
        <div className="flex-1 overflow-y-auto">
          <SideNav items={side} pathname={pathname} />
        </div>
        <div className="mt-4 flex flex-col gap-2">
          <ThemeToggle className="w-full" />
          <Button variant="ghost" className="justify-start text-sidebar-foreground" onClick={signOut}>
            <LogOut data-icon="inline-start" />
            Sign out
          </Button>
        </div>
      </aside>

      <div className="md:pl-64">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border/70 bg-background/90 px-4 py-3 backdrop-blur md:px-8">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{user?.full_name ?? user?.email ?? 'Portal'}</p>
            <p className="truncate text-xs text-muted-foreground">{hr ? 'HR workspace' : 'Today’s next step is on Home'}</p>
          </div>
          <div className="md:hidden">
            <ThemeToggle compact />
          </div>
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setMenuOpen(true)} aria-label="Open menu">
            <Menu />
          </Button>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 pt-4 pb-36 md:px-8 md:pb-10">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur md:hidden">
        <div className={cn('grid gap-1', tabs.length === 5 ? 'grid-cols-5' : 'grid-cols-4')}>
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex flex-col items-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold',
                  active ? 'bg-primary/10 text-primary' : 'text-muted-foreground',
                )}
              >
                <Icon className="size-5" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" className="w-80">
          <SheetHeader>
            <SheetTitle>Menu</SheetTitle>
          </SheetHeader>
          <div className="mt-4 flex flex-col gap-1 px-2">
            {side.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-semibold hover:bg-muted"
                >
                  <Icon className="size-4" />
                  {item.label}
                </Link>
              );
            })}
            <Button variant="outline" className="mt-4" onClick={signOut}>
              Sign out
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
