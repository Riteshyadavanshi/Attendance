'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { HowTo } from '@/components/layout/howto';
import { PageHeader } from '@/components/layout/page';
import { TrainingStatus } from '@/components/training/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState, Loaded } from '@/components/ui/state';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useToast } from '@/hooks/use-toast';
import { CATEGORIES, trainingApi, type CatalogTraining, type Category } from '@/lib/training-api';

export default function TrainingCatalogPage() {
  const toast = useToast();
  const router = useRouter();
  const client = useQueryClient();
  const catalog = useQuery({ queryKey: ['training-catalog'], queryFn: trainingApi.catalog });
  const [category, setCategory] = useState<Category | ''>('');
  const [picked, setPicked] = useState<CatalogTraining | null>(null);
  const [busy, setBusy] = useState(false);

  const select = async () => {
    if (!picked) return;
    setBusy(true);
    try {
      const result = await trainingApi.enroll(picked.id);
      toast.success(`Chosen. Place: ${result.location}. HR will set the dates.`);
      setPicked(null);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['training-catalog'] }),
        client.invalidateQueries({ queryKey: ['my-trainings'] }),
      ]);
      router.push('/training/mine');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not choose this course');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Choose a course"
        description="Read the title and description, then tap Choose this course. Days and place stay hidden until you pick a course."
        actions={
          <Button render={<Link href="/training/mine" />} nativeButton={false} variant="outline">
            My courses
          </Button>
        }
      />
      <HowTo
        steps={[
          'Filter by Technical/Functional or Behavioral if you want a shorter list.',
          'Tap Choose this course on the one you want. You can keep up to 3 open courses at a time.',
          'After you choose, open the Picked tab. HR will set dates. To drop a course, ask HR.',
        ]}
      />
      <ToggleGroup
        aria-label="Category"
        variant="outline"
        value={[category || 'all']}
        onValueChange={(next) => {
          const value = next[0];
          if (!value || value === 'all') setCategory('');
          else setCategory(value as Category);
        }}
      >
        <ToggleGroupItem value="all">All</ToggleGroupItem>
        {CATEGORIES.map((name) => (
          <ToggleGroupItem key={name} value={name}>
            {name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Loaded query={catalog} rows={4}>
        {(items) => {
          const shown = category ? items.filter((item) => item.category === category) : items;
          if (shown.length === 0) {
            return (
              <EmptyState title="No courses in this list">Ask HR if the course you need is missing.</EmptyState>
            );
          }
          return (
            <div className="grid gap-3 md:grid-cols-2">
              {shown.map((item) => (
                <Card key={item.id}>
                  <CardHeader>
                    <CardTitle>{item.title}</CardTitle>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">{item.category}</Badge>
                      {item.my_status ? <TrainingStatus status={item.my_status} /> : null}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">{item.description || 'No description.'}</p>
                    {item.my_status ? (
                      <p className="mt-2 text-sm text-muted-foreground">You already chose this course. Open My courses for dates.</p>
                    ) : null}
                  </CardContent>
                  {!item.my_status ? (
                    <CardFooter>
                      <Button className="w-full" onClick={() => setPicked(item)}>
                        Choose this course
                      </Button>
                    </CardFooter>
                  ) : null}
                </Card>
              ))}
            </div>
          );
        }}
      </Loaded>
      <ConfirmDialog
        open={Boolean(picked)}
        onClose={() => setPicked(null)}
        onConfirm={select}
        title={picked ? `Choose ${picked.title}?` : 'Choose course'}
        description="After you confirm, the place is shown and only HR can cancel this choice."
        confirmLabel="Yes, choose this course"
        loading={busy}
      />
    </>
  );
}
