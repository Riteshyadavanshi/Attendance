import { apiRequest, downloadFile, queryString, type RowError } from '@/lib/api';

export const CATEGORIES = ['Technical/Functional', 'Behavioral'] as const;
export type Category = (typeof CATEGORIES)[number];
export type EnrollmentStatus = 'Selected' | 'In_Progress' | 'Completed' | 'Cancelled';

export type TrainingProgress = {
  cycle_year: string;
  cycle_start: string;
  cycle_end: string;
  required_days: number;
  completed_days: number;
  pending_days: number;
  compliant: boolean;
};

export type TrainingFeedback = {
  rating: number;
  comments: string | null;
  submitted_at: string | null;
};

/** What employees see before selecting. The API never sends duration or location here. */
export type CatalogTraining = {
  id: string;
  title: string;
  category: Category;
  description: string | null;
  my_status: EnrollmentStatus | null;
};

export type MyEnrollment = {
  id: string;
  training_id: string;
  title: string;
  category: Category;
  description: string | null;
  status: EnrollmentStatus;
  selected_date: string;
  location: string | null;
  start_date: string | null;
  end_date: string | null;
  completion_date: string | null;
  days_credited: number | null;
  cycle_year: string;
  cancel_reason: string | null;
  feedback: TrainingFeedback | null;
  feedback_form_id: string | null;
  feedback_form_title: string | null;
};

export type Enrollment = Omit<MyEnrollment, 'description' | 'location'> & {
  employee_id: string;
  sap_id: string;
  employee_name: string;
  email: string;
  cadre: string | null;
  zone: string | null;
  duration_days: number;
  location: string | null;
};

export type Training = {
  id: string;
  title: string;
  category: Category;
  description: string | null;
  duration_days: number;
  location: string | null;
  status: 'Active' | 'Archived';
  open_count: number;
  completed_count: number;
  feedback_form_id: string | null;
};

export type TrainingInput = Pick<
  Training,
  'title' | 'category' | 'description' | 'duration_days' | 'status'
> & { location: string; feedback_form_id: string | null };

export type Paged<T> = {
  items: T[];
  page: number;
  limit: number;
  total: number;
  has_more: boolean;
};

export type GroupStat = {
  name: string;
  total: number;
  compliant: number;
  pending: number;
  rate: number;
  average_days: number;
};

export type TrainingSummary = {
  cycle_year: string;
  required_days: number;
  total_employees: number;
  compliant_employees: number;
  compliance_rate: number;
  completed_trainings: number;
  courses_conducted: number;
  average_rating: number | null;
  rating_count: number;
  by_cadre: GroupStat[];
  by_zone: GroupStat[];
  popularity: {
    title: string;
    category: string;
    selected: number;
    completed: number;
    average_rating: number | null;
  }[];
};

export type ReportFilters = { cycle?: string; cadre?: string; zone?: string; search?: string };

export type BulkResult = { updated: number; skipped: number; reasons?: string[] };

export type CompletionResult = {
  dry_run: boolean;
  completed: number;
  error_count: number;
  errors: RowError[];
};

const post = <T>(path: string, body: unknown) => apiRequest<T>(path, { method: 'POST', body });

export const trainingApi = {
  catalog: () => apiRequest<CatalogTraining[]>('/trainings/catalog'),
  mine: () =>
    apiRequest<{ progress: TrainingProgress; max_open: number; items: MyEnrollment[] }>(
      '/trainings/my',
    ),
  enroll: (id: string) =>
    post<{ id: string; title: string; location: string }>(`/trainings/${id}/enroll`, undefined),
  submitFeedback: (enrollmentId: string, rating: number, comments: string) =>
    post<null>(`/trainings/enrollments/${enrollmentId}/feedback`, { rating, comments }),
  feedbackForm: (enrollmentId: string) =>
    apiRequest<import('@/lib/api').FeedbackFormPacket>(
      `/trainings/enrollments/${enrollmentId}/feedback-form`,
    ),
  submitFeedbackForm: (enrollmentId: string, answers: Record<string, string | number>) =>
    post<null>(`/trainings/enrollments/${enrollmentId}/feedback-form`, { answers }),
  assign: (employee_id: string, training_id: string) =>
    post<{ id: string; status: string; title: string }>('/trainings/enrollments/assign', {
      employee_id,
      training_id,
    }),

  list: () => apiRequest<Training[]>('/trainings'),
  create: (body: TrainingInput) => post<Training>('/trainings', body),
  update: (id: string, body: Partial<TrainingInput>) =>
    apiRequest<Training>(`/trainings/${id}`, { method: 'PATCH', body }),

  enrollments: (
    filters: ReportFilters & {
      page?: number;
      limit?: number;
      status?: string;
      training_id?: string;
    },
  ) => apiRequest<Paged<Enrollment>>(`/trainings/enrollments${queryString(filters)}`),
  schedule: (ids: string[], start_date: string, end_date?: string) =>
    post<BulkResult>('/trainings/enrollments/schedule', { ids, start_date, end_date }),
  complete: (ids: string[], completion_date?: string) =>
    post<BulkResult>('/trainings/enrollments/complete', { ids, completion_date }),
  cancel: (ids: string[], reason: string) =>
    post<BulkResult>('/trainings/enrollments/cancel', { ids, reason }),
  completeCsv: (file: File, dryRun: boolean) => {
    const body = new FormData();
    body.append('file', file);
    return post<CompletionResult>(`/trainings/enrollments/complete-csv?dry_run=${dryRun}`, body);
  },
};

export const trainingReportsApi = {
  filters: () =>
    apiRequest<{ cadres: string[]; zones: string[]; cycles: string[]; current_cycle: string }>(
      '/training-analytics/filters',
    ),
  summary: (filters: ReportFilters) =>
    apiRequest<TrainingSummary>(`/training-analytics/summary${queryString(filters)}`),
  feedback: (filters: ReportFilters & { page?: number; limit?: number }) =>
    apiRequest<Paged<Enrollment>>(`/training-analytics/feedback${queryString(filters)}`),
  export: (report: 'compliance' | 'enrollments' | 'feedback', filters: ReportFilters) => {
    const fallback = {
      compliance: 'compliance.csv',
      enrollments: 'training-records.csv',
      feedback: 'training-feedback.csv',
    }[report];
    return downloadFile(`/training-analytics/export/${report}${queryString(filters)}`, fallback);
  },
  remind: (filters: ReportFilters) =>
    post<{ queued: number }>('/training-analytics/reminders', {
      cadre: filters.cadre || null,
      zone: filters.zone || null,
    }),
};

/** "2026-2027" is shown as "2026–27". */
export function cycleLabel(cycle: string): string {
  const [start, end] = cycle.split('-');
  return `${start}–${end?.slice(2) ?? ''}`;
}
