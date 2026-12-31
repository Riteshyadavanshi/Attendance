'use client';

import { FileDown, FileEdit, Lock, MessageSquarePlus, Plus, Trash2, Users } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { IconTooltip } from '@/components/ui/icon-tooltip';
import { EmptyState } from '@/components/ui/state';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/hooks/use-toast';
import { feedbackFormsApi, type FeedbackFormRecord } from '@/lib/api';
import { downloadFeedbackFormPdf } from '@/lib/trainingFeedbackPdf';

export default function HRFeedbackListPage() {
  const toast = useToast();
  const [forms, setForms] = useState<FeedbackFormRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [toDelete, setToDelete] = useState<FeedbackFormRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await feedbackFormsApi.listHr(1, 50);
      setForms(data.items);
    } catch {
      setForms([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await feedbackFormsApi.remove(toDelete.id);
      setForms((prev) => prev.filter((f) => f.id !== toDelete.id));
      toast.success('Feedback form deleted.');
      setToDelete(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <HrGuard>
      <PageHeader
        title="Feedback forms"
        description="The Training Feedback Form is the default. Download it as PDF, or create another form and attach that on the Course list."
        actions={
          <Button render={<Link href="/hr/feedback/new" />} nativeButton={false}>
            <Plus data-icon="inline-start" /> Create form
          </Button>
        }
      />

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : forms.length === 0 ? (
        <EmptyState title="No feedback forms yet">
          <Button render={<Link href="/hr/feedback/new" />} nativeButton={false}>
            <MessageSquarePlus data-icon="inline-start" /> Create form
          </Button>
        </EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {forms.map((f) => {
            const locked = f.response_count > 0;
            return (
              <Card key={f.id}>
                <CardHeader>
                  <CardTitle>
                    <Link href={`/hr/feedback/${f.id}`} className="hover:text-primary">
                      {f.title}
                    </Link>
                    {f.is_default ? (
                      <span className="ml-2 text-xs font-medium text-muted-foreground">Default</span>
                    ) : null}
                  </CardTitle>
                  <CardAction>
                    <StatusBadge tone={f.is_active ? 'success' : 'muted'}>{f.is_active ? 'Active' : 'Closed'}</StatusBadge>
                  </CardAction>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  {f.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{f.description}</p> : null}
                  <div className="flex items-center gap-3 text-sm text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Users /> {f.response_count} response{f.response_count === 1 ? '' : 's'}
                    </span>
                    <span>{f.questions.length} question{f.questions.length === 1 ? '' : 's'}</span>
                  </div>
                </CardContent>
                <CardFooter className="gap-2">
                  <Button render={<Link href={`/hr/feedback/${f.id}`} />} nativeButton={false} variant="outline" size="sm" className="flex-1">
                    View results
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      downloadFeedbackFormPdf(f);
                      toast.success('Feedback form PDF downloaded.');
                    }}
                  >
                    <FileDown data-icon="inline-start" /> PDF
                  </Button>
                  {locked ? (
                    <Button variant="ghost" size="sm" disabled title="Cannot edit a form that already has responses">
                      <Lock data-icon="inline-start" /> Edit
                    </Button>
                  ) : (
                    <Button render={<Link href={`/hr/feedback/${f.id}/edit`} />} nativeButton={false} variant="ghost" size="sm">
                      <FileEdit data-icon="inline-start" /> Edit
                    </Button>
                  )}
                  {!f.is_default ? (
                    <IconTooltip label="Delete form">
                      <Button variant="ghost" size="icon" onClick={() => setToDelete(f)} aria-label="Delete form">
                        <Trash2 />
                      </Button>
                    </IconTooltip>
                  ) : null}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete feedback form?"
        description={
          toDelete
            ? `"${toDelete.title}" and its ${toDelete.response_count} response${
                toDelete.response_count === 1 ? '' : 's'
              } will be permanently deleted.`
            : undefined
        }
        confirmLabel="Delete"
        destructive
        loading={deleting}
      />
    </HrGuard>
  );
}
