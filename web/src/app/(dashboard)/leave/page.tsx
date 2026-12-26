'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { PageHeader } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { OptionSelect } from '@/components/ui/option-select';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState, Loaded } from '@/components/ui/state';
import { StatusBadge } from '@/components/ui/status-badge';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { leaveApi } from '@/lib/api';
import { formatDate, formatStatus } from '@/lib/format';

const TYPES = ['Casual', 'Sick', 'Earned', 'Other'];

function leaveTone(status: string): 'success' | 'danger' | 'warning' {
  if (status === 'approved') return 'success';
  if (status === 'rejected') return 'danger';
  return 'warning';
}

export default function LeavePage() {
  const toast = useToast();
  const client = useQueryClient();
  const leaves = useQuery({ queryKey: ['leave'], queryFn: leaveApi.list });
  const [form, setForm] = useState({ leave_type: 'Casual', start_date: '', end_date: '', reason: '' });
  const [busy, setBusy] = useState(false);

  return (
    <>
      <PageHeader title="Leave" description="Apply for leave and follow the request until HR decides." />
      <Card>
        <CardContent>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await leaveApi.apply(form);
                toast.success('Leave request sent.');
                setForm({ leave_type: 'Casual', start_date: '', end_date: '', reason: '' });
                await client.invalidateQueries({ queryKey: ['leave'] });
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Could not apply');
              } finally {
                setBusy(false);
              }
            }}
          >
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="leave-type">Type</FieldLabel>
                <OptionSelect
                  id="leave-type"
                  value={form.leave_type}
                  options={TYPES.map((type) => ({ value: type, label: type }))}
                  onValueChange={(leave_type) => setForm({ ...form, leave_type })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="leave-from">From</FieldLabel>
                <Input id="leave-from" type="date" required value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="leave-to">To</FieldLabel>
                <Input id="leave-to" type="date" required value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
              </Field>
              <Field className="sm:col-span-2">
                <FieldLabel htmlFor="leave-reason">Reason</FieldLabel>
                <Textarea id="leave-reason" required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
              </Field>
              <Button type="submit" disabled={busy} className="self-start">
                {busy ? <Spinner data-icon="inline-start" /> : null}
                {busy ? 'Sending…' : 'Apply'}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      <Loaded query={leaves}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No leave requests yet" />
          ) : (
            <div className="flex flex-col gap-2">
              {items.map((item) => (
                <Card key={item.id}>
                  <CardContent className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{item.leave_type}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatDate(item.start_date)} – {formatDate(item.end_date)}
                      </p>
                      {item.reason && <p className="mt-1 text-sm">{item.reason}</p>}
                    </div>
                    <StatusBadge tone={leaveTone(item.status)}>{formatStatus(item.status)}</StatusBadge>
                  </CardContent>
                </Card>
              ))}
            </div>
          )
        }
      </Loaded>
    </>
  );
}
