'use client';

import { useQuery } from '@tanstack/react-query';
import { FileDown } from 'lucide-react';
import { useState } from 'react';

import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { CadreZoneFilters, Stars } from '@/components/training/shared';
import { Button } from '@/components/ui/button';
import { DataTable, Pager, TableCell, TableRow } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { EmptyState, Loaded } from '@/components/ui/state';
import { useToast } from '@/hooks/use-toast';
import { formatDate } from '@/lib/format';
import { trainingApi, trainingReportsApi } from '@/lib/training-api';
import { downloadFeedbackFormPdf } from '@/lib/trainingFeedbackPdf';

const LIMIT = 25;

export default function TrainingFeedbackPage() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [cadre, setCadre] = useState('');
  const [zone, setZone] = useState('');
  const query = { page, limit: LIMIT, search, cadre: cadre || undefined, zone: zone || undefined };
  const list = useQuery({
    queryKey: ['training-feedback', query],
    queryFn: () => trainingReportsApi.feedback(query),
  });

  return (
    <HrGuard>
      <PageHeader
        title="Training feedback"
        description="Ratings unlock only after HR marks a training complete."
        actions={
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await trainingReportsApi.export('feedback', query);
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Download failed');
              }
            }}
          >
            Download CSV
          </Button>
        }
      />
      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          placeholder="Search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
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
            <EmptyState title="No feedback yet" />
          ) : (
            <>
              <DataTable head={['Employee', 'Training', 'Rating', 'Comments', 'Date', '']}>
                {data.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <p className="font-semibold">{item.employee_name}</p>
                      <p className="text-muted-foreground">{item.sap_id}</p>
                    </TableCell>
                    <TableCell>{item.title}</TableCell>
                    <TableCell>{item.feedback ? <Stars rating={item.feedback.rating} /> : '—'}</TableCell>
                    <TableCell className="max-w-sm whitespace-normal">{item.feedback?.comments || '—'}</TableCell>
                    <TableCell>{formatDate(item.feedback?.submitted_at)}</TableCell>
                    <TableCell>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          try {
                            const packet = await trainingApi.feedbackForm(item.id);
                            downloadFeedbackFormPdf(packet);
                            toast.success('Feedback form PDF downloaded.');
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : 'Could not download PDF');
                          }
                        }}
                      >
                        <FileDown data-icon="inline-start" /> PDF
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </DataTable>
              <Pager page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
            </>
          )
        }
      </Loaded>
    </HrGuard>
  );
}
