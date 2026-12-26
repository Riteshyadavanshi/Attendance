'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { CadreZoneFilters, TrainingStatus, dateRange } from '@/components/training/shared';
import { Button } from '@/components/ui/button';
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
  const [dialog, setDialog] = useState<'schedule' | 'complete' | 'cancel' | 'csv' | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [completion, setCompletion] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const list = useQuery({
    queryKey: ['enrollments', page, status, search, cadre, zone],
    queryFn: () => trainingApi.enrollments({ page, limit: LIMIT, status, search, cadre, zone }),
  });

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
        title="Selections"
        description="Schedule dates, mark completion, or cancel. Employees cannot cancel after they select."
        actions={
          <>
            <Button variant="outline" onClick={() => setDialog('csv')}>
              Upload completion sheet
            </Button>
            <Button variant="outline" disabled={!selected.length} onClick={() => setDialog('schedule')}>
              Set dates
            </Button>
            <Button disabled={!selected.length} onClick={() => setDialog('complete')}>
              Mark complete
            </Button>
            <Button variant="destructive" disabled={!selected.length} onClick={() => setDialog('cancel')}>
              Cancel
            </Button>
          </>
        }
      />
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
            <EmptyState title="No selections match these filters" />
          ) : (
            <>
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

      <Modal open={dialog === 'cancel'} onClose={() => setDialog(null)} title="Cancel selections">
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
              {busy ? 'Saving…' : `Cancel ${selected.length}`}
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
