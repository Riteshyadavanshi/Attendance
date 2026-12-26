'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useToast } from '@/hooks/use-toast';
import { authApi } from '@/lib/api';

export function PasswordForm({ mode }: { mode: 'activate' | 'reset' }) {
  const router = useRouter();
  const toast = useToast();
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const requestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await authApi.requestCode(identifier.trim());
      setSent(true);
      toast.success('If this account exists, a code was sent to the official email.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send the code');
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      toast.warning('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await authApi.setPassword(identifier.trim(), code.trim(), password);
      toast.success(mode === 'activate' ? 'Account activated. Sign in to continue.' : 'Password updated. Sign in to continue.');
      router.replace('/login');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the password');
    } finally {
      setBusy(false);
    }
  };

  if (!sent) {
    return (
      <form onSubmit={requestCode}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="identifier">SAP ID or official email</FieldLabel>
            <Input id="identifier" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required autoComplete="username" />
          </Field>
          <Button type="submit" disabled={busy}>
            {busy ? <Spinner data-icon="inline-start" /> : null}
            {busy ? 'Sending…' : 'Send code'}
          </Button>
          <Link href="/login" className="text-center text-sm text-primary">
            Back to sign in
          </Link>
        </FieldGroup>
      </form>
    );
  }

  return (
    <form onSubmit={save}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="code">Code from email</FieldLabel>
          <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} required />
          <FieldDescription>The code expires in 10 minutes.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="new-password">New password</FieldLabel>
          <Input id="new-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required autoComplete="new-password" />
          <FieldDescription>At least 8 characters.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="confirm-password">Confirm password</FieldLabel>
          <Input id="confirm-password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={8} required autoComplete="new-password" />
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? <Spinner data-icon="inline-start" /> : null}
          {busy ? 'Saving…' : mode === 'activate' ? 'Activate account' : 'Save password'}
        </Button>
        <Button type="button" variant="link" onClick={() => setSent(false)}>
          Use a different SAP ID or email
        </Button>
      </FieldGroup>
    </form>
  );
}
