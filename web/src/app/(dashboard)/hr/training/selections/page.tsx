'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { HowTo } from '@/components/layout/howto';
import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { CadreZoneFilters, TrainingStatus, dateRange } from '@/components/training/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { CsvUpload } from '@/components/ui/csv-upload';
import { DataTable, Pager, TableCell, TableRow } from '@/components/ui/data-table';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { OptionSelect } from '@/components/ui/option-select';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState, Loaded } from '@/components/ui/state';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { employeesApi } from '@/lib/api';
import { trainingApi } from '@/lib/training-api';

const LIMIT = 25;
const TEMPLATE = 'sap_id,training_title,completion_date\nEMP001,Advanced Excel for Office Work,2026-04-10\n';

export default function SelectionsPage() {
  const toast = useToast();
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('Open');
  const [search, setSearch] = useState('');
  const [cadre, setCadre] = useState('');
  const [zone, setZone] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const needsPick = selected.length === 0;
  const [dialog, setDialog] = useState<'schedule' | 'complete' | 'cancel' | 'csv' | 'assign' | null>(null);
  const [employeeId, setEmployeeId] = useState('');
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [trainingId, setTrainingId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [completion, setCompletion] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const list = useQuery({
    queryKey: ['enrollments', page, status, search, cadre, zone],
    queryFn: () =>
      trainingApi.enrollments({
        page,
        limit: LIMIT,
        status: status === 'All' ? undefined : status,
        search,
        cadre,
        zone,
      }),
  });
  const employees = useQuery({
    queryKey: ['employees-assign', employeeSearch],
    queryFn: () => employeesApi.list({ page: 1, limit: 100, search: employeeSearch || undefined }),
    enabled: dialog === 'assign',
  });
  const catalog = useQuery({ queryKey: ['hr-trainings'], queryFn: trainingApi.list });

  const refresh = async () => {
    setSelected([]);
    setDialog(null);
    await client.invalidateQueries({ queryKey: ['enrollments'] });
    await client.invalidateQueries({ queryKey: ['training-summary'] });
  };

  const run = async (action: () => Promise<{ updated: number; skipped: number; reasons?: string[] }>) => {
    setBusy(true);
    try {
      const result = await action();
      toast.success(`${result.updated} updated${result.skipped ? `, ${result.skipped} skipped` : ''}.`);
      if (result.reasons?.length) toast.warning(result.reasons.join(' '));
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  return (
    <HrGuard>
      <PageHeader
        title="Employee trainings"
        description="See who chose a course, assign a course, set dates, mark complete, or remove a choice."
        actions={
          <>
            <Button variant="outline" onClick={() => setDialog('assign')}>
              Assign a course
            </Button>
            <Button variant="outline" onClick={() => setDialog('csv')}>
              Upload completed list
            </Button>
            <Button variant="outline" disabled={needsPick} onClick={() => setDialog('schedule')}>
              Set dates
            </Button>
            <Button disabled={needsPick} onClick={() => setDialog('complete')}>
              Mark complete
            </Button>
            <Button variant="destructive" disabled={needsPick} onClick={() => setDialog('cancel')}>
              Remove
            </Button>
          </>
        }
      />
      <HowTo
        steps={[
          'To assign a course yourself, tap Assign a course and pick the employee and course.',
          'To set dates, complete, or remove: tick the box on one or more cards, then tap the matching button.',
          'The list starts with Open courses. Change Status to All or Completed to see finished ones.',
        ]}
      />
      <p className="text-sm text-muted-foreground">
        {needsPick
          ? 'Tick a person below before Set dates, Mark complete, or Remove.'
          : `${selected.length} selected. You can now set dates, mark complete, or remove.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          placeholder="Search name or SAP ID"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <OptionSelect
          aria-label="Status"
          className="w-40"
          value={status}
          placeholder="All"
          options={[
            { value: 'All', label: 'All' },
            { value: 'Open', label: 'Open' },
            { value: 'Selected', label: 'Selected' },
            { value: 'In_Progress', label: 'In progress' },
            { value: 'Completed', label: 'Completed' },
            { value: 'Cancelled', label: 'Cancelled' },
          ]}
          onValueChange={(next) => {
            setStatus(next);
            setPage(1);
          }}
        />
        <CadreZoneFilters
          cadre={cadre}
          zone={zone}
          onChange={(value) => {
            if (value.cadre !== undefined) setCadre(value.cadre);
            if (value.zone !== undefined) setZone(value.zone);
            setPage(1);
          }}
        />
      </div>
      <Loaded query={list}>
        {(data) =>
          data.items.length === 0 ? (
            <EmptyState title="No courses match these filters">
              If you expected names here, change Status to All. Open only shows courses that are not finished yet.
            </EmptyState>
          ) : (
            <>
              <div className="flex flex-col gap-3 md:hidden">
                {data.items.map((item) => (
                  <Card key={item.id}>
                    <CardContent className="flex items-start gap-3">
                      <Checkbox
                        checked={selected.includes(item.id)}
                        onCheckedChange={() => toggle(item.id)}
                        aria-label={`Select ${item.employee_name}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold">{item.employee_name}</p>
                            <p className="text-sm text-muted-foreground">
                              {item.sap_id}
                              {item.cadre ? ` · ${item.cadre}` : ''}
                              {item.zone ? ` · ${item.zone}` : ''}
                            </p>
                          </div>
                          <TrainingStatus status={item.status} />
                        </div>
                        <p className="mt-2">{item.title}</p>
                        <p className="text-sm text-muted-foreground">
                          {item.duration_days} days · {item.location}
                        </p>
                        <p className="text-sm text-muted-foreground">{dateRange(item.start_date, item.end_date)}</p>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <div className="hidden md:block">
                <DataTable head={['', 'Employee', 'Training', 'Dates', 'Status']}>
                  {data.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <Checkbox
                          checked={selected.includes(item.id)}
                          onCheckedChange={() => toggle(item.id)}
                          aria-label={`Select ${item.employee_name}`}
                        />
                      </TableCell>
                      <TableCell>
                        <p className="font-semibold">{item.employee_name}</p>
                        <p className="text-muted-foreground">
                          {item.sap_id}
                          {item.cadre ? ` · ${item.cadre}` : ''}
                          {item.zone ? ` · ${item.zone}` : ''}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p>{item.title}</p>
                        <p className="text-muted-foreground">
                          {item.duration_days} days · {item.location}
                        </p>
                      </TableCell>
                      <TableCell>{dateRange(item.start_date, item.end_date)}</TableCell>
                      <TableCell>
                        <TrainingStatus status={item.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </DataTable>
              </div>
              <Pager page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
            </>
          )
        }
      </Loaded>

      <Modal open={dialog === 'schedule'} onClose={() => setDialog(null)} title="Set training dates">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => trainingApi.schedule(selected, start, end || undefined));
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="schedule-start">Start date</FieldLabel>
              <Input id="schedule-start" type="date" required value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="schedule-end">End date</FieldLabel>
              <Input id="schedule-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
              <FieldDescription>Leave blank to use the course duration.</FieldDescription>
            </Field>
            <Button type="submit" disabled={busy}>
              {busy ? <Spinner data-icon="inline-start" /> : null}
              {busy ? 'Saving…' : `Schedule ${selected.length}`}
            </Button>
          </FieldGroup>
        </form>
      </Modal>

      <Modal open={dialog === 'complete'} onClose={() => setDialog(null)} title="Mark complete">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => trainingApi.complete(selected, completion || undefined));
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="completion-date">Completion date</FieldLabel>
              <Input id="completion-date" type="date" value={completion} onChange={(e) => setCompletion(e.target.value)} />
              <FieldDescription>Leave blank to use today.</FieldDescription>
            </Field>
            <Button type="submit" disabled={busy}>
              {busy ? <Spinner data-icon="inline-start" /> : null}
              {busy ? 'Saving…' : `Complete ${selected.length}`}
            </Button>
          </FieldGroup>
        </form>
      </Modal>

      <Modal open={dialog === 'assign'} onClose={() => setDialog(null)} title="Assign a course">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await trainingApi.assign(employeeId, trainingId);
              toast.success('Training assigned.');
              setEmployeeId('');
              setTrainingId('');
              await refresh();
            } catch (err) {
              toast.error(err instanceof Error ? err.message : 'Could not assign training');
            } finally {
              setBusy(false);
            }
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="assign-employee-search">Find employee</FieldLabel>
              <Input
                id="assign-employee-search"
                placeholder="Name or SAP ID"
                value={employeeSearch}
                onChange={(e) => {
                  setEmployeeSearch(e.target.value);
                  setEmployeeId('');
                }}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="assign-employee">Employee</FieldLabel>
              <OptionSelect
                id="assign-employee"
                value={employeeId}
                placeholder="Choose employee"
                options={(employees.data?.items ?? []).map((item) => ({
                  value: item.id,
                  label: `${item.full_name} · ${item.employee_code}`,
                }))}
                onValueChange={setEmployeeId}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="assign-training">Training</FieldLabel>
              <OptionSelect
                id="assign-training"
                value={trainingId}
                placeholder="Choose training"
                options={(catalog.data ?? [])
                  .filter((item) => item.status === 'Active')
                  .map((item) => ({ value: item.id, label: item.title }))}
                onValueChange={setTrainingId}
              />
            </Field>
            <Button type="submit" disabled={busy || !employeeId || !trainingId}>
              {busy ? <Spinner data-icon="inline-start" /> : null}
              {busy ? 'Saving…' : 'Assign'}
            </Button>
          </FieldGroup>
        </form>
      </Modal>

      <Modal open={dialog === 'cancel'} onClose={() => setDialog(null)} title="Remove selections">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => trainingApi.cancel(selected, reason.trim()));
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="cancel-reason">Reason</FieldLabel>
              <Textarea id="cancel-reason" required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <Button type="submit" variant="destructive" disabled={busy}>
              {busy ? <Spinner data-icon="inline-start" /> : null}
              {busy ? 'Saving…' : `Remove ${selected.length}`}
            </Button>
          </FieldGroup>
        </form>
      </Modal>

      <Modal open={dialog === 'csv'} onClose={() => setDialog(null)} title="Completion sheet" className="sm:max-w-2xl">
        <CsvUpload
          template={TEMPLATE}
          templateName="training-completions.csv"
          upload={trainingApi.completeCsv}
          summary={(result) => `${result.completed} completed, ${result.error_count} skipped`}
          ready={(result) => result.completed}
          saveLabel="Save completions"
          onSaved={refresh}
        />
      </Modal>
    </HrGuard>
  );
}
