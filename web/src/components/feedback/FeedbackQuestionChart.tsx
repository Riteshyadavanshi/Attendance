'use client';

import { Bar, BarChart, CartesianGrid, Pie, PieChart, XAxis, YAxis } from 'recharts';

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import type { FeedbackQuestionStat } from '@/lib/api';

const CHART_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
];

export function FeedbackQuestionChart({ question }: { question: FeedbackQuestionStat }) {
  if (question.type === 'rating') {
    const dist = question.distribution ?? {};
    const data = [1, 2, 3, 4, 5].map((n) => ({
      label: `${n}★`,
      count: dist[String(n)] ?? 0,
    }));
    const hasData = data.some((d) => d.count > 0);
    if (!hasData) {
      return <p className="text-sm text-muted-foreground">No rating data yet.</p>;
    }
    const config = {
      count: { label: 'Responses', color: 'var(--chart-1)' },
    } satisfies ChartConfig;
    return (
      <div className="flex flex-col gap-2">
        {question.average != null && (
          <p className="text-sm text-muted-foreground">
            Average: <span className="font-bold text-primary">{question.average.toFixed(1)}</span> / 5
          </p>
        )}
        <ChartContainer config={config} className="h-52 w-full">
          <BarChart accessibilityLayer data={data}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar dataKey="count" fill="var(--color-count)" radius={4} />
          </BarChart>
        </ChartContainer>
      </div>
    );
  }

  if (question.type === 'choice') {
    const counts = question.option_counts ?? {};
    const data = Object.entries(counts).map(([name, value], index) => ({
      name,
      value,
      fill: CHART_COLORS[index % CHART_COLORS.length],
    }));
    const hasData = data.some((d) => d.value > 0);
    if (!hasData) {
      return <p className="text-sm text-muted-foreground">No choice data yet.</p>;
    }
    const config = Object.fromEntries(
      data.map((item) => [item.name, { label: item.name, color: item.fill }]),
    ) satisfies ChartConfig;
    return (
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <ChartContainer config={config} className="h-52 w-full sm:w-1/2">
          <PieChart accessibilityLayer>
            <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="name" />} />
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={42} outerRadius={72} paddingAngle={2} />
          </PieChart>
        </ChartContainer>
        <div className="flex flex-1 flex-col gap-2">
          {data.map((d) => (
            <div key={d.name} className="flex items-center gap-2 text-sm">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.fill }} />
              <span className="min-w-0 flex-1 truncate">{d.name}</span>
              <span className="font-semibold text-muted-foreground">{d.value}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (question.type === 'text') {
    const count = question.response_count ?? question.recent_texts?.length ?? 0;
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          {count} text response{count === 1 ? '' : 's'}
        </p>
        {question.recent_texts?.length ? (
          <div className="flex flex-col gap-1.5">
            {question.recent_texts.map((t, i) => (
              <p key={i} className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
                “{t}”
              </p>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No text answers yet.</p>
        )}
      </div>
    );
  }

  return null;
}
