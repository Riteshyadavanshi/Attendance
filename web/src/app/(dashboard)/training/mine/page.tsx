'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { PageHeader } from '@/components/layout/page';
import { FeedbackForm } from '@/components/training/FeedbackForm';
import { DaysTracker, Stars, TrainingStatus, dateRange } from '@/components/training/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, Loaded } from '@/components/ui/state';
import { formatDate } from '@/lib/format';
import { trainingApi, type MyEnrollment } from '@/lib/training-api';

function EnrollmentCard({ item, onSaved }: { item: MyEnrollment; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const needsFeedback = item.status === 'Completed' && !item.feedback;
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
        {item.status !== 'Cancelled' && (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Location</dt>
              <dd>{item.location || 'Shown after selection'}</dd>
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
                  <dt className="text-muted-foreground">Days credited</dt>
                  <dd>{item.days_credited ?? '—'}</dd>
                </div>
              </>
            )}
          </dl>
        )}
        {item.status === 'Cancelled' && item.cancel_reason && (
          <p className="text-sm text-muted-foreground">Cancelled: {item.cancel_reason}</p>
        )}
        {item.status !== 'Cancelled' && item.status !== 'Completed' && (
          <p className="text-sm text-muted-foreground">Only HR can cancel this selection.</p>
        )}
        {item.feedback && (
          <div className="flex flex-col gap-1">
            <Stars rating={item.feedback.rating} />
            {item.feedback.comments && <p className="text-sm text-muted-foreground">{item.feedback.comments}</p>}
          </div>
        )}
        {needsFeedback && !open && (
          <Button variant="link" className="self-start px-0" onClick={() => setOpen(true)}>
            Give feedback
          </Button>
        )}
        {needsFeedback && open && <FeedbackForm enrollmentId={item.id} onSaved={onSaved} />}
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
        title="My trainings"
        description="Location and dates appear after you select a course. Days are credited after HR marks completion."
      />
      <Loaded query={mine} rows={4}>
        {(data) => (
          <>
            <Card>
              <CardContent>
                <DaysTracker progress={data.progress} />
                <p className="mt-3 text-sm text-muted-foreground">
                  You can keep up to {data.max_open} open selections at a time.
                </p>
              </CardContent>
            </Card>
            {data.items.length === 0 ? (
              <EmptyState title="No trainings yet">Select a course from the catalog to begin.</EmptyState>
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
