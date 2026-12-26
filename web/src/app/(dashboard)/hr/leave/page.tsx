'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { DataTable, TableCell, TableRow } from '@/components/ui/data-table';
import { EmptyState, Loaded } from '@/components/ui/state';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/hooks/use-toast';
import { leaveApi } from '@/lib/api';
import { formatDate, formatStatus } from '@/lib/format';

export default function HrLeavePage() {
  const toast = useToast();
  const client = useQueryClient();
  const leaves = useQuery({ queryKey: ['leave'], queryFn: leaveApi.list });

  const decide = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await leaveApi.decide(id, status);
      toast.success(status === 'approved' ? 'Leave approved.' : 'Leave rejected.');
      await client.invalidateQueries({ queryKey: ['leave'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update leave');
    }
  };

  return (
    <HrGuard>
      <PageHeader title="Leave requests" description="Approve or reject requests from employees." />
      <Loaded query={leaves}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No leave requests" />
          ) : (
            <DataTable head={['Employee', 'Type', 'Dates', 'Reason', 'Status', '']}>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <p className="font-semibold">{item.employee_name}</p>
                    <p className="text-muted-foreground">{item.sap_id}</p>
                  </TableCell>
                  <TableCell>{item.leave_type}</TableCell>
                  <TableCell>
                    {formatDate(item.start_date)} – {formatDate(item.end_date)}
                  </TableCell>
                  <TableCell>{item.reason || '—'}</TableCell>
                  <TableCell>
                    <StatusBadge tone={item.status === 'approved' ? 'success' : item.status === 'rejected' ? 'danger' : 'warning'}>
                      {formatStatus(item.status)}
                    </StatusBadge>
                  </TableCell>
                  <TableCell>
                    {item.status === 'pending' && (
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => decide(item.id, 'approved')}>
                          Approve
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => decide(item.id, 'rejected')}>
                          Reject
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </DataTable>
          )
        }
      </Loaded>
    </HrGuard>
  );
}
