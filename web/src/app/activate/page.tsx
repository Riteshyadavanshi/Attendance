import { AuthFrame } from '@/components/auth/AuthFrame';
import { PasswordForm } from '@/components/auth/PasswordForm';

export default function ActivatePage() {
  return (
    <AuthFrame
      title="Activate your account"
      description="Enter the SAP ID or official email HR registered. We send a code to that email so you can set a password."
    >
      <PasswordForm mode="activate" />
    </AuthFrame>
  );
}
