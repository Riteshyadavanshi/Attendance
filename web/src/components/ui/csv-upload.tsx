'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { DataTable, TableCell, TableRow } from '@/components/ui/data-table';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useToast } from '@/hooks/use-toast';
import { saveBlob, type RowError } from '@/lib/api';

type Result = { dry_run: boolean; error_count: number; errors: RowError[] };

/** Two steps: check the file first, then save. Nothing is written during the check. */
export function CsvUpload<T extends Result>({
  template,
  templateName,
  upload,
  summary,
  ready,
  saveLabel,
  onSaved,
}: {
  template: string;
  templateName: string;
  upload: (file: File, dryRun: boolean) => Promise<T>;
  summary: (result: T) => string;
  /** How many rows would be saved. */
  ready: (result: T) => number;
  saveLabel: string;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (dryRun: boolean) => {
    if (!file) return;
    setBusy(true);
    try {
      const data = await upload(file, dryRun);
      setResult(data);
      if (!dryRun) {
        toast.success(summary(data));
        onSaved();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  const checked = result?.dry_run === true;
  return (
    <div className="flex flex-col gap-4">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="csv-file">CSV file</FieldLabel>
          <Input
            id="csv-file"
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setResult(null);
            }}
          />
          <FieldDescription>Columns: {template.split('\n')[0].replace(/,/g, ', ')}</FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button variant={checked ? 'outline' : 'default'} disabled={!file || busy} onClick={() => run(true)}>
          {busy ? <Spinner data-icon="inline-start" /> : null}
          {busy ? 'Working…' : 'Check file'}
        </Button>
        {checked && (
          <Button disabled={busy || ready(result) === 0} onClick={() => run(false)}>
            {saveLabel}
          </Button>
        )}
        <Button
          variant="ghost"
          onClick={() => saveBlob(new Blob([template], { type: 'text/csv' }), templateName)}
        >
          <Download data-icon="inline-start" />
          Sample file
        </Button>
      </div>
      {result && (
        <p className="text-sm font-medium" role="status">
          {checked ? 'Check result: ' : 'Saved: '}
          {summary(result)}
        </p>
      )}
      {result && result.errors.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            {result.error_count} {result.error_count === 1 ? 'row has' : 'rows have'} a problem and
            will be skipped. Fix them in the file and upload it again.
            {result.error_count > result.errors.length && ` First ${result.errors.length} shown.`}
          </p>
          <DataTable head={['Row', 'SAP ID', 'Problem']}>
            {result.errors.map((error, index) => (
              <TableRow key={index}>
                <TableCell className="tabular-nums">{error.row}</TableCell>
                <TableCell>{error.sap_id || '—'}</TableCell>
                <TableCell>{error.message}</TableCell>
              </TableRow>
            ))}
          </DataTable>
        </div>
      )}
    </div>
  );
}
