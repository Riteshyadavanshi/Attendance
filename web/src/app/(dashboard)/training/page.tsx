'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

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
      toast.success(`Selected. Location: ${result.location}`);
      setPicked(null);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['training-catalog'] }),
        client.invalidateQueries({ queryKey: ['my-trainings'] }),
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not select this training');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Training catalog"
        description="Choose a course from the title, category and description. Duration and place are shown only after you select it."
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
            return <EmptyState title="No trainings in this list">Ask HR if a course you need is missing.</EmptyState>;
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
                  </CardContent>
                  {!item.my_status ? (
                    <CardFooter>
                      <Button onClick={() => setPicked(item)}>Select</Button>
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
        title={picked ? `Select ${picked.title}?` : 'Select training'}
        description="After you select, the location is shown and only HR can cancel this choice."
        confirmLabel="Select training"
        loading={busy}
      />
    </>
  );
}
