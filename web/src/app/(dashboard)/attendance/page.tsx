'use client';

import { useQuery } from '@tanstack/react-query';

import { PageHeader } from '@/components/layout/page';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, Loaded } from '@/components/ui/state';
import { StatusBadge } from '@/components/ui/status-badge';
import { attendanceApi } from '@/lib/api';
import { formatDate, formatStatus, formatTime } from '@/lib/format';

function statusTone(status: string): 'success' | 'warning' | 'danger' | 'primary' | 'muted' {
  const s = status.toLowerCase();
  if (s.includes('present') || s.includes('full')) return 'success';
  if (s.includes('on_training') || s.includes('on training')) return 'primary';
  if (s.includes('half') || s.includes('late')) return 'warning';
  if (s.includes('absent')) return 'danger';
  return 'muted';
}

export default function AttendanceHistoryPage() {
  const history = useQuery({ queryKey: ['attendance-history'], queryFn: attendanceApi.history });

  return (
    <>
      <PageHeader title="Attendance" description="Past check-ins, check-outs, and training days." />
      <Loaded query={history}>
        {(records) =>
          records.length === 0 ? (
            <EmptyState title="No records yet">Check in from Home when you are at the office.</EmptyState>
          ) : (
            <div className="flex flex-col gap-2">
              {records.map((r) => (
                <Card key={String(r.id)}>
                  <CardContent className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-semibold">{formatDate(r.date)}</p>
                      <p className="text-sm text-muted-foreground">
                        {r.check_in_at ? formatTime(r.check_in_at) : '—'}
                        {' → '}
                        {r.check_out_at ? formatTime(r.check_out_at) : '—'}
                      </p>
                    </div>
                    <StatusBadge tone={statusTone(String(r.status))}>{formatStatus(r.status)}</StatusBadge>
                  </CardContent>
                </Card>
              ))}
            </div>
          )
        }
      </Loaded>
    </>
  );
}
