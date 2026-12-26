'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { HrGuard } from '@/components/layout/HrGuard';
import { BackLink, PageHeader } from '@/components/layout/page';
import { DaysTracker, Stars, TrainingStatus } from '@/components/training/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Loaded } from '@/components/ui/state';
import { useToast } from '@/hooks/use-toast';
import { employeesApi, type EmployeeDetail } from '@/lib/api';

function EmployeeEditor({ id, data }: { id: string; data: EmployeeDetail }) {
  const toast = useToast();
  const client = useQueryClient();
  const employee = data.employee;
  const [form, setForm] = useState({
    full_name: employee.full_name,
    cadre: employee.cadre ?? '',
    zone: employee.zone ?? '',
    workplace: employee.workplace ?? '',
    designation: employee.designation ?? '',
    mobile: employee.mobile ?? '',
  });
  const [busy, setBusy] = useState(false);

  const refresh = () => client.invalidateQueries({ queryKey: ['employee', id] });

  return (
    <>
      <PageHeader
        title={employee.full_name}
        description={`SAP ID ${employee.employee_code}`}
        actions={
          <Button
            variant={employee.is_active ? 'destructive' : 'default'}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await employeesApi.update(id, { is_active: !employee.is_active });
                toast.success(employee.is_active ? 'Account deactivated.' : 'Account restored.');
                await refresh();
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Could not update');
              } finally {
                setBusy(false);
              }
            }}
          >
            {employee.is_active ? 'Deactivate' : 'Restore'}
          </Button>
        }
      />
      <Card>
        <CardContent>
          <DaysTracker progress={data.progress} />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await employeesApi.update(id, form);
                toast.success('Employee updated.');
                await refresh();
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Could not save');
              } finally {
                setBusy(false);
              }
            }}
          >
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ['full_name', 'Full name'],
                  ['cadre', 'Cadre'],
                  ['zone', 'Zone'],
                  ['workplace', 'Workplace'],
                  ['designation', 'Designation'],
                  ['mobile', 'Mobile'],
                ] as const
              ).map(([key, label]) => (
                <Field key={key}>
                  <FieldLabel htmlFor={key}>{label}</FieldLabel>
                  <Input
                    id={key}
                    required={key === 'full_name'}
                    value={form[key]}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  />
                </Field>
              ))}
              <Button type="submit" disabled={busy} className="self-start">
                {busy ? <Spinner data-icon="inline-start" /> : null}
                {busy ? 'Saving…' : 'Save details'}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Training history</h2>
        {data.trainings.length === 0 ? (
          <Card>
            <CardContent>
              <p className="text-sm text-muted-foreground">No trainings selected yet.</p>
            </CardContent>
          </Card>
        ) : (
          data.trainings.map((item) => (
            <Card key={item.id}>
              <CardContent className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{item.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {item.location} · {item.duration_days} days
                  </p>
                  {item.feedback && (
                    <div className="mt-2">
                      <Stars rating={item.feedback.rating} />
                    </div>
                  )}
                </div>
                <TrainingStatus status={item.status} />
              </CardContent>
            </Card>
          ))
        )}
      </section>
    </>
  );
}

export default function EmployeeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const detail = useQuery({ queryKey: ['employee', id], queryFn: () => employeesApi.get(id) });

  return (
    <HrGuard>
      <BackLink href="/hr/employees">Employees</BackLink>
      <Loaded query={detail} rows={3}>
        {(data) => <EmployeeEditor key={data.employee.id} id={id} data={data} />}
      </Loaded>
    </HrGuard>
  );
}
