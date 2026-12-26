import { AuthFrame } from '@/components/auth/AuthFrame';
import { PasswordForm } from '@/components/auth/PasswordForm';

export default function ActivatePage() {
  return (
    <AuthFrame
      title="Activate your account"
      description="Enter the SAP ID or official email given by HR. We will email a code so you can set your password."
    >
      <PasswordForm mode="activate" />
    </AuthFrame>
  );
}
