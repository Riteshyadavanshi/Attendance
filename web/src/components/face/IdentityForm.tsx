'use client';

import { Lock } from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';

import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { OptionSelect } from '@/components/ui/option-select';
import { Skeleton } from '@/components/ui/skeleton';
import { employeesApi, type EmployeeProfile } from '@/lib/api';

export type IdentityFormHandle = {
  /** Persists edited gender/dob/location if they changed. */
  save: () => Promise<void>;
  loaded: boolean;
};

function ageFromDob(dob: string): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age >= 0 ? age : null;
}

type Props = { title?: string; description?: string };

export const IdentityForm = forwardRef<IdentityFormHandle, Props>(function IdentityForm(
  { title = 'Your details', description },
  ref,
) {
  const [profile, setProfile] = useState<EmployeeProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [gender, setGender] = useState('');
  const [dob, setDob] = useState('');
  const [location, setLocation] = useState('');

  useEffect(() => {
    let active = true;
    employeesApi
      .me()
      .then((p) => {
        if (!active) return;
        setProfile(p);
        setGender(p.gender ?? '');
        setDob(p.date_of_birth ?? '');
        setLocation(p.location ?? '');
      })
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      loaded: !!profile,
      save: async () => {
        if (!profile) return;
        const changed =
          gender !== (profile.gender ?? '') ||
          dob !== (profile.date_of_birth ?? '') ||
          location !== (profile.location ?? '');
        if (!changed) return;
        await employeesApi.updateMe({
          gender: gender || null,
          date_of_birth: dob || null,
          location: location || null,
        });
      },
    }),
    [profile, gender, dob, location],
  );

  if (loading) {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }

  if (!profile) {
    return <p className="text-sm text-muted-foreground">Could not load your profile details.</p>;
  }

  const age = ageFromDob(dob);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="font-semibold text-foreground">{title}</p>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="identity-name">Employee name</FieldLabel>
          <Input id="identity-name" value={profile.full_name} readOnly />
        </Field>
        <Field>
          <FieldLabel htmlFor="identity-id">
            Employee ID <Lock />
          </FieldLabel>
          <Input id="identity-id" value={profile.employee_code} readOnly disabled />
        </Field>
        <Field>
          <FieldLabel htmlFor="identity-department">Department</FieldLabel>
          <Input id="identity-department" value={profile.department_name ?? '—'} readOnly />
        </Field>
        <Field>
          <FieldLabel htmlFor="identity-location">Location</FieldLabel>
          <Input
            id="identity-location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="City / office"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="identity-gender">Gender</FieldLabel>
          <OptionSelect
            id="identity-gender"
            value={gender}
            placeholder="Select…"
            options={[
              { value: 'male', label: 'Male' },
              { value: 'female', label: 'Female' },
              { value: 'other', label: 'Other' },
              { value: 'prefer_not_to_say', label: 'Prefer not to say' },
            ]}
            onValueChange={setGender}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="identity-dob">{age !== null ? `Date of birth · Age ${age}` : 'Date of birth'}</FieldLabel>
          <Input id="identity-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
        </Field>
      </FieldGroup>
    </div>
  );
});
