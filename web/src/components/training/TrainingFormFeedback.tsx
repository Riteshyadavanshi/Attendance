'use client';

import { useQuery } from '@tanstack/react-query';
import { FileDown } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { OptionSelect } from '@/components/ui/option-select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useToast } from '@/hooks/use-toast';
import type { FeedbackFormPacket, FeedbackQuestion } from '@/lib/api';
import { downloadFeedbackFormPdf } from '@/lib/trainingFeedbackPdf';
import { trainingApi } from '@/lib/training-api';

function groupQuestions(questions: FeedbackQuestion[]) {
  const groups: { section: string; questions: FeedbackQuestion[] }[] = [];
  for (const question of questions) {
    const section = question.section?.trim() || '';
    const last = groups[groups.length - 1];
    if (last && last.section === section) last.questions.push(question);
    else groups.push({ section, questions: [question] });
  }
  return groups;
}

function ParticipantDetails({ packet }: { packet: FeedbackFormPacket }) {
  const duration = [
    packet.duration_days ? `${packet.duration_days} day${packet.duration_days === 1 ? '' : 's'}` : null,
    [packet.start_date, packet.end_date].filter(Boolean).join(' to ') || null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <dl className="grid gap-2 rounded-lg bg-muted px-3 py-3 text-sm sm:grid-cols-2">
      <div>
        <dt className="text-muted-foreground">Employee ID / SAP No</dt>
        <dd className="font-medium">{packet.employee_code || '—'}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Name of the participant</dt>
        <dd className="font-medium">{packet.employee_name || '—'}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Name of program and institute</dt>
        <dd className="font-medium">
          {[packet.training_title, packet.location].filter(Boolean).join(' · ') || '—'}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Programme duration</dt>
        <dd className="font-medium">{duration || '—'}</dd>
      </div>
    </dl>
  );
}

export function TrainingFormFeedback({
  enrollmentId,
  onSaved,
}: {
  enrollmentId: string;
  onSaved: () => void;
}) {
  const toast = useToast();
  const form = useQuery({
    queryKey: ['training-feedback-form', enrollmentId],
    queryFn: () => trainingApi.feedbackForm(enrollmentId),
  });
  const [answers, setAnswers] = useState<Record<string, string | number>>({});
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => groupQuestions(form.data?.questions ?? []), [form.data?.questions]);

  if (form.isLoading) return <p className="text-sm text-muted-foreground">Loading feedback form…</p>;
  if (form.error) {
    return (
      <p className="text-sm text-destructive">
        {form.error instanceof Error ? form.error.message : 'Could not load the form'}
      </p>
    );
  }
  if (!form.data) return null;

  const packet = form.data;
  const questions = packet.questions;

  const download = (filled: boolean) => {
    downloadFeedbackFormPdf({
      ...packet,
      answers: filled ? { ...packet.answers, ...answers } : {},
    });
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const missing = questions.find((q) => q.required && (answers[q.id] === undefined || answers[q.id] === ''));
        if (missing) {
          toast.warning('Answer every required question.');
          return;
        }
        setBusy(true);
        try {
          await trainingApi.submitFeedbackForm(enrollmentId, answers);
          toast.success('Feedback saved.');
          onSaved();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Could not save feedback');
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {packet.organization_name}
          </p>
          <p className="font-semibold">{packet.title}</p>
          <p className="text-sm text-muted-foreground">
            1 = Poor, 2 = Fair, 3 = Good, 4 = Very good, 5 = Excellent
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => download(false)}>
          <FileDown data-icon="inline-start" /> Download PDF
        </Button>
      </div>
      <ParticipantDetails packet={packet} />
      {groups.map((group) => (
        <div key={group.section || group.questions[0]?.id} className="flex flex-col gap-3">
          {group.section ? <p className="font-semibold">{group.section}</p> : null}
          {group.questions.map((q) => (
            <FieldGroup key={q.id}>
              <Field>
                <FieldLabel>
                  {q.label}
                  {q.required ? <span className="ml-1 text-destructive">*</span> : null}
                </FieldLabel>
                {q.type === 'text' && q.id === 'signature' && (
                  <Input
                    value={String(answers[q.id] ?? '')}
                    onChange={(e) => setAnswers((current) => ({ ...current, [q.id]: e.target.value }))}
                  />
                )}
                {q.type === 'text' && q.id !== 'signature' && (
                  <Textarea
                    value={String(answers[q.id] ?? '')}
                    onChange={(e) => setAnswers((current) => ({ ...current, [q.id]: e.target.value }))}
                  />
                )}
                {q.type === 'rating' && (
                  <ToggleGroup
                    aria-label={q.label}
                    variant="outline"
                    value={answers[q.id] ? [String(answers[q.id])] : []}
                    onValueChange={(next) =>
                      setAnswers((current) => ({ ...current, [q.id]: Number(next[0] ?? 0) }))
                    }
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <ToggleGroupItem key={n} value={String(n)} aria-label={`${n} out of 5`}>
                        {n}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                )}
                {q.type === 'choice' && q.options && (
                  <OptionSelect
                    value={String(answers[q.id] ?? '')}
                    placeholder="Select…"
                    options={q.options.map((option) => ({ value: option, label: option }))}
                    onValueChange={(value) => setAnswers((current) => ({ ...current, [q.id]: value }))}
                  />
                )}
              </Field>
            </FieldGroup>
          ))}
        </div>
      ))}
      <Button type="submit" disabled={busy} className="self-start">
        {busy ? <Spinner data-icon="inline-start" /> : null}
        {busy ? 'Saving…' : 'Submit feedback'}
      </Button>
    </form>
  );
}

export async function downloadEnrollmentFeedbackPdf(enrollmentId: string) {
  const packet = await trainingApi.feedbackForm(enrollmentId);
  downloadFeedbackFormPdf(packet);
}
