import { CheckInPanel } from '@/components/attendance/CheckInPanel';
import { PageHeader } from '@/components/layout/page';

export default function CheckOutPage() {
  return (
    <>
      <PageHeader
        title="Check out"
        description="Use the same three steps as check-in, then confirm you are leaving."
      />
      <CheckInPanel mode="out" />
    </>
  );
}
