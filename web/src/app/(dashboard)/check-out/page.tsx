import { CheckInPanel } from '@/components/attendance/CheckInPanel';
import { PageHeader } from '@/components/layout/page';

export default function CheckOutPage() {
  return (
    <>
      <PageHeader
        title="Check out"
        description="Verify your face and confirm you are at the office location."
      />
      <CheckInPanel mode="out" />
    </>
  );
}
