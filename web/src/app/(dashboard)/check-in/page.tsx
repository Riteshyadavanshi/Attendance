import { CheckInPanel } from '@/components/attendance/CheckInPanel';
import { PageHeader } from '@/components/layout/page';

export default function CheckInPage() {
  return (
    <>
      <PageHeader
        title="Check in"
        description="Follow the three steps below. You must be at the office."
      />
      <CheckInPanel mode="in" />
    </>
  );
}
