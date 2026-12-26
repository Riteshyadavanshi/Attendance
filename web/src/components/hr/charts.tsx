'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';

export function ChartCard({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="min-h-[280px]">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {note ? <CardDescription>{note}</CardDescription> : null}
      </CardHeader>
      <CardContent className="h-56">{children}</CardContent>
    </Card>
  );
}

export function DonutChart({
  data,
}: {
  data: { name: string; value: number; color: string }[];
}) {
  const empty = data.every((item) => item.value === 0);
  const rows = empty
    ? [{ name: 'No data', value: 1, fill: 'var(--muted)' }]
    : data.map((item) => ({ ...item, fill: item.color }));
  const config = Object.fromEntries(
    rows.map((item) => [item.name, { label: item.name, color: item.fill }]),
  ) satisfies ChartConfig;

  return (
    <ChartContainer config={config} className="h-full w-full">
      <PieChart accessibilityLayer>
        <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="name" />} />
        <Pie data={rows} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={2} />
        <ChartLegend content={<ChartLegendContent nameKey="name" />} />
      </PieChart>
    </ChartContainer>
  );
}

export function TrendChart({
  data,
}: {
  data: { label: string; present: number; on_training: number; absent: number }[];
}) {
  const config = {
    present: { label: 'Present', color: 'var(--chart-2)' },
    on_training: { label: 'On training', color: 'var(--chart-1)' },
    absent: { label: 'Absent', color: 'var(--chart-3)' },
  } satisfies ChartConfig;

  return (
    <ChartContainer config={config} className="h-full w-full">
      <LineChart accessibilityLayer data={data}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Line type="monotone" dataKey="present" stroke="var(--color-present)" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="on_training" stroke="var(--color-on_training)" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="absent" stroke="var(--color-absent)" strokeWidth={2} dot={false} />
      </LineChart>
    </ChartContainer>
  );
}

export function GroupBars({
  data,
  bars,
}: {
  data: Record<string, string | number>[];
  bars: { key: string; name: string; color: string }[];
}) {
  const config = Object.fromEntries(
    bars.map((bar) => [bar.key, { label: bar.name, color: bar.color }]),
  ) satisfies ChartConfig;

  return (
    <ChartContainer config={config} className="h-full w-full">
      <BarChart accessibilityLayer data={data}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        {bars.map((bar) => (
          <Bar key={bar.key} dataKey={bar.key} fill={`var(--color-${bar.key})`} radius={4} />
        ))}
      </BarChart>
    </ChartContainer>
  );
}

export function SimpleBars({
  data,
  dataKey,
  name,
  color = 'var(--chart-1)',
}: {
  data: Record<string, string | number>[];
  dataKey: string;
  name: string;
  color?: string;
}) {
  const config = {
    [dataKey]: { label: name, color },
  } satisfies ChartConfig;

  return (
    <ChartContainer config={config} className="h-full w-full">
      <BarChart accessibilityLayer data={data}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey={dataKey} fill={`var(--color-${dataKey})`} radius={4} />
      </BarChart>
    </ChartContainer>
  );
}
