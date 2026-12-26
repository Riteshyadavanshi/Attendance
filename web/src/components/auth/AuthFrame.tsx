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
    <div className="min-h-screen bg-background">
      <header className="flex items-center justify-between gap-4 border-b border-border bg-card px-4 py-3 sm:px-8">
        <Link href="/login" className="font-semibold text-foreground">
          Employee Portal
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-10">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <Card>
          <CardContent>{children}</CardContent>
        </Card>
      </main>
    </div>
  );
}
