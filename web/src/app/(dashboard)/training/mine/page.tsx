'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { HowTo } from '@/components/layout/howto';
import { PageHeader } from '@/components/layout/page';
import { FeedbackForm } from '@/components/training/FeedbackForm';
import {
  downloadEnrollmentFeedbackPdf,
  TrainingFormFeedback,
} from '@/components/training/TrainingFormFeedback';
import { DaysTracker, Stars, TrainingStatus, dateRange } from '@/components/training/shared';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, Loaded } from '@/components/ui/state';
import { formatDate } from '@/lib/format';
import { trainingApi, type MyEnrollment } from '@/lib/training-api';

function nextHint(item: MyEnrollment) {
  if (item.status === 'Cancelled') {
    return item.cancel_reason ? `HR removed this course: ${item.cancel_reason}` : 'HR removed this course.';
  }
  if ((item.status === 'Selected' || item.status === 'In_Progress') && !item.start_date) {
    return 'Waiting for HR to set the dates. You will see the place and days here.';
  }
  if (item.status === 'Selected' || item.status === 'In_Progress') {
    return 'Attend on these dates. HR marks the course complete after it ends.';
  }
  if (item.status === 'Completed' && !item.feedback) {
    return 'This course is complete. Fill the feedback form below.';
  }
  if (item.status === 'Completed') {
    return 'Feedback saved. These days count toward your yearly training.';
  }
  return null;
}

function EnrollmentCard({ item, onSaved }: { item: MyEnrollment; onSaved: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const needsFeedback = item.status === 'Completed' && !item.feedback;
  const hint = nextHint(item);
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-semibold">{item.title}</p>
            <p className="text-sm text-muted-foreground">{item.category}</p>
          </div>
          <TrainingStatus status={item.status} />
        </div>
        {hint ? <p className="rounded-lg bg-muted px-3 py-2 text-sm">{hint}</p> : null}
        {item.status !== 'Cancelled' && (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Place</dt>
              <dd>{item.location || 'Shown after you choose the course'}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Dates</dt>
              <dd>{dateRange(item.start_date, item.end_date)}</dd>
            </div>
            {item.status === 'Completed' && (
              <>
                <div>
                  <dt className="text-muted-foreground">Completed</dt>
                  <dd>{formatDate(item.completion_date)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Days added</dt>
                  <dd>{item.days_credited ?? '—'}</dd>
                </div>
              </>
            )}
          </dl>
        )}
        {item.feedback && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Your feedback</p>
            <Stars rating={item.feedback.rating} />
            {item.feedback.comments && <p className="text-sm text-muted-foreground">{item.feedback.comments}</p>}
            {item.feedback_form_id ? (
              <Button
                variant="outline"
                className="self-start"
                disabled={downloading}
                onClick={async () => {
                  setDownloading(true);
                  try {
                    await downloadEnrollmentFeedbackPdf(item.id);
                    toast.success('Feedback form PDF downloaded.');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Could not download PDF');
                  } finally {
                    setDownloading(false);
                  }
                }}
              >
                {downloading ? 'Downloading…' : 'Download feedback PDF'}
              </Button>
            ) : null}
          </div>
        )}
        {needsFeedback && !open && (
          <Button className="w-full" onClick={() => setOpen(true)}>
            Fill feedback form
          </Button>
        )}
        {needsFeedback && open && item.feedback_form_id && (
          <TrainingFormFeedback enrollmentId={item.id} onSaved={onSaved} />
        )}
        {needsFeedback && open && !item.feedback_form_id && (
          <FeedbackForm enrollmentId={item.id} onSaved={onSaved} />
        )}
      </CardContent>
    </Card>
  );
}

export default function MyTrainingsPage() {
  const client = useQueryClient();
  const mine = useQuery({ queryKey: ['my-trainings'], queryFn: trainingApi.mine });

  return (
    <>
      <PageHeader
        title="My courses"
        description="These are the courses you chose or HR assigned. Follow the note on each card."
      />
      <HowTo
        steps={[
          'If dates say Not set yet, wait. HR will add them.',
          'On training days you do not check in at the office. The day is marked On Training.',
          'When a card says Completed, tap Fill feedback form.',
        ]}
      />
      <Loaded query={mine} rows={4}>
        {(data) => (
          <>
            <Card>
              <CardContent>
                <DaysTracker progress={data.progress} />
                <p className="mt-3 text-sm text-muted-foreground">
                  You can keep up to {data.max_open} courses open at a time. To drop a course, ask HR.
                </p>
              </CardContent>
            </Card>
            {data.items.length === 0 ? (
              <EmptyState
                title="No courses yet"
                action={
                  <Button render={<Link href="/training" />} nativeButton={false}>
                    Choose a course
                  </Button>
                }
              >
                Open the course list and pick one. After you choose, it will appear here.
              </EmptyState>
            ) : (
              <div className="flex flex-col gap-3">
                {data.items.map((item) => (
                  <EnrollmentCard
                    key={item.id}
                    item={item}
                    onSaved={() => client.invalidateQueries({ queryKey: ['my-trainings'] })}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </Loaded>
    </>
  );
}
