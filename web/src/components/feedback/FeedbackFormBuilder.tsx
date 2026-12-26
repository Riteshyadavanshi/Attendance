'use client';

import {
  ArrowDown,
  ArrowUp,
  CircleDot,
  GripVertical,
  ListChecks,
  Plus,
  Star,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { useState } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { IconTooltip } from '@/components/ui/icon-tooltip';
import { OptionSelect } from '@/components/ui/option-select';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import type { FeedbackQuestion } from '@/lib/api';
import { cn } from '@/lib/utils';

type QType = FeedbackQuestion['type'];

const TYPE_META: Record<QType, { label: string; icon: React.ComponentType; hint: string }> = {
  rating: { label: 'Rating (1–5)', icon: Star, hint: 'Star scale from 1 to 5' },
  text: { label: 'Short / long text', icon: Type, hint: 'Free text answer' },
  choice: { label: 'Multiple choice', icon: ListChecks, hint: 'Pick one option' },
};

function makeQuestion(type: QType): FeedbackQuestion {
  return {
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    label: '',
    required: true,
    options: type === 'choice' ? ['Option 1', 'Option 2'] : undefined,
  };
}

export type FeedbackFormDraft = {
  title: string;
  description: string;
  questions: FeedbackQuestion[];
};

function QuestionPreview({ question }: { question: FeedbackQuestion }) {
  if (question.type === 'rating') {
    return (
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} className="size-5 text-muted-foreground/50" />
        ))}
      </div>
    );
  }
  if (question.type === 'text') {
    return <div className="h-9 w-full rounded-lg border border-dashed border-border bg-muted/40" />;
  }
  return (
    <div className="flex flex-col gap-1.5">
      {(question.options ?? []).map((opt, i) => (
        <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
          <CircleDot /> {opt || `Option ${i + 1}`}
        </div>
      ))}
    </div>
  );
}

function QuestionEditor({
  question,
  index,
  total,
  onChange,
  onRemove,
  onMove,
}: {
  question: FeedbackQuestion;
  index: number;
  total: number;
  onChange: (patch: Partial<FeedbackQuestion>) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const Meta = TYPE_META[question.type];

  const setType = (type: QType) => {
    onChange({
      type,
      options: type === 'choice' ? question.options ?? ['Option 1', 'Option 2'] : undefined,
    });
  };

  const updateOption = (i: number, value: string) => {
    const options = [...(question.options ?? [])];
    options[i] = value;
    onChange({ options });
  };

  const addOption = () =>
    onChange({ options: [...(question.options ?? []), `Option ${(question.options?.length ?? 0) + 1}`] });

  const removeOption = (i: number) =>
    onChange({ options: (question.options ?? []).filter((_, idx) => idx !== i) });

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <GripVertical className="text-muted-foreground" />
          <Badge>
            <Meta.icon data-icon="inline-start" /> Q{index + 1}
          </Badge>
          <span className="text-xs text-muted-foreground">{Meta.hint}</span>
          <div className="ml-auto flex items-center gap-1">
            <IconTooltip label="Move up" disabled={index === 0}>
              <Button type="button" variant="ghost" size="icon" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move up">
                <ArrowUp />
              </Button>
            </IconTooltip>
            <IconTooltip label="Move down" disabled={index === total - 1}>
              <Button type="button" variant="ghost" size="icon" onClick={() => onMove(1)} disabled={index === total - 1} aria-label="Move down">
                <ArrowDown />
              </Button>
            </IconTooltip>
            <IconTooltip label="Delete question" disabled={total === 1}>
              <Button type="button" variant="ghost" size="icon" onClick={onRemove} disabled={total === 1} aria-label="Delete question">
                <Trash2 />
              </Button>
            </IconTooltip>
          </div>
        </div>

        <FieldGroup className="grid gap-4 sm:grid-cols-[1fr_200px]">
          <Field>
            <FieldLabel htmlFor={`question-${question.id}`}>Question</FieldLabel>
            <Input
              id={`question-${question.id}`}
              value={question.label}
              placeholder="e.g. How satisfied were you?"
              onChange={(e) => onChange({ label: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`type-${question.id}`}>Type</FieldLabel>
            <OptionSelect
              id={`type-${question.id}`}
              value={question.type}
              options={(Object.keys(TYPE_META) as QType[]).map((t) => ({ value: t, label: TYPE_META[t].label }))}
              onValueChange={(type) => setType(type as QType)}
            />
          </Field>
        </FieldGroup>

        {question.type === 'choice' && (
          <Field>
            <FieldLabel>Options</FieldLabel>
            <div className="flex flex-col gap-2">
              {(question.options ?? []).map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <CircleDot className="shrink-0 text-muted-foreground" />
                  <Input value={opt} onChange={(e) => updateOption(i, e.target.value)} />
                  <IconTooltip label="Remove option" disabled={(question.options?.length ?? 0) <= 2}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeOption(i)}
                      disabled={(question.options?.length ?? 0) <= 2}
                      aria-label="Remove option"
                    >
                      <X />
                    </Button>
                  </IconTooltip>
                </div>
              ))}
              <Button type="button" variant="ghost" size="sm" onClick={addOption} className="self-start">
                <Plus data-icon="inline-start" /> Add option
              </Button>
            </div>
          </Field>
        )}

        <Field orientation="horizontal">
          <FieldLabel htmlFor={`required-${question.id}`}>Required</FieldLabel>
          <Switch id={`required-${question.id}`} checked={question.required} onCheckedChange={(v) => onChange({ required: v })} />
        </Field>
        <div className="rounded-lg border border-border p-3">
          <p className="mb-2 text-sm font-medium">
            {question.label || 'Untitled question'}
            {question.required && <span className="ml-1 text-destructive">*</span>}
          </p>
          <QuestionPreview question={question} />
        </div>
      </CardContent>
    </Card>
  );
}

