'use client';

import { useQuery } from '@tanstack/react-query';

import { PageHeader } from '@/components/layout/page';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Loaded } from '@/components/ui/state';
import { StatusBadge } from '@/components/ui/status-badge';
import { employeesApi, faceApi } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-4 py-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        <div className="text-right font-semibold">{value || '—'}</div>
      </div>
      <Separator />
    </div>
  );
}

export default function ProfilePage() {
  const user = useAuthStore((s) => s.user);
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: employeesApi.me,
    enabled: Boolean(user?.employee_id),
  });
  const face = useQuery({ queryKey: ['face-status'], queryFn: faceApi.status, enabled: Boolean(user?.employee_id) });

  return (
    <>
      <PageHeader title="Profile" description="Your SAP ID and office details." />
      <Card>
        <CardContent>
          <Row label="Name" value={user?.full_name} />
          <Row label="Email" value={user?.email} />
          <Row label="Roles" value={<span className="capitalize">{user?.roles?.join(', ')}</span>} />
          {user?.employee_id && (
            <Loaded query={profile} rows={2}>
              {(data) => (
                <>
                  <Row label="SAP ID" value={data.employee_code} />
                  <Row label="Cadre" value={data.cadre} />
                  <Row label="Zone" value={data.zone} />
                  <Row label="Workplace" value={data.workplace} />
                  <Row label="Designation" value={data.designation} />
                  <Row label="Mobile" value={data.mobile} />
                  <Row
                    label="Face enrolled"
                    value={face.data?.face_enrolled ? <StatusBadge tone="success">Yes</StatusBadge> : <StatusBadge tone="muted">No</StatusBadge>}
                  />
                </>
              )}
            </Loaded>
          )}
        </CardContent>
      </Card>
    </>
  );
}
