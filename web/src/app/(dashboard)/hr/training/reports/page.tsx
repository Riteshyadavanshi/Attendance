'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';

import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { CadreZoneFilters, useReportFilters } from '@/components/training/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { DataTable, TableCell, TableRow } from '@/components/ui/data-table';
import { OptionSelect } from '@/components/ui/option-select';
import { StatCard } from '@/components/ui/stat-card';
import { Loaded } from '@/components/ui/state';
import { useToast } from '@/hooks/use-toast';
import { cycleLabel, trainingReportsApi, type GroupStat } from '@/lib/training-api';

const chartConfig = {
  compliant: { label: 'Compliant', color: 'var(--chart-1)' },
  pending: { label: 'Pending', color: 'var(--chart-5)' },
} satisfies ChartConfig;

function GroupTable({ title, rows }: { title: string; rows: GroupStat[] }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ChartContainer config={chartConfig} className="h-56 w-full">
        <BarChart accessibilityLayer data={rows}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="name" tickLine={false} axisLine={false} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar dataKey="compliant" fill="var(--color-compliant)" radius={4} />
          <Bar dataKey="pending" fill="var(--color-pending)" radius={4} />
        </BarChart>
      </ChartContainer>
      <DataTable head={['Group', 'People', 'Compliant', 'Pending', 'Rate', 'Average days']}>
        {rows.map((row) => (
          <TableRow key={row.name}>
            <TableCell>{row.name}</TableCell>
            <TableCell className="tabular-nums">{row.total}</TableCell>
            <TableCell className="tabular-nums">{row.compliant}</TableCell>
            <TableCell className="tabular-nums">{row.pending}</TableCell>
            <TableCell className="tabular-nums">{row.rate}%</TableCell>
            <TableCell className="tabular-nums">{row.average_days}</TableCell>
          </TableRow>
        ))}
      </DataTable>
    </section>
  );
}

export default function TrainingReportsPage() {
  const toast = useToast();
  const filters = useReportFilters();
  const [cycle, setCycle] = useState('');
  const [cadre, setCadre] = useState('');
  const [zone, setZone] = useState('');
  const query = { cycle: cycle || undefined, cadre: cadre || undefined, zone: zone || undefined };
  const summary = useQuery({
    queryKey: ['training-summary', query],
    queryFn: () => trainingReportsApi.summary(query),
  });

  const download = async (report: 'compliance' | 'enrollments' | 'feedback') => {
    try {
      await trainingReportsApi.export(report, query);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed');
    }
  };

  return (
    <HrGuard>
      <PageHeader
        title="Training reports"
        description="Compliance for the financial year, April to March."
        actions={
          <>
            <Button variant="outline" onClick={() => download('compliance')}>
              Compliance CSV
            </Button>
            <Button variant="outline" onClick={() => download('enrollments')}>
              Records CSV
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  const result = await trainingReportsApi.remind(query);
                  toast.success(`${result.queued} reminder emails queued.`);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Could not send reminders');
                }
              }}
            >
              Email pending staff
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap gap-2">
        <OptionSelect
          aria-label="Year"
          className="w-48"
          value={cycle}
          placeholder="Current year"
          options={(filters.data?.cycles ?? []).map((item) => ({ value: item, label: cycleLabel(item) }))}
          onValueChange={setCycle}
        />
        <CadreZoneFilters cadre={cadre} zone={zone} onChange={(value) => {
          if (value.cadre !== undefined) setCadre(value.cadre);
          if (value.zone !== undefined) setZone(value.zone);
        }} />
      </div>
      <Loaded query={summary} rows={3}>
        {(data) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Compliance" value={`${data.compliance_rate}%`} note={`${data.compliant_employees} of ${data.total_employees}`} />
              <StatCard label="Completed trainings" value={String(data.completed_trainings)} />
              <StatCard label="Courses conducted" value={String(data.courses_conducted)} />
              <StatCard
                label="Average rating"
                value={data.average_rating == null ? '—' : String(data.average_rating)}
                note={`${data.rating_count} responses`}
              />
            </div>
            <GroupTable title="By cadre" rows={data.by_cadre} />
            <GroupTable title="By zone" rows={data.by_zone} />
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Course demand</h2>
              <DataTable head={['Training', 'Category', 'Selected', 'Completed', 'Rating']}>
                {data.popularity.map((row) => (
                  <TableRow key={row.title}>
                    <TableCell>{row.title}</TableCell>
                    <TableCell>{row.category}</TableCell>
                    <TableCell className="tabular-nums">{row.selected}</TableCell>
                    <TableCell className="tabular-nums">{row.completed}</TableCell>
                    <TableCell className="tabular-nums">{row.average_rating ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </DataTable>
            </section>
            <Card>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  {data.required_days} training days are required in {cycleLabel(data.cycle_year)}.
                </p>
              </CardContent>
            </Card>
          </>
        )}
      </Loaded>
    </HrGuard>
  );
}
