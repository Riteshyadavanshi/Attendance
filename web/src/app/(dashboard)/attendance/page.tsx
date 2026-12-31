'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { HowTo } from '@/components/layout/howto';
import { PageHeader } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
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

function statusHint(status: string) {
  const s = status.toLowerCase();
  if (s.includes('on_training') || s.includes('on training')) return 'You were on a training day. Check-in was not required.';
  if (s.includes('late')) return 'Check-in was after the late time.';
  if (s.includes('half')) return 'The day was counted as a half day.';
  if (s.includes('absent')) return 'No check-in was recorded for this day.';
  if (s.includes('present') || s.includes('full')) return 'Check-in and check-out were recorded.';
  return null;
}

export default function AttendanceHistoryPage() {
  const history = useQuery({ queryKey: ['attendance-history'], queryFn: attendanceApi.history });

  return (
    <>
      <PageHeader
        title="Attendance history"
        description="Each card is one day. Check in and check out from Home, not from this list."
        actions={
          <Button render={<Link href="/" />} nativeButton={false} variant="outline">
            Go to Home
          </Button>
        }
      />
      <HowTo
        steps={[
          'Open Home to check in when you arrive and check out when you leave.',
          'On Training means you were on a scheduled course that day.',
          'If a day looks wrong, tell HR. You cannot edit this list yourself.',
        ]}
      />
      <Loaded query={history}>
        {(records) =>
          records.length === 0 ? (
            <EmptyState
              title="No days recorded yet"
              action={
                <Button render={<Link href="/" />} nativeButton={false}>
                  Go to Home to check in
                </Button>
              }
            >
              After your first check-in, the day will appear here.
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-2">
              {records.map((r) => (
                <Card key={String(r.id)}>
                  <CardContent className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-semibold">{formatDate(r.date)}</p>
                        <p className="text-sm text-muted-foreground">
                          In {r.check_in_at ? formatTime(r.check_in_at) : '—'}
                          {' · '}
                          Out {r.check_out_at ? formatTime(r.check_out_at) : '—'}
                        </p>
                      </div>
                      <StatusBadge tone={statusTone(String(r.status))}>{formatStatus(r.status)}</StatusBadge>
                    </div>
                    {statusHint(String(r.status)) ? (
                      <p className="text-sm text-muted-foreground">{statusHint(String(r.status))}</p>
                    ) : null}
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