export function FeedbackFormBuilder({
  initial,
  submitLabel = 'Publish form',
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: FeedbackFormDraft;
  submitLabel?: string;
  submitting?: boolean;
  error?: string | null;
  onSubmit: (draft: FeedbackFormDraft) => void;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [questions, setQuestions] = useState<FeedbackQuestion[]>(
    initial?.questions?.length ? initial.questions : [makeQuestion('rating')],
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const patchQuestion = (id: string, patch: Partial<FeedbackQuestion>) =>
    setQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, ...patch } : q)));

  const removeQuestion = (id: string) =>
    setQuestions((qs) => (qs.length > 1 ? qs.filter((q) => q.id !== id) : qs));

  const moveQuestion = (index: number, dir: -1 | 1) =>
    setQuestions((qs) => {
      const next = [...qs];
      const target = index + dir;
      if (target < 0 || target >= next.length) return qs;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const addQuestion = (type: QType) => setQuestions((qs) => [...qs, makeQuestion(type)]);

  const handleSubmit = () => {
    if (!title.trim()) {
      setLocalError('Add a form title.');
      return;
    }
    if (questions.some((q) => !q.label.trim())) {
      setLocalError('Every question needs a label.');
      return;
    }
    if (questions.some((q) => q.type === 'choice' && (q.options ?? []).some((o) => !o.trim()))) {
      setLocalError('Choice options cannot be empty.');
      return;
    }
    setLocalError(null);
    onSubmit({ title: title.trim(), description: description.trim(), questions });
  };

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="form-title">Form title</FieldLabel>
              <Input id="form-title" value={title} placeholder="Untitled feedback form" onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="form-description">Description</FieldLabel>
              <Textarea id="form-description" value={description} placeholder="What is this form about?" onChange={(e) => setDescription(e.target.value)} />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3">
        {questions.map((q, i) => (
          <QuestionEditor
            key={q.id}
            question={q}
            index={i}
            total={questions.length}
            onChange={(patch) => patchQuestion(q.id, patch)}
            onRemove={() => removeQuestion(q.id)}
            onMove={(dir) => moveQuestion(i, dir)}
          />
        ))}
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3">
          <p className="text-sm font-medium text-muted-foreground">Add a question</p>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(TYPE_META) as QType[]).map((t) => {
              const Meta = TYPE_META[t];
              return (
                <Button key={t} type="button" variant="outline" size="sm" onClick={() => addQuestion(t)}>
                  <Meta.icon data-icon="inline-start" /> {Meta.label}
                </Button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {(localError || error) && (
        <Alert variant="destructive">
          <AlertDescription>{localError || error}</AlertDescription>
        </Alert>
      )}

      <div className={cn('flex gap-2', onCancel ? 'justify-between' : 'justify-end')}>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
        )}
        <Button type="button" onClick={handleSubmit} disabled={submitting}>
          {submitting ? <Spinner data-icon="inline-start" /> : null}
          {submitting ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </div>
  );
}
