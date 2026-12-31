'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { ChartCard, DonutChart, GroupBars, SimpleBars, TrendChart } from '@/components/hr/charts';
import { LateRankList } from '@/components/hr/LateLeaderboardList';
import { HowTo } from '@/components/layout/howto';
import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Loaded } from '@/components/ui/state';
import { attendanceApi, hrDashboardApi, type HrDashboard } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { cycleLabel } from '@/lib/training-api';

const PRIORITY: Record<HrDashboard['decisions'][number]['priority'], string> = {
  high: 'border-destructive/40 bg-destructive/5',
  medium: 'border-warning/40 bg-warning/5',
  low: 'border-border',
};

export default function HRDashboardPage() {
  const dashboard = useQuery({ queryKey: ['hr-dashboard'], queryFn: hrDashboardApi.get });
  const late = useQuery({ queryKey: ['late-today'], queryFn: attendanceApi.lateToday });

  return (
    <HrGuard>
      <PageHeader
        title="HR home"
        description="Start with today’s follow-ups. Use Trainings to assign, schedule, or complete a course."
      />
      <HowTo
        title="Common HR jobs"
        steps={[
          'Open Trainings, tick the people you need, then Set dates, Mark complete, or Remove.',
          'To put a course on someone, tap Assign a course on the Trainings page.',
          'Create a feedback form in More, then attach it when you add or edit a course.',
        ]}
      />
      <div className="grid grid-cols-2 gap-3">
        <Button render={<Link href="/hr/training/selections" />} nativeButton={false}>
          Employee trainings
        </Button>
        <Button render={<Link href="/hr/employees" />} nativeButton={false} variant="outline">
          People
        </Button>
        <Button render={<Link href="/hr/training" />} nativeButton={false} variant="outline">
          Course list
        </Button>
        <Button render={<Link href="/hr/feedback" />} nativeButton={false} variant="outline">
          Feedback forms
        </Button>
      </div>
      <Loaded query={dashboard} rows={4}>
        {(data) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Workforce covered today" value={`${data.today.attendance_rate}%`} note={`${data.today.present + data.today.on_training} of ${data.today.total_employees}`} />
              <StatCard label="Present" value={String(data.today.present)} color="text-success" />
              <StatCard label="On training" value={String(data.today.on_training)} color="text-primary" />
              <StatCard label="Absent" value={String(data.today.absent)} color="text-destructive" />
              <StatCard label="Late today" value={String(data.today.late)} color="text-warning" />
              <StatCard label="Half day" value={String(data.today.half_day)} />
              <StatCard
                label={`Training compliance, ${cycleLabel(data.cycle_year)}`}
                value={`${data.training.compliance_rate}%`}
                note={`${data.training.compliant_employees} of ${data.training.total_employees} finished ${data.required_days} days`}
              />
            </div>

            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Decisions</h2>
              {data.decisions.length === 0 ? (
                <Card>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">No follow-up is waiting today.</p>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid gap-3 lg:grid-cols-2">
                  {data.decisions.map((item) => (
                    <Link key={item.title} href={item.href}>
                      <Card className={PRIORITY[item.priority]}>
                        <CardHeader>
                          <CardDescription className="uppercase">{item.priority}</CardDescription>
                          <CardTitle>{item.title}</CardTitle>
                          <CardDescription>{item.detail}</CardDescription>
                        </CardHeader>
                      </Card>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <div className="grid gap-4 xl:grid-cols-2">
              <ChartCard title="Today's workforce" note="Present, on training, and absent.">
                <DonutChart
                  data={[
                    { name: 'Present', value: data.today.present, color: 'var(--success)' },
                    { name: 'On training', value: data.today.on_training, color: 'var(--primary)' },
                    { name: 'Absent', value: data.today.absent, color: 'var(--destructive)' },
                  ]}
                />
              </ChartCard>
              <ChartCard title="Attendance, last 14 working days" note="Use the absent line to spot a drop before month end.">
                <TrendChart
                  data={data.attendance_trend.map((row) => ({
                    label: formatDate(row.date).replace(/ \d{4}$/, ''),
                    present: row.present,
                    on_training: row.on_training,
                    absent: row.absent,
                  }))}
                />
              </ChartCard>
              <ChartCard title="Late and half day" note="Same 14 working days.">
                <GroupBars
                  data={data.attendance_trend.map((row) => ({
                    name: formatDate(row.date).replace(/ \d{4}$/, ''),
                    late: row.late,
                    half_day: row.half_day,
                  }))}
                  bars={[
                    { key: 'late', name: 'Late', color: 'var(--warning)' },
                    { key: 'half_day', name: 'Half day', color: 'var(--days)' },
                  ]}
                />
              </ChartCard>
              <ChartCard title="Training days completed" note={`${data.required_days} days are required this year.`}>
                <SimpleBars
                  data={data.days_distribution.map((row) => ({ name: row.days, employees: row.employees }))}
                  dataKey="employees"
                  name="Employees"
                  color="var(--days)"
                />
              </ChartCard>
              <ChartCard title="Compliance by cadre" note="Pending staff are the follow-up list.">
                <GroupBars
                  data={data.training.by_cadre.map((row) => ({
                    name: row.name,
                    compliant: row.compliant,
                    pending: row.pending,
                  }))}
                  bars={[
                    { key: 'compliant', name: 'Compliant', color: 'var(--primary)' },
                    { key: 'pending', name: 'Pending', color: 'var(--days)' },
                  ]}
                />
              </ChartCard>
              <ChartCard title="Compliance by zone" note="The lowest zone is the first place to visit.">
                <GroupBars
                  data={data.training.by_zone.map((row) => ({
                    name: row.name,
                    compliant: row.compliant,
                    pending: row.pending,
                  }))}
                  bars={[
                    { key: 'compliant', name: 'Compliant', color: 'var(--primary)' },
                    { key: 'pending', name: 'Pending', color: 'var(--days)' },
                  ]}
                />
              </ChartCard>
              <ChartCard title="Course demand" note="Selected versus completed this year.">
                <GroupBars
                  data={data.training.popularity.map((row) => ({
                    name: row.title.length > 18 ? `${row.title.slice(0, 16)}…` : row.title,
                    selected: row.selected,
                    completed: row.completed,
                  }))}
                  bars={[
                    { key: 'selected', name: 'Selected', color: 'var(--primary)' },
                    { key: 'completed', name: 'Completed', color: 'var(--success)' },
                  ]}
                />
              </ChartCard>
              <ChartCard title="Late leaders" note="Most late days on record.">
                {data.late_leaders.length === 0 ? (
                  <p className="pt-16 text-center text-sm text-muted-foreground">No late arrivals on record yet.</p>
                ) : (
                  <SimpleBars
                    data={data.late_leaders.map((row) => ({ name: row.name, late_days: row.late_days }))}
                    dataKey="late_days"
                    name="Late days"
                    color="var(--warning)"
                  />
                )}
              </ChartCard>
            </div>
          </>
        )}
      </Loaded>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-muted-foreground">Late today</h2>
          <Link href="/hr/late-today" className="text-sm font-semibold text-primary">
            See all
          </Link>
        </div>
        <Loaded query={late}>{(rows) => <LateRankList mode="today" items={(rows.items ?? []).slice(0, 5)} compact />}</Loaded>
      </section>
    </HrGuard>
  );
}
