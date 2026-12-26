'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { OptionSelect } from '@/components/ui/option-select';
import { Spinner } from '@/components/ui/spinner';
import { useToast } from '@/hooks/use-toast';
import { employeesApi } from '@/lib/api';

export default function RegisterEmployeePage() {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState({
    email: '',
    employee_code: '',
    full_name: '',
    cadre: '',
    zone: '',
    workplace: '',
    designation: '',
    mobile: '',
    roles: ['employee'],
  });
  const [loading, setLoading] = useState(false);

  return (
    <HrGuard>
      <PageHeader
        title="Register employee"
        description="Leave the password unset. The employee activates the account with a code sent to the official email."
      />
      <Card>
        <CardContent>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setLoading(true);
              try {
                await employeesApi.create({
                  ...form,
                  cadre: form.cadre || undefined,
                  zone: form.zone || undefined,
                  workplace: form.workplace || undefined,
                  designation: form.designation || undefined,
                  mobile: form.mobile || undefined,
                });
                toast.success('Employee registered. They can activate the account from the sign-in page.');
                router.push('/hr/employees');
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Registration failed');
              } finally {
                setLoading(false);
              }
            }}
          >
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="full-name">Full name</FieldLabel>
                <Input id="full-name" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="sap-id">SAP ID</FieldLabel>
                <Input id="sap-id" required value={form.employee_code} onChange={(e) => setForm({ ...form, employee_code: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="email">Official email</FieldLabel>
                <Input id="email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="mobile">Mobile</FieldLabel>
                <Input id="mobile" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="cadre">Cadre</FieldLabel>
                <Input id="cadre" value={form.cadre} onChange={(e) => setForm({ ...form, cadre: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="zone">Zone</FieldLabel>
                <Input id="zone" value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="workplace">Workplace</FieldLabel>
                <Input id="workplace" value={form.workplace} onChange={(e) => setForm({ ...form, workplace: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="designation">Designation</FieldLabel>
                <Input id="designation" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="role">Role</FieldLabel>
                <OptionSelect
                  id="role"
                  value={form.roles[0]}
                  options={[
                    { value: 'employee', label: 'Employee' },
                    { value: 'hr', label: 'HR' },
                  ]}
                  onValueChange={(role) => setForm({ ...form, roles: [role] })}
                />
              </Field>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={loading}>
                  {loading ? <Spinner data-icon="inline-start" /> : null}
                  {loading ? 'Saving…' : 'Create employee'}
                </Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </HrGuard>
  );
}
