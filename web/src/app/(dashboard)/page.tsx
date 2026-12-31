'use client';

import { Camera, CheckCircle2, Clock, GraduationCap, LogIn, LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { HowTo, NextAction } from '@/components/layout/howto';
import { PageHeader } from '@/components/layout/page';
import { DaysTracker } from '@/components/training/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loaded } from '@/components/ui/state';
import { attendanceApi, faceApi } from '@/lib/api';
import { formatStatus, formatTime } from '@/lib/format';
import { trainingApi, type MyEnrollment } from '@/lib/training-api';
import { useAuthStore } from '@/stores/authStore';

const SHORTCUTS = [
  { href: '/training', label: 'Choose a course', note: 'See the list and pick one', icon: GraduationCap },
  { href: '/training/mine', label: 'My courses', note: 'Dates, status, and feedback', icon: GraduationCap },
  { href: '/attendance', label: 'Attendance history', note: 'Past check-in and check-out', icon: Clock },
  { href: '/profile', label: 'My profile', note: 'SAP ID, office, and face', icon: Camera },
];

function nextEmployeeStep(opts: {
  faceReady: boolean | undefined;
  status: string;
  checkedIn: boolean;
  checkedOut: boolean;
  items: MyEnrollment[];
  pendingDays: number;
}): { title: string; body: string; href: string; label: string } | null {
  if (opts.faceReady === false) {
    return {
      title: 'Set up your face',
      body: 'Check-in uses your face. Capture five short photos once, then you can mark attendance.',
      href: '/face-enroll',
      label: 'Start face setup',
    };
  }
  if (!opts.checkedIn && opts.status !== 'on_training') {
    return {
      title: 'Check in for today',
      body: 'Stand at the office, allow camera and location, then confirm check-in.',
      href: '/check-in',
      label: 'Check in',
    };
  }
  if (opts.checkedIn && !opts.checkedOut) {
    return {
      title: 'Check out before you leave',
      body: 'When the work day ends, check out from the office with your face.',
      href: '/check-out',
      label: 'Check out',
    };
  }
  const needsFeedback = opts.items.find((item) => item.status === 'Completed' && !item.feedback);
  if (needsFeedback) {
    return {
      title: `Give feedback for ${needsFeedback.title}`,
      body: 'HR marked this course complete. Fill the feedback form so the days stay complete.',
      href: '/training/mine',
      label: 'Open my courses',
    };
  }
  const waitingDates = opts.items.find(
    (item) => (item.status === 'Selected' || item.status === 'In_Progress') && !item.start_date,
  );
  if (waitingDates) {
    return {
      title: 'Wait for HR to set dates',
      body: `${waitingDates.title} is chosen. HR will add the dates. Open My courses to check.`,
      href: '/training/mine',
      label: 'See my courses',
    };
  }
  if (opts.pendingDays > 0) {
    return {
      title: 'Choose a training course',
      body: `You still need ${opts.pendingDays} training ${opts.pendingDays === 1 ? 'day' : 'days'} this year. Pick a course from the list.`,
      href: '/training',
      label: 'See courses',
    };
  }
  return {
    title: 'You are up to date',
    body: 'Today’s attendance is done and your training days for this year are complete.',
    href: '/training/mine',
    label: 'Review my courses',
  };
}

export default function HomePage() {
  const router = useRouter();
  const isHr = useAuthStore((s) => s.isHr);
  const hasEmployee = Boolean(useAuthStore((s) => s.user?.employee_id));

  useEffect(() => {
    if (isHr()) router.replace('/hr');
  }, [isHr, router]);
  const today = useQuery({ queryKey: ['attendance-today'], queryFn: attendanceApi.today, enabled: hasEmployee });
  const face = useQuery({ queryKey: ['face-status'], queryFn: faceApi.status, enabled: hasEmployee });
  const mine = useQuery({ queryKey: ['my-trainings'], queryFn: trainingApi.mine, enabled: hasEmployee });

  const status = String(today.data?.status ?? 'not_checked_in');
  const onTraining = status === 'on_training';
  const checkedIn = Boolean(today.data?.check_in_at);
  const checkedOut = Boolean(today.data?.check_out_at);
  const ready = Boolean(today.data && face.data && mine.data);
  const next = ready
    ? nextEmployeeStep({
        faceReady: face.data?.face_enrolled,
        status,
        checkedIn,
        checkedOut,
        items: mine.data?.items ?? [],
        pendingDays: mine.data?.progress.pending_days ?? 0,
      })
    : null;

  return (
    <>
      <PageHeader
        title="Home"
        description="Start here. The card below tells you the next step for today."
      />

      {!hasEmployee && (
        <Card>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              This account has no employee record, so attendance and training are not shown. Ask HR to add you.
            </p>
          </CardContent>
        </Card>
      )}

      {hasEmployee && next && (
        <NextAction
          title={next.title}
          body={next.body}
          action={
            <Button render={<Link href={next.href} />} nativeButton={false} className="w-full sm:w-auto">
              {next.label}
            </Button>
          }
        />
      )}

      {hasEmployee && (
        <HowTo
          title="Daily steps"
          steps={[
            'Check in at the office with your face when you arrive, and check out when you leave.',
            'Choose a course from Courses. Days and place appear after you choose it.',
            'When HR marks the course complete, fill the feedback form in My courses.',
          ]}
        />
      )}

      {hasEmployee && (
        <Card className="bg-primary text-primary-foreground ring-0">
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5 text-primary-foreground/80">
              <Clock /> Today
            </CardDescription>
            <CardTitle className="text-3xl text-primary-foreground">
              <Loaded query={today}>{() => formatStatus(status)}</Loaded>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Loaded query={today}>
              {() => (
                <>
                  {onTraining && (
                    <p className="text-sm text-primary-foreground/80">
                      You are on a scheduled training day. This day is counted as On Training, so you do not need to check in.
                    </p>
                  )}
                  {checkedIn && (
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-primary-foreground/80">
                      <LogIn /> In: {formatTime(today.data?.check_in_at)}
                    </p>
                  )}
                  {checkedOut && (
                    <p className="flex items-center gap-1.5 text-sm text-primary-foreground/80">
                      <LogOut /> Out: {formatTime(today.data?.check_out_at)}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {face.data?.face_enrolled === false && (
                      <p className="text-sm text-primary-foreground/80">
                        Finish face setup first. Then you can check in from here.
                      </p>
                    )}
                    {face.data?.face_enrolled !== false && !checkedIn && !onTraining && (
                      <Button render={<Link href="/check-in" />} nativeButton={false} variant="secondary">
                        <LogIn data-icon="inline-start" />
                        Check in
                      </Button>
                    )}
                    {face.data?.face_enrolled !== false && checkedIn && !checkedOut && (
                      <Button render={<Link href="/check-out" />} nativeButton={false} variant="secondary">
                        <LogOut data-icon="inline-start" />
                        Check out
                      </Button>
                    )}
                    {checkedIn && checkedOut && (
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                        <CheckCircle2 /> Day complete
                      </span>
                    )}
                  </div>
                </>
              )}
            </Loaded>
          </CardContent>
        </Card>
      )}

      {hasEmployee && (
        <Card>
          <CardContent>
            <Loaded query={mine}>
              {(data) => (
                <>
                  <DaysTracker progress={data.progress} />
                  <Button render={<Link href="/training/mine" />} nativeButton={false} variant="link" className="mt-4 px-0">
                    Open my courses
                  </Button>
                </>
              )}
            </Loaded>
          </CardContent>
        </Card>
      )}

      {hasEmployee && (
        <div className="grid grid-cols-2 gap-3">
          {SHORTCUTS.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href}>
                <Card>
                  <CardContent className="flex flex-col gap-2">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="size-5" />
                    </span>
                    <span className="font-semibold">{item.label}</span>
                    <span className="text-xs text-muted-foreground">{item.note}</span>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
