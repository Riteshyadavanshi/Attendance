'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { HowTo } from '@/components/layout/howto';
import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, TableCell, TableRow } from '@/components/ui/data-table';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { OptionSelect } from '@/components/ui/option-select';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState, Loaded } from '@/components/ui/state';
import { StatusBadge } from '@/components/ui/status-badge';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { feedbackFormsApi } from '@/lib/api';
import { CATEGORIES, trainingApi, type Training, type TrainingInput } from '@/lib/training-api';

const EMPTY: TrainingInput = {
  title: '',
  category: 'Technical/Functional',
  description: '',
  duration_days: 1,
  location: '',
  status: 'Active',
  feedback_form_id: null,
};

export default function HrTrainingCatalogPage() {
  const toast = useToast();
  const client = useQueryClient();
  const list = useQuery({ queryKey: ['hr-trainings'], queryFn: trainingApi.list });
  const forms = useQuery({
    queryKey: ['feedback-forms'],
    queryFn: () => feedbackFormsApi.listHr(1, 100),
  });
  const [editing, setEditing] = useState<Training | null | 'new'>(null);
  const [form, setForm] = useState<TrainingInput>(EMPTY);
  const [busy, setBusy] = useState(false);
  const defaultFormId = forms.data?.items.find((item) => item.is_default)?.id ?? null;

  useEffect(() => {
    if (editing === 'new' && defaultFormId && !form.feedback_form_id) {
      setForm((current) => ({ ...current, feedback_form_id: defaultFormId }));
    }
  }, [defaultFormId, editing, form.feedback_form_id]);

  const open = (item?: Training) => {
    setForm(
      item
        ? {
            title: item.title,
            category: item.category,
            description: item.description,
            duration_days: item.duration_days,
            location: item.location ?? '',
            status: item.status,
            feedback_form_id: item.feedback_form_id ?? defaultFormId,
          }
        : { ...EMPTY, feedback_form_id: defaultFormId },
    );
    setEditing(item ?? 'new');
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (editing === 'new') await trainingApi.create(form);
      else if (editing) await trainingApi.update(editing.id, form);
      toast.success(editing === 'new' ? 'Training added.' : 'Training updated.');
      setEditing(null);
      await client.invalidateQueries({ queryKey: ['hr-trainings'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <HrGuard>
      <PageHeader
        title="Course list"
        description="Add the courses employees can choose. Days and place stay hidden until they choose."
        actions={<Button onClick={() => open()}>Add a course</Button>}
      />
      <HowTo
        steps={[
          'The default Training Feedback Form is attached to each course. You can download it as PDF from Feedback forms.',
          'Tap Add a course. Fill title, days, and place. Change the feedback form only if you need a different one.',
          'Employees choose from this list. Then go to Trainings to set dates and mark complete.',
        ]}
      />
      <Loaded query={list}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState
              title="No courses yet"
              action={<Button onClick={() => open()}>Add a course</Button>}
            >
              Add the first course so employees can choose it.
            </EmptyState>
          ) : (
            <>
              <div className="flex flex-col gap-3 md:hidden">
                {items.map((item) => (
                  <Card key={item.id}>
                    <CardContent className="flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold">{item.title}</p>
                          <p className="text-sm text-muted-foreground">{item.description}</p>
                        </div>
                        <StatusBadge tone={item.status === 'Active' ? 'success' : 'muted'}>{item.status}</StatusBadge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {item.category} · {item.duration_days} days · {item.location}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {item.open_count} open · {item.completed_count} completed
                      </p>
                      <Button variant="outline" onClick={() => open(item)}>
                        Edit
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <div className="hidden md:block">
                <DataTable head={['Training', 'Category', 'Days', 'Location', 'Open', 'Completed', 'Status', '']}>
                  {items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <p className="font-semibold">{item.title}</p>
                        <p className="max-w-xs truncate text-muted-foreground">{item.description}</p>
                      </TableCell>
                      <TableCell>{item.category}</TableCell>
                      <TableCell className="tabular-nums">{item.duration_days}</TableCell>
                      <TableCell>{item.location}</TableCell>
                      <TableCell className="tabular-nums">{item.open_count}</TableCell>
                      <TableCell className="tabular-nums">{item.completed_count}</TableCell>
                      <TableCell>
                        <StatusBadge tone={item.status === 'Active' ? 'success' : 'muted'}>{item.status}</StatusBadge>
                      </TableCell>
                      <TableCell>
                        <Button variant="outline" size="sm" onClick={() => open(item)}>
                          Edit
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </DataTable>
              </div>
            </>
          )
        }
      </Loaded>
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add training' : 'Edit training'}
      >
        <form onSubmit={save}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="training-title">Title</FieldLabel>
              <Input id="training-title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field>
              <FieldLabel htmlFor="training-category">Category</FieldLabel>
              <OptionSelect
                id="training-category"
                value={form.category}
                options={CATEGORIES.map((name) => ({ value: name, label: name }))}
                onValueChange={(category) => setForm({ ...form, category: category as TrainingInput['category'] })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="training-description">Description</FieldLabel>
              <Textarea id="training-description" value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="training-days">Duration (days)</FieldLabel>
                <Input
                  id="training-days"
                  type="number"
                  min={1}
                  max={60}
                  required
                  value={form.duration_days}
                  onChange={(e) => setForm({ ...form, duration_days: Number(e.target.value) })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="training-location">Location</FieldLabel>
                <Input id="training-location" required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="training-feedback-form">Feedback form</FieldLabel>
              <OptionSelect
                id="training-feedback-form"
                value={form.feedback_form_id ?? ''}
                placeholder="Training Feedback Form"
                options={[
                  ...(forms.data?.items ?? []).map((item) => ({
                    value: item.id,
                    label: item.is_default ? `${item.title} (default)` : item.title,
                  })),
                ]}
                onValueChange={(feedback_form_id) =>
                  setForm({ ...form, feedback_form_id: feedback_form_id || null })
                }
              />
              <FieldDescription>
                After you mark the course complete, the employee fills this form. The default is the Training Feedback Form.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="training-status">Status</FieldLabel>
              <OptionSelect
                id="training-status"
                value={form.status}
                options={[
                  { value: 'Active', label: 'Active' },
                  { value: 'Archived', label: 'Archived' },
                ]}
                onValueChange={(status) => setForm({ ...form, status: status as TrainingInput['status'] })}
              />
            </Field>
            <Button type="submit" disabled={busy}>
              {busy ? <Spinner data-icon="inline-start" /> : null}
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </FieldGroup>
        </form>
      </Modal>
    </HrGuard>
  );
}
