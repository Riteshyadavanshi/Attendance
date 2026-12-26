import { CheckInPanel } from '@/components/attendance/CheckInPanel';
import { PageHeader } from '@/components/layout/page';

export default function CheckInPage() {
  return (
    <>
      <PageHeader
        title="Check in"
        description="Verify your face and confirm you are inside any active office."
      />
      <CheckInPanel mode="in" />
    </>
  );
}
