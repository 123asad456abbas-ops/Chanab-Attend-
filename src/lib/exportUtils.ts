import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AbsenceRankEntry, ClassSection, MonthlyStudentReport, SchoolClass } from '../types';

export function sanitizeCsvCell(val: string | number): string {
  const raw = String(val ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (
    formulaSafe.includes(',') ||
    formulaSafe.includes('"') ||
    formulaSafe.includes('\n') ||
    formulaSafe.includes('\r')
  ) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const csvContent = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) => r.map(sanitizeCsvCell).join(',')),
  ].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportMonthlyReportPDF(params: {
  schoolName: string;
  monthLabel: string;
  year: number;
  className: string;
  sectionName: string;
  workingDays: number;
  reports: MonthlyStudentReport[];
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 68, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(`${params.schoolName} — Monthly Attendance Report`, 36, 32);
  doc.setFontSize(10);
  doc.text(
    `Period: ${params.monthLabel} ${params.year}   |   Class: ${params.className}   |   Section: ${params.sectionName}   |   Working Days: ${params.workingDays}`,
    36,
    52
  );

  autoTable(doc, {
    startY: 86,
    head: [
      [
        'Roll No',
        'Student Name',
        'Class / Section',
        'Working Days',
        'Present',
        'Absent',
        'Leave',
        'Late',
        'Attendance %',
      ],
    ],
    body: params.reports.map((r) => [
      r.student.rollNumber,
      r.student.fullName,
      `${r.className} - ${r.sectionName}`,
      String(r.workingDays),
      String(r.presentDays),
      String(r.absentDays),
      String(r.leaveDays),
      String(r.lateDays),
      `${r.attendancePercentage.toFixed(1)}%`,
    ]),
    headStyles: {
      fillColor: [19, 46, 83],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    styles: {
      fontSize: 9,
      cellPadding: 6,
    },
  });

  doc.save(`Chenab_Attend_Report_${params.monthLabel}_${params.year}.pdf`);
}

export function exportAbsenceRankingCSV(
  monthLabel: string,
  year: number,
  rankings: AbsenceRankEntry[]
): void {
  downloadCSV(
    `Chenab_Attend_Absence_Ranking_${monthLabel}_${year}.csv`,
    ['Rank', 'Roll Number', 'Student Name', 'Class', 'Section', 'Absent Days', 'Leave Days', 'Present Days', 'Attendance %'],
    rankings.map((r) => [
      r.rank,
      r.student.rollNumber,
      r.student.fullName,
      r.className,
      r.sectionName,
      r.absentDays,
      r.leaveDays,
      r.presentDays,
      `${r.attendancePercentage.toFixed(1)}%`,
    ])
  );
}

export interface ParsedImportStudent {
  fullName: string;
  rollNumber: string;
  classId: string;
  sectionId: string;
  classLabel: string;
  sectionLabel: string;
  fatherName?: string;
  studentCode?: string;
  enrollmentDate: string;
  error?: string;
}

export async function parseStudentImportFile(
  file: File,
  classes: SchoolClass[],
  sections: ClassSection[],
  defaultDate: string,
  fallbackClassId?: string,
  fallbackSectionId?: string
): Promise<ParsedImportStudent[]> {
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Import file exceeds the 2 MB security limit.');
  }
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith('.csv') && !lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
    throw new Error('Only .csv, .xlsx, or .xls files are permitted.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellFormula: false, cellHTML: false });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) {
    throw new Error('The uploaded spreadsheet does not contain any readable sheets.');
  }
  const rawRows = XLSX.utils
    .sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' })
    .slice(0, 2000);

  return rawRows.map((raw) => {
    const normalized: Record<string, string> = Object.create(null);
    Object.keys(raw).forEach((k) => {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      const cleanKey = k.trim().toLowerCase().replace(/[\s_-]+/g, '');
      if (cleanKey === '__proto__' || cleanKey === 'constructor' || cleanKey === 'prototype') return;
      normalized[cleanKey] = String(raw[k] ?? '').trim().slice(0, 160);
    });

    const fullName =
      normalized.fullname || normalized.studentname || normalized.name || '';
    const rollNumber =
      normalized.rollnumber || normalized.rollno || normalized.roll || '';
    const fatherName = normalized.fathername || normalized.guardian || '';
    const studentCode = normalized.studentid || normalized.studentcode || normalized.code || '';
    const enrollmentDate =
      /^\d{4}-\d{2}-\d{2}$/.test(normalized.enrollmentdate || '')
        ? normalized.enrollmentdate
        : defaultDate;

    const rawClass = (normalized.class || normalized.classname || '').toLowerCase();
    const rawSection = (normalized.section || normalized.sectionname || '').toLowerCase();

    let matchedClass = classes.find(
      (c) =>
        c.name.toLowerCase() === rawClass ||
        String(c.gradeLevel) === rawClass.replace(/[^0-9]/g, '')
    );
    if (!matchedClass && fallbackClassId) {
      matchedClass = classes.find((c) => c.id === fallbackClassId);
    }

    let matchedSection = matchedClass
      ? sections.find(
          (s) =>
            s.classId === matchedClass!.id &&
            (s.name.toLowerCase() === rawSection ||
              s.name.toLowerCase() === rawSection.replace('section ', ''))
        )
      : undefined;

    if (!matchedSection && fallbackSectionId && (!rawSection || matchedClass?.id === fallbackClassId)) {
      matchedSection = sections.find((s) => s.id === fallbackSectionId);
    }

    let error: string | undefined;
    if (!fullName) error = 'Missing student name';
    else if (!rollNumber) error = 'Missing roll number';
    else if (!matchedClass) error = `Unknown class "${rawClass || 'blank'}"`;
    else if (!matchedSection) error = `Unknown section "${rawSection || 'blank'}" for ${matchedClass.name}`;

    return {
      fullName,
      rollNumber,
      classId: matchedClass?.id || '',
      sectionId: matchedSection?.id || '',
      classLabel: matchedClass?.name || rawClass || '-',
      sectionLabel: matchedSection?.name || rawSection || '-',
      fatherName: fatherName || undefined,
      studentCode: studentCode || undefined,
      enrollmentDate,
      error,
    };
  });
}
