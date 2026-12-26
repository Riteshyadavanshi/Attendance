'use client';

import { Star } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { BackLink, Narrow, PageHeader } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { OptionSelect } from '@/components/ui/option-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useToast } from '@/hooks/use-toast';
import { feedbackFormsApi, type FeedbackFormRecord } from '@/lib/api';
import { cn } from '@/lib/utils';

function RatingInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <ToggleGroup
      aria-label="Rating"
      variant="outline"
      value={value ? [String(value)] : []}
      onValueChange={(next) => onChange(Number(next[0] ?? 0))}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <ToggleGroupItem key={n} value={String(n)} aria-label={`Rate ${n}`}>
          <Star className={cn(n <= value ? 'fill-warning text-warning' : 'text-muted-foreground/40')} />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export default function SubmitFeedbackInner() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const title = searchParams.get('title');
  const [form, setForm] = useState<FeedbackFormRecord | null>(null);
  const [answers, setAnswers] = useState<Record<string, string | number>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    feedbackFormsApi
      .get(id)
      .then(setForm)
      .catch(() => setForm(null))
      .finally(() => setLoading(false));
  }, [id]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing = form?.questions.find((q) => q.required && q.type === 'choice' && !answers[q.id]);
    if (missing) {
      toast.warning('Answer every required question.');
      return;
    }
    setSubmitting(true);
    try {
      await feedbackFormsApi.submit(id, answers);
      toast.success('Thanks for your feedback!');
      setDone(true);
      setTimeout(() => router.push('/feedback'), 1200);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Submit failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Narrow>
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 w-full" />
      </Narrow>
    );
  }

  if (!form) {
    return (
      <Card>
        <CardContent>
          <p className="text-sm text-destructive">Form not found.</p>
        </CardContent>
      </Card>
    );
  }

  if (done || form.already_submitted) {
    return (
      <Narrow>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-success/15 text-success">
              <Star />
            </span>
            <p className="font-semibold">Thanks for your feedback!</p>
            <Button render={<Link href="/feedback" />} nativeButton={false} variant="outline">
              Back to forms
            </Button>
          </CardContent>
        </Card>
      </Narrow>
    );
  }

  return (
    <Narrow>
      <BackLink href="/feedback">Feedback</BackLink>
      <PageHeader title={title ?? form.title} description={form.description ?? undefined} />

      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {form.questions.map((q) => (
          <Card key={q.id}>
            <CardContent>
              <FieldGroup>
                <Field>
                  <FieldLabel>
                    {q.label}
                    {q.required ? <span className="ml-1 text-destructive">*</span> : null}
                  </FieldLabel>
                  {q.type === 'text' && (
                    <Textarea
                      value={String(answers[q.id] ?? '')}
                      onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                      required={q.required}
                    />
                  )}
                  {q.type === 'rating' && (
                    <RatingInput
                      value={Number(answers[q.id] ?? 0)}
                      onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
                    />
                  )}
                  {q.type === 'choice' && q.options && (
                    <OptionSelect
                      value={String(answers[q.id] ?? '')}
                      placeholder="Select…"
                      options={q.options.map((o) => ({ value: o, label: o }))}
                      onValueChange={(value) => setAnswers((a) => ({ ...a, [q.id]: value }))}
                    />
                  )}
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>
        ))}
        <Button type="submit" disabled={submitting} className="w-full">
          {submitting ? <Spinner data-icon="inline-start" /> : null}
          {submitting ? 'Submitting…' : 'Submit feedback'}
        </Button>
      </form>
    </Narrow>
  );
}
