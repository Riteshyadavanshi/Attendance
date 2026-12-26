'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useSyncExternalStore } from 'react';

import { IconTooltip } from '@/components/ui/icon-tooltip';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'dark', label: 'Dark', icon: Moon },
] as const;

const CYCLE = ['light', 'system', 'dark'] as const;

export function ThemeToggle({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  if (!mounted) {
    return <Skeleton className={cn(compact ? 'size-8' : 'h-8 w-28', className)} />;
  }

  const current = OPTIONS.find((option) => option.value === (theme ?? 'system')) ?? OPTIONS[1];
  const CurrentIcon = current.icon;

  if (compact) {
    return (
      <IconTooltip label={`Theme: ${current.label}`} side="right">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="mx-auto"
          aria-label={`Theme: ${current.label}`}
          onClick={() => {
            const index = CYCLE.indexOf((theme ?? 'system') as (typeof CYCLE)[number]);
            setTheme(CYCLE[(index + 1) % CYCLE.length]);
          }}
        >
          <CurrentIcon />
        </Button>
      </IconTooltip>
    );
  }

  return (
    <ToggleGroup
      aria-label="Theme"
      variant="outline"
      size="sm"
      spacing={0}
      className={className}
      value={[theme ?? 'system']}
      onValueChange={(next) => {
        const value = next[0];
        if (value) setTheme(value);
      }}
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <Tooltip key={value}>
          <TooltipTrigger render={<span className="inline-flex" />}>
            <ToggleGroupItem value={value} aria-label={label}>
              <Icon />
            </ToggleGroupItem>
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      ))}
    </ToggleGroup>
  );
}
