'use client';

import { useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';

import { OptionSelect } from '@/components/ui/option-select';
import { StatusBadge } from '@/components/ui/status-badge';
import { formatDate } from '@/lib/format';
import {
  cycleLabel,
  trainingReportsApi,
  type EnrollmentStatus,
  type TrainingProgress,
} from '@/lib/training-api';
import { cn } from '@/lib/utils';

/** One block per required day. This is the number everyone comes to check. */
export function DaysTracker({ progress }: { progress: TrainingProgress }) {
  const { required_days: required, completed_days: done, pending_days: pending } = progress;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            Training days, {cycleLabel(progress.cycle_year)}
          </p>
          <p className="mt-1 text-3xl font-bold tabular-nums">
            {done}
            <span className="text-xl font-medium text-muted-foreground"> of {required}</span>
          </p>
        </div>
        <StatusBadge tone={progress.compliant ? 'success' : 'warning'}>
          {progress.compliant ? 'Compliant' : 'Pending'}
        </StatusBadge>
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {Array.from({ length: required }, (_, index) => (
          <span
            key={index}
            className={cn(
              'flex h-10 flex-1 items-center justify-center rounded-md text-sm font-semibold tabular-nums',
              index < done ? 'bg-days text-[#2b1b00]' : 'bg-muted text-muted-foreground',
            )}
          >
            {index + 1}
          </span>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Each employee must complete {required} training days between April and March.
        {progress.compliant
          ? ` Requirement met${done > required ? `, with ${done - required} extra` : ''}.`
          : ` ${pending} ${pending === 1 ? 'day' : 'days'} left by ${formatDate(progress.cycle_end)}.`}
      </p>
    </div>
  );
}

const STATUS: Record<
  EnrollmentStatus,
  { label: string; tone: 'primary' | 'warning' | 'success' | 'muted' }
> = {
  Selected: { label: 'Selected', tone: 'primary' },
  In_Progress: { label: 'In progress', tone: 'warning' },
  Completed: { label: 'Completed', tone: 'success' },
  Cancelled: { label: 'Cancelled', tone: 'muted' },
};

export function TrainingStatus({ status }: { status: EnrollmentStatus }) {
  const { label, tone } = STATUS[status];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}

export function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={cn('size-4', n <= rating ? 'fill-days text-days' : 'text-muted-foreground/40')}
        />
      ))}
    </span>
  );
}

export function dateRange(start: string | null, end: string | null): string {
  if (!start) return 'Not set yet';
  return !end || end === start ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`;
}

export function useReportFilters() {
  return useQuery({ queryKey: ['training-filters'], queryFn: trainingReportsApi.filters });
}

export function CadreZoneFilters({
  cadre,
  zone,
  onChange,
}: {
  cadre: string;
  zone: string;
  onChange: (value: { cadre?: string; zone?: string }) => void;
}) {
  const { data } = useReportFilters();
  return (
    <>
      <OptionSelect
        aria-label="Cadre"
        className="w-40"
        value={cadre}
        placeholder="All cadres"
        options={(data?.cadres ?? []).map((name) => ({ value: name, label: name }))}
        onValueChange={(next) => onChange({ cadre: next })}
      />
      <OptionSelect
        aria-label="Zone"
        className="w-40"
        value={zone}
        placeholder="All zones"
        options={(data?.zones ?? []).map((name) => ({ value: name, label: name }))}
        onValueChange={(next) => onChange({ zone: next })}
      />
    </>
  );
}
