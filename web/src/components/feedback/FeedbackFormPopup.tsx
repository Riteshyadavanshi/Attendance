'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { feedbackFormsApi, type FeedbackFormRecord } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';

type PendingForm = FeedbackFormRecord & { enrollment_id?: string; training_title?: string };

export function FeedbackFormPopup() {
  const router = useRouter();
  const accessToken = useAuthStore((s) => s.accessToken);
  const isHr = useAuthStore((s) => s.isHr);
  const pending = useQuery({
    queryKey: ['feedback-popup-pending'],
    queryFn: feedbackFormsApi.popupPending,
    enabled: Boolean(accessToken) && !isHr(),
  });
  const [hidden, setHidden] = useState<string[]>([]);
  const queue = ((pending.data ?? []) as PendingForm[]).filter((item) => !hidden.includes(item.id));
  const current = queue[0] ?? null;

  const onDismiss = async () => {
    if (!current) return;
    try {
      await feedbackFormsApi.dismissPopup(current.id);
    } catch {
      // advance locally
    }
    setHidden((prev) => [...prev, current.id]);
  };

  const onFill = () => {
    if (!current) return;
    setHidden((prev) => [...prev, current.id]);
    router.push('/training/mine');
  };

  if (!accessToken || isHr() || !current) return null;

  return (
    <Dialog open onOpenChange={(next) => { if (!next) void onDismiss(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Please fill course feedback</DialogTitle>
          <DialogDescription>
            {current.training_title ?? current.title} is complete. Your feedback is the last step for this course.
          </DialogDescription>
        </DialogHeader>
        {current.description ? <p className="text-sm text-muted-foreground">{current.description}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onDismiss}>
            Later
          </Button>
          <Button onClick={onFill}>Fill feedback now</Button>
        </DialogFooter>
        <Button render={<Link href="/training/mine" />} nativeButton={false} variant="link">
          Open my courses
        </Button>
      </DialogContent>
    </Dialog>
  );
}
