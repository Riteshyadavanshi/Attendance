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
  MessageSquare,
  Plane,
  School,
  User,
  Users,
} from 'lucide-react';

import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Separator } from '@/components/ui/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { useAuthStore } from '@/stores/authStore';

type NavItem = { href: string; label: string; icon: React.ComponentType };

const EMPLOYEE_NAV: NavItem[] = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/training', label: 'Training', icon: GraduationCap },
  { href: '/training/mine', label: 'My trainings', icon: ClipboardCheck },
  { href: '/attendance', label: 'Attendance', icon: Calendar },
  { href: '/leave', label: 'Leave', icon: Plane },
  { href: '/feedback', label: 'Forms', icon: School },
  { href: '/profile', label: 'Profile', icon: User },
];

const HR_NAV: NavItem[] = [
  { href: '/hr', label: 'Dashboard', icon: BarChart3 },
  { href: '/hr/training/reports', label: 'Training reports', icon: BarChart3 },
  { href: '/hr/training', label: 'Training catalog', icon: GraduationCap },
  { href: '/hr/training/selections', label: 'Selections', icon: ClipboardCheck },
  { href: '/hr/training/feedback', label: 'Training feedback', icon: MessageSquare },
  { href: '/hr/employees', label: 'Employees', icon: Users },
  { href: '/hr/leave', label: 'Leave requests', icon: Plane },
  { href: '/hr/feedback', label: 'Feedback forms', icon: School },
  { href: '/hr/work-hours', label: 'Work hours', icon: Clock },
  { href: '/hr/geofence', label: 'Offices', icon: MapPin },
];

function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/';
  if (href === '/training') return pathname === '/training';
  if (href === '/hr') return pathname === '/hr';
  if (href === '/hr/training') return pathname === '/hr/training';
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavGroup({ label, items, pathname }: { label: string; items: NavItem[]; pathname: string }) {
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  render={<Link href={item.href} />}
                  isActive={isActive(pathname, item.href)}
                  tooltip={item.label}
                >
                  <Icon />
                  <span>{item.label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function AppSidebar() {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const isHr = useAuthStore((s) => s.isHr);
  const { state, isMobile } = useSidebar();
  const collapsed = state === 'collapsed' && !isMobile;
  const homeHref = isHr() ? '/hr' : '/';

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              tooltip={user?.email ? `Employee Portal · ${user.email}` : 'Employee Portal'}
              render={<Link href={homeHref} />}
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-[10px] font-semibold text-sidebar-primary-foreground">
                EP
              </span>
              <span className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="truncate font-semibold">Employee Portal</span>
                <span className="truncate text-xs text-sidebar-foreground/70">{user?.email}</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavGroup label="My work" items={EMPLOYEE_NAV} pathname={pathname} />
        {isHr() ? <NavGroup label="HR" items={HR_NAV} pathname={pathname} /> : null}
      </SidebarContent>
      <SidebarFooter>
        <ThemeToggle className="w-full" compact={collapsed} />
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Sign out"
              onClick={() => {
                logout();
                window.location.href = '/login';
              }}
            >
              <LogOut />
              <span>Sign out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur lg:px-8">
          <SidebarTrigger />
          <Separator orientation="vertical" className="h-4" />
          <p className="flex-1 truncate text-sm font-semibold">{user?.full_name ?? user?.email ?? 'Portal'}</p>
        </header>
        <div className="mx-auto w-full max-w-6xl px-4 py-6 lg:px-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
