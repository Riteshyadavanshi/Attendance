'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useToast } from '@/hooks/use-toast';
import { trainingApi } from '@/lib/training-api';

export function FeedbackForm({
  enrollmentId,
  onSaved,
}: {
  enrollmentId: string;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [comments, setComments] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (rating < 1) {
          toast.warning('Choose a rating from 1 to 5.');
          return;
        }
        setBusy(true);
        try {
          await trainingApi.submitFeedback(enrollmentId, rating, comments.trim());
          toast.success('Feedback saved.');
          onSaved();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Could not save feedback');
        } finally {
          setBusy(false);
        }
      }}
    >
      <FieldGroup>
        <p className="text-sm text-muted-foreground">Tap a number from 1 to 5, add a comment if you want, then submit.</p>
        <Field>
          <FieldLabel>How useful was this training?</FieldLabel>
          <ToggleGroup
            aria-label="Rating"
            variant="outline"
            value={rating ? [String(rating)] : []}
            onValueChange={(next) => setRating(Number(next[0] ?? 0))}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <ToggleGroupItem key={n} value={String(n)} aria-label={`${n} out of 5`}>
                {n}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
        <Field>
          <FieldLabel htmlFor="feedback-comments">Comments</FieldLabel>
          <Textarea id="feedback-comments" value={comments} onChange={(e) => setComments(e.target.value)} maxLength={2000} />
          <FieldDescription>Optional</FieldDescription>
        </Field>
        <Button type="submit" disabled={busy} className="self-start">
          {busy ? <Spinner data-icon="inline-start" /> : null}
          {busy ? 'Saving…' : 'Submit feedback'}
        </Button>
      </FieldGroup>
    </form>
  );
}
