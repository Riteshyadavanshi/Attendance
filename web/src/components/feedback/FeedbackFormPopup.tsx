'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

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

export function FeedbackFormPopup() {
  const router = useRouter();
  const accessToken = useAuthStore((s) => s.accessToken);
  const isHr = useAuthStore((s) => s.isHr);
  const [queue, setQueue] = useState<FeedbackFormRecord[]>([]);
  const current = queue[0] ?? null;

  const loadPending = useCallback(async () => {
    if (!accessToken || isHr()) return;
    try {
      const items = await feedbackFormsApi.popupPending();
      setQueue(Array.isArray(items) ? items : []);
    } catch {
      setQueue([]);
    }
  }, [accessToken, isHr]);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  const onDismiss = async () => {
    if (!current) return;
    try {
      await feedbackFormsApi.dismissPopup(current.id);
    } catch {
      // advance locally
    }
    setQueue((prev) => prev.slice(1));
  };

  const onFill = () => {
    if (!current) return;
    const { id, title } = current;
    setQueue((prev) => prev.slice(1));
    router.push(`/feedback/${id}?title=${encodeURIComponent(title)}`);
  };

  if (!accessToken || isHr() || !current) return null;

  return (
    <Dialog open onOpenChange={(next) => { if (!next) void onDismiss(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New feedback form</DialogTitle>
          <DialogDescription>{current.title}</DialogDescription>
        </DialogHeader>
        {current.description ? <p className="text-sm text-muted-foreground">{current.description}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onDismiss}>
            Dismiss
          </Button>
          <Button onClick={onFill}>Fill form</Button>
        </DialogFooter>
        <Button render={<Link href="/feedback" />} nativeButton={false} variant="link">
          View all forms
        </Button>
      </DialogContent>
    </Dialog>
  );
}
