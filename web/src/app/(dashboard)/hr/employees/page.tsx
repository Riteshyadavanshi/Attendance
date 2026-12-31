'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { CadreZoneFilters } from '@/components/training/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CsvUpload } from '@/components/ui/csv-upload';
import { DataTable, Pager, TableCell, TableRow } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { EmptyState, Loaded } from '@/components/ui/state';
import { StatusBadge } from '@/components/ui/status-badge';
import { employeesApi } from '@/lib/api';

const LIMIT = 20;
const TEMPLATE =
  'sap_id,full_name,email,mobile_number,workplace,zone,cadre\nEMP007,Anita Patil,anita@demo.com,9876543210,Pune Zonal Office,Pune,IT\n';

export default function EmployeeListPage() {
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [cadre, setCadre] = useState('');
  const [zone, setZone] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const filters = { page, limit: LIMIT, search, cadre: cadre || undefined, zone: zone || undefined };
  const list = useQuery({
    queryKey: ['employees', filters],
    queryFn: () => employeesApi.list(filters),
  });

  return (
    <HrGuard>
      <PageHeader
        title="People"
        description="Find an employee, add a new person, or import a list. Open a card to see their details."
        actions={
          <>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              Import list
            </Button>
            <Button render={<Link href="/hr/employees/register" />} nativeButton={false}>
              Add person
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          placeholder="Search name, SAP ID, or email"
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
            <EmptyState title="No employees match these filters" />
          ) : (
            <>
              <div className="flex flex-col gap-3 md:hidden">
                {data.items.map((item) => (
                  <Card key={item.id}>
                    <CardContent className="flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold">{item.full_name}</p>
                          <p className="text-sm text-muted-foreground">{item.employee_code}</p>
                        </div>
                        <StatusBadge tone={item.is_activated ? 'success' : 'warning'}>
                          {item.is_activated ? 'Active' : 'Not activated'}
                        </StatusBadge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {item.cadre || 'No cadre'} · {item.zone || 'No zone'}
                      </p>
                      <Button render={<Link href={`/hr/employees/${item.id}`} />} nativeButton={false} variant="outline">
                        Open
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <div className="hidden md:block">
                <DataTable head={['SAP ID', 'Name', 'Cadre', 'Zone', 'Account', '']}>
                  {data.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono">{item.employee_code}</TableCell>
                      <TableCell>
                        <p className="font-semibold">{item.full_name}</p>
                        <p className="text-muted-foreground">{item.email}</p>
                      </TableCell>
                      <TableCell>{item.cadre || '—'}</TableCell>
                      <TableCell>{item.zone || '—'}</TableCell>
                      <TableCell>
                        <StatusBadge tone={item.is_activated ? 'success' : 'warning'}>
                          {item.is_activated ? 'Active' : 'Not activated'}
                        </StatusBadge>
                      </TableCell>
                      <TableCell>
                        <Button render={<Link href={`/hr/employees/${item.id}`} />} nativeButton={false} variant="link" size="sm">
                          Open
                        </Button>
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
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import employees" className="sm:max-w-2xl">
        <p className="text-sm text-muted-foreground">
          New people activate their account by email. Existing SAP IDs are updated.
        </p>
        <CsvUpload
          template={TEMPLATE}
          templateName="employees.csv"
          upload={employeesApi.importCsv}
          summary={(result) =>
            `${result.created} created, ${result.updated} updated, ${result.unchanged} unchanged, ${result.error_count} skipped`
          }
          ready={(result) => result.created + result.updated}
          saveLabel="Save import"
          onSaved={() => {
            client.invalidateQueries({ queryKey: ['employees'] });
            setImportOpen(false);
          }}
        />
      </Modal>
    </HrGuard>
  );
}
