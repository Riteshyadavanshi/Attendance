import { Card, CardContent } from '@/components/ui/card';

export function HowTo({
  title = 'How to use this page',
  steps,
}: {
  title?: string;
  steps: string[];
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <p className="font-semibold">{title}</p>
        <ol className="flex flex-col gap-2">
          {steps.map((step, index) => (
            <li key={step} className="flex gap-3 text-sm">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                {index + 1}
              </span>
              <span className="pt-0.5 text-muted-foreground">{step}</span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

export function NextAction({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardContent className="flex flex-col gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wide text-primary uppercase">What to do now</p>
          <p className="mt-1 text-lg font-semibold">{title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{body}</p>
        </div>
        {action}
      </CardContent>
    </Card>
  );
}
