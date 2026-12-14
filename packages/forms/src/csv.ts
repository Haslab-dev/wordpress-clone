import type { FormField } from './types';

function csvEscape(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function submissionsToCsv(
  fields: FormField[],
  submissions: Array<{
    id: string;
    dataJson: string;
    status: string;
    createdAt: number;
  }>,
): string {
  const headers = ['id', 'status', 'created_at', ...fields.map((f) => f.name)];
  const rows = submissions.map((sub) => {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(sub.dataJson) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
    return [
      sub.id,
      sub.status,
      new Date(sub.createdAt).toISOString(),
      ...fields.map((f) => parsed[f.name] ?? ''),
    ]
      .map(csvEscape)
      .join(',');
  });

  return [headers.map(csvEscape).join(','), ...rows].join('\n');
}
