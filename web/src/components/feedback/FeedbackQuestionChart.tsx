'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type { FeedbackQuestionStat } from '@/lib/api';

const CHART_COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899'];

type ChartTooltipProps = {
  active?: boolean;
  payload?: { value: number; name: string }[];
  label?: string;
};

function ChartTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-md">
      <p className="font-semibold text-foreground">{label ?? payload[0].name}</p>
      <p className="text-muted-foreground">{payload[0].value} response{payload[0].value === 1 ? '' : 's'}</p>
    </div>
  );
}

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
    return (
      <div className="h-52 w-full">
        {question.average != null && (
          <p className="mb-2 text-sm text-muted-foreground">
            Average: <span className="font-bold text-primary">{question.average.toFixed(1)}</span> / 5
          </p>
        )}
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
            <Tooltip content={<ChartTooltip />} />
            <Bar dataKey="count" name="Responses" radius={[4, 4, 0, 0]} fill="#3b82f6" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (question.type === 'choice') {
    const counts = question.option_counts ?? {};
    const data = Object.entries(counts).map(([name, value]) => ({ name, value }));
    const hasData = data.some((d) => d.value > 0);
    if (!hasData) {
      return <p className="text-sm text-muted-foreground">No choice data yet.</p>;
    }
    return (
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="h-52 w-full sm:w-1/2">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={42}
                outerRadius={72}
                paddingAngle={2}
              >
                {data.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-1 flex-col gap-2">
          {data.map((d, i) => (
            <div key={d.name} className="flex items-center gap-2 text-sm">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }}
              />
              <span className="min-w-0 flex-1 truncate text-foreground">{d.name}</span>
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
        <p className="text-sm text-muted-foreground">{count} text response{count === 1 ? '' : 's'}</p>
        {question.recent_texts?.length ? (
          <div className="flex flex-col gap-1.5">
            {question.recent_texts.map((t, i) => (
              <p key={i} className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-foreground">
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
