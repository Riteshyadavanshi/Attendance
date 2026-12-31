'use client';

import Link from 'next/link';

import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Card, CardContent } from '@/components/ui/card';

export function AuthFrame({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-background">
      <div className="bg-sidebar px-5 pt-10 pb-16 text-sidebar-foreground">
        <div className="mx-auto flex w-full max-w-md items-center justify-between">
          <Link href="/login" className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-bold text-sidebar-primary-foreground">
              EP
            </span>
            <span>
              <span className="block font-bold">Employee Portal</span>
              <span className="block text-xs text-sidebar-foreground/70">Attendance and training</span>
            </span>
          </Link>
          <ThemeToggle compact />
        </div>
      </div>
      <main className="mx-auto -mt-10 flex w-full max-w-md flex-col gap-5 px-4 pb-10">
        <Card className="shadow-lg">
          <CardContent className="flex flex-col gap-5 pt-2">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            </div>
            {children}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
