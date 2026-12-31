import { API_BASE_URL } from '@/lib/constants';
import type { Role } from '@/lib/constants';
import type { Enrollment, TrainingProgress } from '@/lib/training-api';
import { useAuthStore, type AuthUser } from '@/stores/authStore';

type RequestOptions = {
  method?: string;
  body?: unknown;
  auth?: boolean;
};

type Session = {
  access_token: string;
  refresh_token: string;
  user: Omit<AuthUser, 'roles'> & { roles: string[] };
};

export function saveSession(data: Session): void {
  useAuthStore.getState().setAuth(data.access_token, data.refresh_token, {
    ...data.user,
    roles: (data.user.roles ?? ['employee']) as Role[],
  });
}

function handleSessionExpired(): void {
  if (typeof window === 'undefined') return;
  useAuthStore.getState().logout();
  if (window.location.pathname !== '/login') {
    window.location.replace('/login');
  }
}

let refreshing: Promise<boolean> | null = null;

/** Gets a new access token once, even when several requests fail together. */
function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    const { refreshToken } = useAuthStore.getState();
    if (!refreshToken) return false;
    const response = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (response.ok) {
      saveSession((await response.json()).data);
      return true;
    }
    // A server fault is not an expired session, so do not sign the user out for it.
    if (response.status >= 500) throw new Error('The server is not responding. Try again.');
    return false;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function errorMessage(json: unknown, status: number): string {
  const body = json as {
    error?: { message?: string };
    detail?: string | { msg?: string; loc?: (string | number)[] }[];
  } | null;
  if (body?.error?.message) return body.error.message;
  if (typeof body?.detail === 'string') return body.detail;
  if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
    const { loc, msg } = body.detail[0];
    const field = String(loc?.[loc.length - 1] ?? '').replace(/_/g, ' ');
    return field ? `${field}: ${msg}` : String(msg);
  }
  return `Request failed (${status})`;
}

