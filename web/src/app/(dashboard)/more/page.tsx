'use client';

import Link from 'next/link';
import {
  BarChart3,
  Clock,
  GraduationCap,
  MapPin,
  MessageSquare,
  School,
  User,
} from 'lucide-react';

import { HrGuard } from '@/components/layout/HrGuard';
import { PageHeader } from '@/components/layout/page';
import { Card, CardContent } from '@/components/ui/card';

const LINKS = [
  { href: '/hr/training', label: 'Course list', note: 'Add courses and attach a feedback form', icon: GraduationCap },
  { href: '/hr/feedback', label: 'Feedback forms', note: 'Write the questions employees fill after a course', icon: School },
  { href: '/hr/training/feedback', label: 'Read feedback', note: 'See what employees submitted', icon: MessageSquare },
  { href: '/hr/training/reports', label: 'Training reports', note: 'Who still needs training days', icon: BarChart3 },
  { href: '/hr/work-hours', label: 'Work hours', note: 'Office start time, late, and half-day rules', icon: Clock },
  { href: '/hr/geofence', label: 'Offices', note: 'Places where employees can check in', icon: MapPin },
  { href: '/profile', label: 'My profile', note: 'Your account details', icon: User },
];

export default function MorePage() {
  return (
    <HrGuard>
      <PageHeader title="More" description="Open a tool below. Daily training work is on the Trainings tab." />
      <div className="grid gap-3">
        {LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href}>
              <Card>
                <CardContent className="flex items-center gap-3">
                  <span className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" />
                  </span>
                  <span>
                    <span className="block font-semibold">{item.label}</span>
                    <span className="block text-sm text-muted-foreground">{item.note}</span>
                  </span>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </HrGuard>
  );
}
