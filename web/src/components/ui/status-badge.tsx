import { Badge } from '@/components/ui/badge';

const VARIANT = {
  default: 'default',
  primary: 'default',
  success: 'secondary',
  warning: 'outline',
  danger: 'destructive',
  muted: 'ghost',
} as const;

export function StatusBadge({
  tone = 'default',
  children,
  className,
}: {
  tone?: keyof typeof VARIANT;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Badge variant={VARIANT[tone]} className={className}>
      {children}
    </Badge>
  );
}
