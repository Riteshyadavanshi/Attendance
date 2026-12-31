'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { AuthFrame } from '@/components/auth/AuthFrame';
import { Button } from '@/components/ui/button';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useToast } from '@/hooks/use-toast';
import { authApi, saveSession } from '@/lib/api';
import { isHrRole } from '@/lib/roles';

export default function LoginPage() {
  const router = useRouter();
  const toast = useToast();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const onLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const session = await authApi.login(identifier.trim(), password);
      saveSession(session);
      toast.success('Signed in.');
      router.replace(isHrRole(session.user.roles ?? []) ? '/hr' : '/');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      title="Sign in"
      description="Use the SAP ID or official email HR registered for you."
    >
      <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
        First time? Tap Activate your account. Returning user? Enter your ID and password below.
      </p>
      <form onSubmit={onLogin}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="identifier">SAP ID or official email</FieldLabel>
            <Input
              id="identifier"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
              autoComplete="username"
              placeholder="Example: EMP001 or name@office.gov"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          </Field>
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? <Spinner data-icon="inline-start" /> : null}
            {loading ? 'Signing in…' : 'Sign in'}
          </Button>
        </FieldGroup>
      </form>
      <div className="mt-4 flex flex-col gap-2 text-sm">
        <Link href="/activate" className="text-primary">
          First time here? Activate your account
        </Link>
        <Link href="/forgot-password" className="text-primary">
          Forgot password? Get a reset code
        </Link>
      </div>
    </AuthFrame>
  );
}
