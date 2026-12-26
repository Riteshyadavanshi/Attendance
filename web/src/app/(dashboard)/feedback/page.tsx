'use client';

import { MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { PageHeader } from '@/components/layout/page';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/state';
import { StatusBadge } from '@/components/ui/status-badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { feedbackFormsApi, type FeedbackFormRecord } from '@/lib/api';

export default function FeedbackListPage() {
  const toast = useToast();
  const [forms, setForms] = useState<FeedbackFormRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    feedbackFormsApi
      .listActive()
      .then(setForms)
      .catch((err) => {
        setForms([]);
        toast.error(err instanceof Error ? err.message : 'Could not load feedback forms');
      })
      .finally(() => setLoading(false));
  }, [toast]);

  return (
    <>
      <PageHeader title="Feedback forms" description="Share your feedback with HR." />

      {loading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : forms.length === 0 ? (
        <EmptyState title="No open feedback forms">
          HR can publish forms from the HR dashboard. Closed forms are hidden here.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          {forms.map((f) => (
            <Link key={f.id} href={`/feedback/${f.id}?title=${encodeURIComponent(f.title)}`}>
              <Card>
                <CardContent className="flex items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <MessageSquare />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{f.title}</p>
                    {f.description && (
                      <p className="truncate text-sm text-muted-foreground">{f.description}</p>
                    )}
                  </div>
                  {f.already_submitted && <StatusBadge tone="success">Submitted</StatusBadge>}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
