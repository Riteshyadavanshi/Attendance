'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState, Loaded } from '@/components/ui/state';
import { useToast } from '@/hooks/use-toast';
import { useGeolocation } from '@/hooks/useGeolocation';
import { officeLocationApi, type OfficeLocation } from '@/lib/api';

const BLANK = { name: '', latitude: '', longitude: '', radius: '300' };

export default function GeofencePage() {
  const { getCurrentLocation } = useGeolocation();
  const toast = useToast();
  const client = useQueryClient();
  const offices = useQuery({ queryKey: ['offices'], queryFn: officeLocationApi.list });
  const [form, setForm] = useState(BLANK);
  const [editing, setEditing] = useState<OfficeLocation | null>(null);
  const [saving, setSaving] = useState(false);
  const [remove, setRemove] = useState<OfficeLocation | null>(null);

  const startEdit = (office: OfficeLocation) => {
    setEditing(office);
    setForm({
      name: office.name,
      latitude: String(office.latitude),
      longitude: String(office.longitude),
      radius: String(office.radius_meters),
    });
  };

  return (
    <HrGuard>
      <PageHeader
        title="Offices"
        description="Check-in is allowed inside any active office. Add one boundary for each workplace."
      />
      <Card>
        <CardContent>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const latitude = Number(form.latitude);
              const longitude = Number(form.longitude);
              const radius_meters = Number(form.radius);
              if (!form.name.trim() || Number.isNaN(latitude) || Number.isNaN(longitude) || Number.isNaN(radius_meters)) {
                toast.warning('Enter a name, coordinates, and radius.');
                return;
              }
              setSaving(true);
              try {
                if (editing && editing.name.toLowerCase() !== form.name.trim().toLowerCase()) {
                  await officeLocationApi.update(editing.id, {
                    name: form.name.trim(),
                    latitude,
                    longitude,
                    radius_meters,
                  });
                } else {
                  await officeLocationApi.save({ name: form.name.trim(), latitude, longitude, radius_meters });
                }
                toast.success('Office saved.');
                setForm(BLANK);
                setEditing(null);
                await client.invalidateQueries({ queryKey: ['offices'] });
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Save failed');
              } finally {
                setSaving(false);
              }
            }}
          >
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="office-name">Office name</FieldLabel>
                <Input id="office-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="office-radius">Radius (meters)</FieldLabel>
                <Input id="office-radius" value={form.radius} onChange={(e) => setForm({ ...form, radius: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="office-lat">Latitude</FieldLabel>
                <Input id="office-lat" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="office-lng">Longitude</FieldLabel>
                <Input id="office-lng" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} />
              </Field>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <Button type="submit" disabled={saving}>
                  {saving ? <Spinner data-icon="inline-start" /> : null}
                  {saving ? 'Saving…' : editing ? 'Update office' : 'Add office'}
                </Button>
                {editing && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setEditing(null);
                      setForm(BLANK);
                    }}
                  >
                    Cancel edit
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  onClick={async () => {
                    try {
                      const pos = await getCurrentLocation();
                      setForm((current) => ({
                        ...current,
                        latitude: String(pos.latitude),
                        longitude: String(pos.longitude),
                      }));
                    } catch {
                      toast.warning('Could not read GPS.');
                    }
                  }}
                >
                  Use current GPS
                </Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      <Loaded query={offices}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No offices yet">Add the first office boundary.</EmptyState>
          ) : (
            <div className="flex flex-col gap-2">
              {items.map((office) => (
                <Card key={office.id}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold">{office.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {office.latitude}, {office.longitude} · {office.radius_meters} m
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => startEdit(office)}>
                        Edit
                      </Button>
                      <Button variant="destructive" size="sm" onClick={() => setRemove(office)}>
                        Deactivate
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )
        }
      </Loaded>
      <ConfirmDialog
        open={Boolean(remove)}
        onClose={() => setRemove(null)}
        title={remove ? `Deactivate ${remove.name}?` : 'Deactivate office'}
        description="Employees will no longer be able to check in at this office."
        confirmLabel="Deactivate"
        destructive
        onConfirm={async () => {
          if (!remove) return;
          try {
            await officeLocationApi.update(remove.id, { is_active: false });
            toast.success('Office deactivated.');
            setRemove(null);
            await client.invalidateQueries({ queryKey: ['offices'] });
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Could not deactivate');
          }
        }}
      />
    </HrGuard>
  );
}