async function send(path: string, options: RequestOptions, retry = true): Promise<Response> {
  const { method = 'GET', body, auth = true } = options;
  const isForm = body instanceof FormData;
  const headers: Record<string, string> = isForm ? {} : { 'Content-Type': 'application/json' };
  const token = useAuthStore.getState().accessToken;
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/v1${path}`, {
      method,
      headers,
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }

  if (auth && response.status === 401) {
    if (retry && (await refreshSession())) return send(path, options, false);
    handleSessionExpired();
    throw new Error('Your session expired. Please sign in again.');
  }
  if (!response.ok) {
    throw new Error(errorMessage(await response.json().catch(() => null), response.status));
  }
  return response;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options);
  return (await response.json()).data as T;
}

/** Downloads a report. A plain link cannot send the access token. */
export async function downloadFile(path: string, fallbackName = 'report.csv'): Promise<void> {
  const response = await send(path, {});
  const name = /filename="?([^";]+)"?/.exec(response.headers.get('Content-Disposition') ?? '')?.[1];
  saveBlob(await response.blob(), name ?? fallbackName);
}

export function uniqueDownloadName(filename: string): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const nonce = Math.random().toString(36).slice(2).padEnd(4, '0').slice(0, 4);
  const dot = filename.lastIndexOf('.');
  const base = (dot > 0 ? filename.slice(0, dot) : filename) || 'download';
  const ext = dot > 0 ? filename.slice(dot) : '';
  return `${base}-${stamp}-${nonce}${ext}`;
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = uniqueDownloadName(name);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function queryString(params: Record<string, string | number | boolean | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

export const authApi = {
  login: (identifier: string, password: string) =>
    apiRequest<Session>('/auth/login', {
      method: 'POST',
      body: { identifier, password },
      auth: false,
    }),
  requestCode: (identifier: string) =>
    apiRequest<null>('/auth/otp/request', { method: 'POST', body: { identifier }, auth: false }),
  setPassword: (identifier: string, code: string, password: string) =>
    apiRequest<null>('/auth/otp/confirm', {
      method: 'POST',
      body: { identifier, code, password },
      auth: false,
    }),
};

export const attendanceApi = {
  today: () => apiRequest<Record<string, unknown>>('/attendance/today'),
  checkIn: (payload: {
    face_image: string;
    latitude: number;
    longitude: number;
    accuracy?: number;
    device_info?: Record<string, string>;
  }) => apiRequest<Record<string, unknown>>('/attendance/check-in', { method: 'POST', body: payload }),
  checkOut: (payload: {
    face_image: string;
    latitude: number;
    longitude: number;
    accuracy?: number;
  }) => apiRequest<Record<string, unknown>>('/attendance/check-out', { method: 'POST', body: payload }),
  dashboard: () => apiRequest<Record<string, unknown>>('/attendance/dashboard'),
  lateToday: () =>
    apiRequest<{
      date: string;
      late_after_time: string;
      total_late: number;
      items: LateTodayEntry[];
    }>('/attendance/late-today'),
  lateLeaderboard: () =>
    apiRequest<{
      scope: string;
      total_late_days: number;
      total_employees: number;
      items: LateLeaderboardEntry[];
    }>('/attendance/late-leaderboard'),
  history: async () => {
    const data = await apiRequest<Record<string, unknown>[] | null>('/attendance/history');
    return Array.isArray(data) ? data : [];
  },
};

export const faceApi = {
  status: () =>
    apiRequest<{ face_enrolled: boolean; version: number; enrolled_at: string | null }>('/face/status'),
  enroll: (images: {
    front: string;
    left: string;
    right: string;
    up: string;
    down: string;
  }) => apiRequest<{ face_enrolled: boolean; version: number }>('/face/enroll', { method: 'POST', body: images }),
};

export type OfficeLocation = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  is_active: boolean;
};

export type EmployeeRecord = {
  id: string;
  employee_code: string;
  full_name: string;
  cadre: string | null;
  zone: string | null;
  workplace: string | null;
  designation: string | null;
  mobile: string | null;
  department_id: string | null;
  face_enrolled: boolean;
  is_active: boolean;
  is_activated: boolean;
  email: string | null;
};

export type EmployeeDetail = {
  employee: EmployeeRecord;
  progress: TrainingProgress;
  trainings: Enrollment[];
};

export type EmployeePage = {
  items: EmployeeRecord[];
  page: number;
  limit: number;
  total: number;
  has_more: boolean;
};

export type EmployeeFilters = {
  page?: number;
  limit?: number;
  search?: string;
  cadre?: string;
  zone?: string;
  active?: boolean;
};

export type ImportResult = {
  dry_run: boolean;
  created: number;
  updated: number;
  unchanged: number;
  error_count: number;
  errors: RowError[];
};

export type RowError = { row: number; sap_id: string; message: string };

export const employeesApi = {
  list: (filters: EmployeeFilters) => apiRequest<EmployeePage>(`/employees${queryString(filters)}`),
  get: (id: string) => apiRequest<EmployeeDetail>(`/employees/${id}`),
  create: (payload: {
    email: string;
    password?: string;
    employee_code: string;
    full_name: string;
    cadre?: string;
    zone?: string;
    workplace?: string;
    designation?: string;
    mobile?: string;
    gender?: string;
    date_of_birth?: string;
    roles?: string[];
  }) => apiRequest<EmployeeRecord>('/employees', { method: 'POST', body: payload }),
  update: (
    id: string,
    payload: Partial<
      Pick<
        EmployeeRecord,
        'full_name' | 'cadre' | 'zone' | 'workplace' | 'designation' | 'mobile' | 'is_active'
      >
    >,
  ) => apiRequest<EmployeeRecord>(`/employees/${id}`, { method: 'PATCH', body: payload }),
  importCsv: (file: File, dryRun: boolean) => {
    const body = new FormData();
    body.append('file', file);
    return apiRequest<ImportResult>(`/employees/import?dry_run=${dryRun}`, { method: 'POST', body });
  },
  me: () => apiRequest<EmployeeProfile>('/employees/me'),
  updateMe: (payload: { gender?: string | null; date_of_birth?: string | null; location?: string | null }) =>
    apiRequest<EmployeeProfile>('/employees/me', { method: 'PATCH', body: payload }),
};

export type EmployeeProfile = {
  id: string;
  employee_code: string;
  full_name: string;
  cadre: string | null;
  zone: string | null;
  workplace: string | null;
  mobile: string | null;
  designation: string | null;
  department_id: string | null;
  department_name: string | null;
  gender: string | null;
  date_of_birth: string | null;
  age: number | null;
  location: string | null;
  email: string | null;
  face_enrolled: boolean;
};

export type LateTodayEntry = {
  rank: number;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  designation: string | null;
  check_in_at: string | null;
  minutes_late: number;
};

export type LateLeaderboardEntry = {
  rank: number;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  designation: string | null;
  late_days: number;
  total_minutes_late: number;
  last_late_at: string | null;
};

export type AttendanceRules = {
  work_start_time: string;
  work_end_time: string;
  late_threshold_minutes: number;
  half_day_threshold_hours: number;
  standard_hours: number;
  working_days: number[];
  timezone?: string;
  late_after_time?: string;
  check_in_opens_at?: string;
  check_in_early_buffer_minutes?: number;
};

export const attendanceRulesApi = {
  get: () => apiRequest<AttendanceRules>('/attendance-rules'),
  update: (payload: {
    work_start_time: string;
    work_end_time: string;
    late_threshold_minutes: number;
    half_day_threshold_hours?: number;
    standard_hours: number;
    working_days?: number[];
  }) => apiRequest<AttendanceRules>('/attendance-rules', { method: 'PUT', body: payload }),
};

export const officeLocationApi = {
  list: () => apiRequest<OfficeLocation[]>('/office-locations'),
  /** The office that applies at this position. */
  current: (latitude: number, longitude: number) =>
    apiRequest<OfficeLocation | null>(
      `/office-locations/current${queryString({ latitude, longitude })}`,
    ),
  save: (payload: {
    name: string;
    latitude: number;
    longitude: number;
    radius_meters?: number;
  }) => apiRequest<OfficeLocation>('/office-locations', { method: 'POST', body: payload }),
  update: (id: string, payload: Partial<OfficeLocation>) =>
    apiRequest<OfficeLocation>(`/office-locations/${id}`, { method: 'PATCH', body: payload }),
};

export type FeedbackQuestion = {
  id: string;
  type: 'rating' | 'text' | 'choice';
  label: string;
  required: boolean;
  options?: string[];
  section?: string | null;
};

export type FeedbackFormRecord = {
  id: string;
  title: string;
  description: string | null;
  questions: FeedbackQuestion[];
  is_active: boolean;
  is_default?: boolean;
  response_count: number;
  created_at: string | null;
  already_submitted?: boolean;
};

export type FeedbackFormPacket = FeedbackFormRecord & {
  enrollment_id?: string;
  training_title?: string;
  location?: string | null;
  duration_days?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  employee_code?: string | null;
  employee_name?: string | null;
  organization_name?: string | null;
  answers?: Record<string, string | number>;
};

export type FeedbackFormPage = {
  items: FeedbackFormRecord[];
  page: number;
  limit: number;
  total: number;
  has_more: boolean;
};

export type FeedbackQuestionStat = {
  id: string;
  label: string;
  type: string;
  response_count: number;
  average?: number | null;
  distribution?: Record<string, number>;
  option_counts?: Record<string, number>;
  recent_texts?: string[];
};

export type FeedbackFormDashboard = {
  form_id: string;
  title: string;
  total_responses: number;
  questions: FeedbackQuestionStat[];
};

export type FeedbackSubmission = {
  id: string;
  employee_name: string | null;
  employee_code: string | null;
  answers: Record<string, string | number>;
  submitted_at: string | null;
};

export const feedbackFormsApi = {
  listHr: async (page = 1, limit = 20): Promise<FeedbackFormPage> => {
    const data = await apiRequest<FeedbackFormPage>(`/feedback-forms?page=${page}&limit=${limit}`);
    return { ...data, items: data?.items ?? [] };
  },
  listActive: async () => {
    try {
      const data = await apiRequest<FeedbackFormRecord[]>('/feedback-forms/available');
      return Array.isArray(data) ? data : [];
    } catch {
      // Older API: HR GET /feedback-forms returns { items } instead of an array.
      const data = await apiRequest<FeedbackFormRecord[] | FeedbackFormPage>('/feedback-forms');
      if (Array.isArray(data)) return data;
      return (data?.items ?? []).filter((f) => f.is_active);
    }
  },
  get: (id: string) => apiRequest<FeedbackFormRecord>(`/feedback-forms/${id}`),
  create: (payload: { title: string; description?: string; questions: FeedbackQuestion[] }) =>
    apiRequest<FeedbackFormRecord>('/feedback-forms', { method: 'POST', body: payload }),
  update: (
    id: string,
    payload: {
      title?: string;
      description?: string | null;
      questions?: FeedbackQuestion[];
      is_active?: boolean;
    },
  ) => apiRequest<FeedbackFormRecord>(`/feedback-forms/${id}`, { method: 'PATCH', body: payload }),
  remove: (id: string) =>
    apiRequest<void>(`/feedback-forms/${id}`, { method: 'DELETE' }),
  dashboard: (id: string) => apiRequest<FeedbackFormDashboard>(`/feedback-forms/${id}/dashboard`),
  responses: async (id: string, page = 1, limit = 20) => {
    const data = await apiRequest<{
      items: FeedbackSubmission[];
      page: number;
      limit: number;
      total: number;
      has_more: boolean;
    }>(`/feedback-forms/${id}/responses?page=${page}&limit=${limit}`);
    return { ...data, items: data?.items ?? [] };
  },
  submit: (id: string, answers: Record<string, string | number>) =>
    apiRequest<void>(`/feedback-forms/${id}/submit`, { method: 'POST', body: { answers } }),
  popupPending: () => apiRequest<FeedbackFormRecord[]>('/feedback-forms/popup-pending'),
  dismissPopup: (id: string) =>
    apiRequest<void>(`/feedback-forms/${id}/dismiss-popup`, { method: 'POST' }),
};

export type HrDashboard = {
  date: string;
  cycle_year: string;
  required_days: number;
  today: {
    total_employees: number;
    present: number;
    on_training: number;
    absent: number;
    late: number;
    half_day: number;
    attendance_rate: number;
  };
  attendance_trend: {
    date: string;
    present: number;
    on_training: number;
    absent: number;
    late: number;
    half_day: number;
  }[];
  training: {
    compliance_rate: number;
    compliant_employees: number;
    total_employees: number;
    by_cadre: { name: string; compliant: number; pending: number }[];
    by_zone: { name: string; compliant: number; pending: number }[];
    popularity: { title: string; selected: number; completed: number }[];
  };
  days_distribution: { days: string; employees: number }[];
  late_leaders: { name: string; sap_id: string; late_days: number }[];
  decisions: { priority: 'high' | 'medium' | 'low'; title: string; detail: string; href: string }[];
};

export const hrDashboardApi = {
  get: () => apiRequest<HrDashboard>('/hr/dashboard'),
};
