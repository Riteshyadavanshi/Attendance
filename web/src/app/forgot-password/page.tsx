import { AuthFrame } from '@/components/auth/AuthFrame';
import { PasswordForm } from '@/components/auth/PasswordForm';

export default function ForgotPasswordPage() {
  return (
    <AuthFrame title="Reset password" description="We will email a code to the official address on your record.">
      <PasswordForm mode="reset" />
    </AuthFrame>
  );
}
