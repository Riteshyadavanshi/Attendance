import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

import { feedbackFormsApi, type FeedbackFormDashboard, type FeedbackSubmission } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

function sanitizeFilename(name: string) {
  return name.replace(/[^\w\s-]/g, '').replace(/\s+/g, '-').slice(0, 80) || 'feedback';
}

function escapeCsv(value: string) {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export async function fetchAllFeedbackResponses(formId: string): Promise<FeedbackSubmission[]> {
  const all: FeedbackSubmission[] = [];
  let page = 1;
  let hasMore = true;
  while (hasMore) {
    const data = await feedbackFormsApi.responses(formId, page, 100);
    all.push(...data.items);
    hasMore = data.has_more;
    page += 1;
  }
  return all;
}

export function exportFeedbackCsv(
  dashboard: FeedbackFormDashboard,
  responses: FeedbackSubmission[],
) {
  const headers = [
    'Employee name',
    'Employee code',
    'Submitted at',
    ...dashboard.questions.map((q) => q.label),
  ];
  const rows = responses.map((r) => [
    r.employee_name ?? '',
    r.employee_code ?? '',
    r.submitted_at ? formatDateTime(r.submitted_at) : '',
    ...dashboard.questions.map((q) => String(r.answers[q.id] ?? '')),
  ]);
  const csv = [headers, ...rows].map((row) => row.map((c) => escapeCsv(c)).join(',')).join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(dashboard.title)}-responses.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportFeedbackPdf(
  dashboard: FeedbackFormDashboard,
  responses: FeedbackSubmission[],
) {
  const doc = new jsPDF({ orientation: responses.length > 8 ? 'landscape' : 'portrait' });
  const margin = 14;
  let y = 18;

  doc.setFontSize(16);
  doc.text(dashboard.title, margin, y);
  y += 8;
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`${dashboard.total_responses} total responses · exported ${new Date().toLocaleString()}`, margin, y);
  y += 10;
  doc.setTextColor(0);

  doc.setFontSize(12);
  doc.text('Question summary', margin, y);
  y += 4;

  const summaryRows = dashboard.questions.map((q) => {
    if (q.type === 'rating') {
      return [q.label, 'Rating', String(q.response_count), q.average != null ? `${q.average} avg` : '—'];
    }
    if (q.type === 'choice') {
      const top = Object.entries(q.option_counts ?? {}).sort((a, b) => b[1] - a[1])[0];
      return [q.label, 'Choice', String(q.response_count), top ? `${top[0]} (${top[1]})` : '—'];
    }
    return [q.label, 'Text', String(q.response_count), 'See responses table'];
  });

  autoTable(doc, {
    startY: y,
    head: [['Question', 'Type', 'Answers', 'Highlight']],
    body: summaryRows,
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [59, 130, 246] },
    margin: { left: margin, right: margin },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = ((doc as any).lastAutoTable?.finalY ?? y) + 12;

  doc.setFontSize(12);
  doc.text('All responses', margin, y);
  y += 2;

  const responseHead = [
    'Employee',
    'Code',
    'Submitted',
    ...dashboard.questions.map((q) => q.label.slice(0, 24)),
  ];
  const responseBody = responses.map((r) => [
    r.employee_name ?? '—',
    r.employee_code ?? '—',
    r.submitted_at ? formatDateTime(r.submitted_at) : '—',
    ...dashboard.questions.map((q) => String(r.answers[q.id] ?? '—')),
  ]);

  autoTable(doc, {
    startY: y,
    head: [responseHead],
    body: responseBody,
    styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: [59, 130, 246] },
    margin: { left: margin, right: margin },
    columnStyles: dashboard.questions.reduce<Record<number, { cellWidth: number }>>((acc, _, i) => {
      acc[3 + i] = { cellWidth: 28 };
      return acc;
    }, {}),
  });

  doc.save(`${sanitizeFilename(dashboard.title)}-responses.pdf`);
}
