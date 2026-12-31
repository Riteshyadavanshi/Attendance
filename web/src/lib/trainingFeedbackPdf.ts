import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

import { uniqueDownloadName, type FeedbackFormPacket, type FeedbackQuestion } from '@/lib/api';

const RATING_NOTE = 'Please Note: 1=Poor, 2=Fair, 3=Good, 4=Very good, 5=Excellent (Use tick mark)';

function sanitizeFilename(name: string) {
  return name.replace(/[^\w\s-]/g, '').replace(/\s+/g, '-').slice(0, 80) || 'feedback-form';
}

function line(value?: string | number | null) {
  const text = value == null ? '' : String(value).trim();
  return text || '________________________________';
}

function durationText(packet: FeedbackFormPacket) {
  const days = packet.duration_days ? `${packet.duration_days} day${packet.duration_days === 1 ? '' : 's'}` : '';
  const dates = [packet.start_date, packet.end_date].filter(Boolean).join(' to ');
  return [days, dates].filter(Boolean).join(' · ');
}

function programText(packet: FeedbackFormPacket) {
  return [packet.training_title, packet.location].filter(Boolean).join(' · ');
}

function mark(answers: Record<string, string | number> | undefined, id: string, n: number) {
  return Number(answers?.[id]) === n ? 'X' : '';
}

function lastY(doc: jsPDF, fallback: number) {
  return ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback) + 8;
}

function ratingRows(
  questions: FeedbackQuestion[],
  answers: Record<string, string | number> | undefined,
) {
  return questions
    .filter((q) => q.type === 'rating')
    .map((q) => [q.label, ...[1, 2, 3, 4, 5].map((n) => mark(answers, q.id, n))]);
}

function addHeader(doc: jsPDF, packet: FeedbackFormPacket, margin: number) {
  let y = 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(packet.organization_name || 'Training Feedback Form', margin, y, { align: 'left' });
  y += 7;
  doc.setFontSize(14);
  doc.text(packet.title || 'Training Feedback Form', 105, y, { align: 'center' });
  y += 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const rows = [
    ['Employee ID/ SAP No:', line(packet.employee_code)],
    ['Name of the Participant:', line(packet.employee_name)],
    ['Name of Program and Institute:', line(programText(packet))],
    ['Programme Duration:', line(durationText(packet))],
  ];
  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(value), margin + 58, y);
    y += 6;
  }
  return y + 2;
}

function addNote(doc: jsPDF, margin: number, y: number) {
  doc.setFontSize(9);
  doc.setFont('helvetica', 'italic');
  doc.text(RATING_NOTE, margin, y);
  doc.setFont('helvetica', 'normal');
  return y + 6;
}

function addRatingTable(
  doc: jsPDF,
  title: string,
  questions: FeedbackQuestion[],
  answers: Record<string, string | number> | undefined,
  margin: number,
  y: number,
) {
  if (!questions.length) return y;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(title, margin, y);
  y += 2;
  autoTable(doc, {
    startY: y,
    head: [['Description', '1', '2', '3', '4', '5']],
    body: ratingRows(questions, answers),
    styles: { fontSize: 8, cellPadding: 1.6, valign: 'middle' },
    headStyles: { fillColor: [29, 78, 216], halign: 'center' },
    tableWidth: 182,
    columnStyles: {
      0: { cellWidth: 132 },
      1: { cellWidth: 10, halign: 'center' },
      2: { cellWidth: 10, halign: 'center' },
      3: { cellWidth: 10, halign: 'center' },
      4: { cellWidth: 10, halign: 'center' },
      5: { cellWidth: 10, halign: 'center' },
    },
    margin: { left: margin, right: margin },
  });
  return lastY(doc, y);
}

export function downloadFeedbackFormPdf(packet: FeedbackFormPacket) {
  const answers = packet.answers ?? {};
  const questions = packet.questions ?? [];
  const official = questions.some((q) => q.id === 'a_design' || q.id === 'b_overall');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  let y = addHeader(doc, packet, margin);

  if (official) {
    y = addNote(doc, margin, y);
    const sectionA = questions.filter((q) => q.section?.startsWith('A)'));
    const sectionB = questions.filter((q) => q.section?.startsWith('B)'));
    y = addRatingTable(doc, 'A) Training Content', sectionA, answers, margin, y);
    y = addNote(doc, margin, y);
    y = addRatingTable(
      doc,
      'B) To what extent are you satisfied with the following?',
      sectionB,
      answers,
      margin,
      y,
    );

    const facultyName = String(answers.c_faculty ?? '');
    const facultyScore = Number(answers.c_faculty_score ?? 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('C) Faculty Evaluation', margin, y);
    y += 2;
    autoTable(doc, {
      startY: y,
      head: [['Topic / Faculty', '1', '2', '3', '4', '5']],
      body: [
        [
          facultyName || ' ',
          ...[1, 2, 3, 4, 5].map((n) => (facultyScore === n ? 'X' : '')),
        ],
        [' ', '', '', '', '', ''],
        [' ', '', '', '', '', ''],
      ],
      styles: { fontSize: 8, cellPadding: 2, minCellHeight: 8 },
      headStyles: { fillColor: [29, 78, 216], halign: 'center' },
      tableWidth: 182,
      columnStyles: {
        0: { cellWidth: 132 },
        1: { cellWidth: 10, halign: 'center' },
        2: { cellWidth: 10, halign: 'center' },
        3: { cellWidth: 10, halign: 'center' },
        4: { cellWidth: 10, halign: 'center' },
        5: { cellWidth: 10, halign: 'center' },
      },
      margin: { left: margin, right: margin },
    });
    y = lastY(doc, y);

    const texts = questions.filter((q) => q.type === 'text' && q.id !== 'c_faculty');
    for (const question of texts) {
      if (y > 260) {
        doc.addPage();
        y = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      const label = doc.splitTextToSize(question.label, 180);
      doc.text(label, margin, y);
      y += label.length * 5;
      doc.setFont('helvetica', 'normal');
      const answer = String(answers[question.id] ?? '').trim();
      const lines = doc.splitTextToSize(answer || '________________________________________________________________', 180);
      doc.text(lines, margin, y);
      y += Math.max(lines.length, 2) * 5 + 3;
    }
  } else {
    if (packet.description) {
      doc.setFontSize(10);
      doc.text(doc.splitTextToSize(packet.description, 180), margin, y);
      y += 10;
    }
    y = addNote(doc, margin, y);
    y = addRatingTable(doc, 'Ratings', questions.filter((q) => q.type === 'rating'), answers, margin, y);
    for (const question of questions.filter((q) => q.type !== 'rating')) {
      if (y > 260) {
        doc.addPage();
        y = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(doc.splitTextToSize(question.label, 180), margin, y);
      y += 6;
      doc.setFont('helvetica', 'normal');
      const value =
        question.type === 'choice' || question.type === 'text'
          ? String(answers[question.id] ?? '')
          : String(answers[question.id] ?? '');
      doc.text(doc.splitTextToSize(value || '________________________________', 180), margin, y);
      y += 10;
    }
  }

  const who = packet.employee_code || packet.training_title || packet.title;
  doc.save(uniqueDownloadName(`${sanitizeFilename(`${packet.title}-${who}`)}.pdf`));
}
