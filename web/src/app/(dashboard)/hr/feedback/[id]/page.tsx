'use client';

import { BarChart3, FileDown, FileEdit, LayoutList, Lock, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { FeedbackQuestionChart } from '@/components/feedback/FeedbackQuestionChart';
import { HrGuard } from '@/components/layout/HrGuard';
import { BackLink, PageHeader, PageSection } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { IconTooltip } from '@/components/ui/icon-tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import {
  exportFeedbackCsv,
  exportFeedbackPdf,
  fetchAllFeedbackResponses,
} from '@/lib/feedbackExport';
import { downloadFeedbackFormPdf } from '@/lib/trainingFeedbackPdf';
import {
  feedbackFormsApi,
  type FeedbackFormDashboard,
  type FeedbackFormRecord,
  type FeedbackQuestionStat,
  type FeedbackSubmission,
} from '@/lib/api';
import { formatDateTime } from '@/lib/format';

type AnalyticsView = 'graph' | 'summary';

function RatingStat({ q }: { q: FeedbackQuestionStat }) {
  const dist = q.distribution ?? {};
  const max = Math.max(1, ...Object.values(dist));
  return (
    <div className="flex flex-col gap-2">
      {q.average != null && (
        <p className="text-2xl font-extrabold text-primary">
          {q.average.toFixed(1)} <span className="text-sm font-medium text-muted-foreground">avg</span>
        </p>
      )}
      <div className="flex flex-col gap-1.5">
        {[5, 4, 3, 2, 1].map((n) => {
          const count = dist[String(n)] ?? 0;
          return (
            <div key={n} className="flex items-center gap-2 text-xs">
              <span className="w-3 text-muted-foreground">{n}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${(count / max) * 100}%` }} />
              </div>
              <span className="w-6 text-right text-muted-foreground">{count}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChoiceStat({ q }: { q: FeedbackQuestionStat }) {
  const counts = q.option_counts ?? {};
  const max = Math.max(1, ...Object.values(counts));
  return (
    <div className="flex flex-col gap-1.5">
      {Object.entries(counts).map(([opt, count]) => (
        <div key={opt} className="text-xs">
          <div className="mb-0.5 flex justify-between">
            <span className="text-foreground">{opt}</span>
            <span className="text-muted-foreground">{count}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${(count / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function TextStat({ q }: { q: FeedbackQuestionStat }) {
  if (!q.recent_texts?.length) {
    return <p className="text-sm text-muted-foreground">No text answers yet.</p>;
  }
  return (
    <div className="flex flex-col gap-1.5">
      {q.recent_texts.map((t, i) => (
        <p key={i} className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-foreground">
          “{t}”
        </p>
      ))}
    </div>
  );
}

function ViewToggle({
  value,
  onChange,
}: {
  value: AnalyticsView;
  onChange: (v: AnalyticsView) => void;
}) {
  return (
    <ToggleGroup
      aria-label="Analytics view"
      variant="outline"
      value={[value]}
      onValueChange={(next) => {
        const selected = next[0];
        if (selected === 'graph' || selected === 'summary') onChange(selected);
      }}
    >
      <ToggleGroupItem value="graph">
        <BarChart3 data-icon="inline-start" /> Graphs
      </ToggleGroupItem>
      <ToggleGroupItem value="summary">
        <LayoutList data-icon="inline-start" /> Summary
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

export default function FeedbackDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState<FeedbackFormRecord | null>(null);
  const [dashboard, setDashboard] = useState<FeedbackFormDashboard | null>(null);
  const [responses, setResponses] = useState<FeedbackSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [togglingActive, setTogglingActive] = useState(false);
  const [analyticsView, setAnalyticsView] = useState<AnalyticsView>('graph');
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      feedbackFormsApi.get(id),
      feedbackFormsApi.dashboard(id),
      feedbackFormsApi.responses(id, 1, 20),
    ])
      .then(([f, d, r]) => {
        setForm(f);
        setDashboard(d);
        setResponses(r.items);
      })
      .catch(() => {
        setDashboard(null);
        setResponses([]);
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const locked = (form?.response_count ?? dashboard?.total_responses ?? 0) > 0;

  const toggleActive = async (active: boolean) => {
    setTogglingActive(true);
    try {
      const updated = await feedbackFormsApi.update(id, { is_active: active });
      setForm(updated);
      toast.success(active ? 'Form opened for responses.' : 'Form closed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setTogglingActive(false);
    }
  };

  const onDelete = async () => {
    setDeleting(true);
    try {
      await feedbackFormsApi.remove(id);
      toast.success('Feedback form deleted.');
      router.push('/hr/feedback');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
      setDeleting(false);
    }
  };

  const runExport = async (format: 'csv' | 'pdf') => {
    if (!dashboard) return;
    setExporting(format);
    try {
      const all = await fetchAllFeedbackResponses(id);
      if (all.length === 0) {
        toast.warning('No responses to export yet.');
        return;
      }
      if (format === 'csv') {
        exportFeedbackCsv(dashboard, all);
        toast.success('CSV downloaded.');
      } else {
        exportFeedbackPdf(dashboard, all);
        toast.success('PDF downloaded.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(null);
    }
  };

  return (
    <HrGuard>
      <>
        <BackLink href="/hr/feedback">Feedback forms</BackLink>

        {loading ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-10 w-64" />
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-40 w-full" />
              ))}
            </div>
          </div>
        ) : !dashboard ? (
          <Card>
            <CardContent>
              <p className="text-sm text-destructive">Form not found.</p>
            </CardContent>
          </Card>
        ) : (
          <>
            <PageHeader
              title={dashboard.title}
              description={
                <span className="flex flex-wrap items-center gap-2">
                  <span>{dashboard.total_responses} total responses</span>
                  {form && (
                    <StatusBadge tone={form.is_active ? 'success' : 'muted'}>
                      {form.is_active ? 'Active' : 'Closed'}
                    </StatusBadge>
                  )}
                </span>
              }
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => runExport('csv')}
                    disabled={exporting !== null || dashboard.total_responses === 0}
                  >
                    <FileDown className="h-4 w-4" />
                    {exporting === 'csv' ? 'Exporting…' : 'CSV'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (!form) return;
                      downloadFeedbackFormPdf(form);
                      toast.success('Feedback form PDF downloaded.');
                    }}
                  >
                    <FileDown className="h-4 w-4" />
                    Form PDF
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => runExport('pdf')}
                    disabled={exporting !== null || dashboard.total_responses === 0}
                  >
                    <FileDown className="h-4 w-4" />
                    {exporting === 'pdf' ? 'Exporting…' : 'Results PDF'}
                  </Button>
                  {form && (
                    <label className="flex items-center gap-2 text-sm text-muted-foreground">
                      Open
                      <Switch checked={form.is_active} onCheckedChange={toggleActive} />
                    </label>
                  )}
                  {locked ? (
                    <Button variant="ghost" size="sm" disabled title="Cannot edit a form that has responses">
                      <Lock className="h-4 w-4" /> Edit
                    </Button>
                  ) : (
                    <Link href={`/hr/feedback/${id}/edit`}>
                      <Button variant="outline" size="sm">
                        <FileEdit className="h-4 w-4" /> Edit
                      </Button>
                    </Link>
                  )}
                  <IconTooltip label="Delete form" disabled={togglingActive}>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:bg-destructive/10"
                      onClick={() => setConfirmOpen(true)}
                      aria-label="Delete form"
                      disabled={togglingActive}
                    >
                      <Trash2 />
                    </Button>
                  </IconTooltip>
                </div>
              }
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Response analytics
              </h2>
              <ViewToggle value={analyticsView} onChange={setAnalyticsView} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {dashboard.questions.map((q) => (
                <Card key={q.id}>
                  <CardContent className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">{q.label}</p>
                      <StatusBadge tone="muted">{q.type}</StatusBadge>
                    </div>
                    {analyticsView === 'graph' ? (
                      <FeedbackQuestionChart question={q} />
                    ) : (
                      <>
                        {q.type === 'rating' && <RatingStat q={q} />}
                        {q.type === 'choice' && <ChoiceStat q={q} />}
                        {q.type === 'text' && <TextStat q={q} />}
                      </>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>

            <PageSection title="Recent responses">
              {responses.length === 0 ? (
                <Card>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">No responses yet.</p>
                  </CardContent>
                </Card>
              ) : (
                <div className="flex flex-col gap-2">
                  {responses.map((r) => (
                    <Card key={r.id}>
                      <CardContent>
                        <div className="flex items-center justify-between gap-3">
                          <p className="font-semibold">{r.employee_name ?? 'Anonymous'}</p>
                          <p className="shrink-0 text-xs text-muted-foreground">
                            {r.submitted_at ? formatDateTime(r.submitted_at) : ''}
                          </p>
                        </div>
                        <dl className="mt-2 flex flex-col gap-1">
                          {dashboard.questions.map((q) => (
                            <div key={q.id} className="flex gap-2 text-sm">
                              <dt className="text-muted-foreground">{q.label}:</dt>
                              <dd className="font-medium">{String(r.answers[q.id] ?? '—')}</dd>
                            </div>
                          ))}
                        </dl>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </PageSection>
          </>
        )}
      </>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={onDelete}
        title="Delete feedback form?"
        description={`This permanently deletes the form and ${dashboard?.total_responses ?? 0} response(s).`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
      />
    </HrGuard>
  );
}
