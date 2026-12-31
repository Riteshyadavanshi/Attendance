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
      <PageHeader title="My profile" description="These details come from HR. SAP ID is your employee number." />
      <Card>
        <CardContent>
          <Row label="Name" value={user?.full_name} />
          <Row label="Email" value={user?.email} />
          <Row label="Role" value={<span className="capitalize">{user?.roles?.join(', ')}</span>} />
          {user?.employee_id && (
            <Loaded query={profile} rows={2}>
              {(data) => (
                <>
                  <Row label="SAP ID (employee number)" value={data.employee_code} />
                  <Row label="Cadre" value={data.cadre} />
                  <Row label="Zone" value={data.zone} />
                  <Row label="Workplace" value={data.workplace} />
                  <Row label="Designation" value={data.designation} />
                  <Row label="Mobile" value={data.mobile} />
                  <Row
                    label="Face setup"
                    value={
                      face.data?.face_enrolled ? (
                        <StatusBadge tone="success">Done</StatusBadge>
                      ) : (
                        <StatusBadge tone="warning">Not done</StatusBadge>
                      )
                    }
                  />
                  {face.data?.face_enrolled === false ? (
                    <p className="pt-3 text-sm text-muted-foreground">
                      Face setup is needed before check-in. Open Home and tap Start face setup.
                    </p>
                  ) : (
                    <p className="pt-3 text-sm text-muted-foreground">
                      If a detail is wrong, ask HR to update it.
                    </p>
                  )}
                </>
              )}
            </Loaded>
          )}
        </CardContent>
      </Card>
    </>
  );
}
