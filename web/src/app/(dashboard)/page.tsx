'use client';

import { Camera, CheckCircle2, Clock, GraduationCap, LogIn, LogOut } from 'lucide-react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';

import { PageHeader } from '@/components/layout/page';
import { DaysTracker } from '@/components/training/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loaded } from '@/components/ui/state';
import { attendanceApi, faceApi } from '@/lib/api';
import { formatStatus, formatTime } from '@/lib/format';
import { trainingApi } from '@/lib/training-api';
import { useAuthStore } from '@/stores/authStore';

export default function HomePage() {
  const hasEmployee = Boolean(useAuthStore((s) => s.user?.employee_id));
  const today = useQuery({ queryKey: ['attendance-today'], queryFn: attendanceApi.today, enabled: hasEmployee });
  const face = useQuery({ queryKey: ['face-status'], queryFn: faceApi.status, enabled: hasEmployee });
  const mine = useQuery({ queryKey: ['my-trainings'], queryFn: trainingApi.mine, enabled: hasEmployee });

  const status = String(today.data?.status ?? 'not_checked_in');
  const onTraining = status === 'on_training';
  const checkedIn = Boolean(today.data?.check_in_at);
  const checkedOut = Boolean(today.data?.check_out_at);

  return (
    <>
      <PageHeader title="Home" description="Training days and today's attendance." />

      {!hasEmployee && (
        <Card>
          <CardContent>
            <p className="text-sm text-muted-foreground">This account has no employee record, so training and attendance are not shown.</p>
          </CardContent>
        </Card>
      )}

      {hasEmployee && face.data?.face_enrolled === false && (
        <Card>
          <CardHeader>
            <CardTitle>Face enrollment required</CardTitle>
            <CardDescription>Complete the 5-angle setup before check-in.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button render={<Link href="/face-enroll" />} nativeButton={false}>
              <Camera data-icon="inline-start" />
              Enroll now
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {hasEmployee && (
          <Card>
            <CardContent>
              <Loaded query={mine}>
                {(data) => (
                  <>
                    <DaysTracker progress={data.progress} />
                    <Button render={<Link href="/training" />} nativeButton={false} variant="link" className="mt-4 px-0">
                      Browse training catalog
                    </Button>
                  </>
                )}
              </Loaded>
            </CardContent>
          </Card>
        )}

        {hasEmployee && (
          <Card>
            <CardHeader>
              <CardDescription className="flex items-center gap-1.5">
                <Clock /> Today&apos;s attendance
              </CardDescription>
              <CardTitle className="text-3xl text-primary">
                <Loaded query={today}>{() => formatStatus(status)}</Loaded>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Loaded query={today}>
                {() => (
                  <>
                    {onTraining && (
                      <p className="text-sm text-muted-foreground">
                        You are on a scheduled training day. This day is counted as On Training, not absent.
                      </p>
                    )}
                    {checkedIn && (
                      <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
                        <LogIn className="text-success" /> In: {formatTime(today.data?.check_in_at)}
                      </p>
                    )}
                    {checkedOut && (
                      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <LogOut className="text-destructive" /> Out: {formatTime(today.data?.check_out_at)}
                      </p>
                    )}
                    <div className="mt-4 flex flex-wrap gap-2">
                      {!checkedIn && !onTraining && (
                        <Button render={<Link href="/check-in" />} nativeButton={false}>
                          <LogIn data-icon="inline-start" />
                          Check in
                        </Button>
                      )}
                      {checkedIn && !checkedOut && (
                        <Button render={<Link href="/check-out" />} nativeButton={false} variant="destructive">
                          <LogOut data-icon="inline-start" />
                          Check out
                        </Button>
                      )}
                      {checkedIn && checkedOut && (
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-success">
                          <CheckCircle2 /> Day complete
                        </span>
                      )}
                      <Button render={<Link href="/training/mine" />} nativeButton={false} variant="outline">
                        <GraduationCap data-icon="inline-start" />
                        My trainings
                      </Button>
                    </div>
                  </>
                )}
              </Loaded>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
