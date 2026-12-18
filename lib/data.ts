import fs from 'node:fs';
import path from 'node:path';

export type RawRecord = { date?: unknown; service?: unknown; region?: unknown; requests?: unknown; errors?: unknown; p95_ms?: unknown; cost_usd?: unknown };
export type UsageRecord = { date: string; service: string; region: string; requests: number; errors: number; p95_ms: number | null; cost_usd: number | null };
export type ConflictDetail = { date: string; service: string; region: string; recordCount: number };
export type Diagnostics = {
  originalRecords: number; validRecords: number; duplicatesRemoved: number; recordsExcluded: number;
  missingLatency: number; invalidLatency: number; missingCosts: number; invalidCosts: number;
  conflictingGroups: number; conflictRecords: number; conflicts: ConflictDetail[];
};
export type Dataset = { records: UsageRecord[]; services: string[]; dates: string[]; diagnostics: Diagnostics };

export const normalizeService = (value: string) => value.trim().toLowerCase();
const validDate = (v: unknown): string | null => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const parsed = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v ? v : null;
};
const nonnegative = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isRecord = (value: unknown): value is RawRecord => typeof value === 'object' && value !== null && !Array.isArray(value);
type Candidate = { record: UsageRecord; rawKey: string; missingLatency: boolean; invalidLatency: boolean; missingCost: boolean; invalidCost: boolean };

export function processRows(rows: unknown[]): Dataset {
  const diagnostics: Diagnostics = { originalRecords: rows.length, validRecords: 0, duplicatesRemoved: 0, recordsExcluded: 0, missingLatency: 0, invalidLatency: 0, missingCosts: 0, invalidCosts: 0, conflictingGroups: 0, conflictRecords: 0, conflicts: [] };
  const candidates: Candidate[] = [];
  for (const value of rows) {
    if (!isRecord(value)) { diagnostics.recordsExcluded++; continue; }
    const row = value;
    const date = validDate(row.date);
    const service = typeof row.service === 'string' ? normalizeService(row.service) : '';
    const region = typeof row.region === 'string' ? row.region.trim() : '';
    if (!date || !service || !region || !nonnegative(row.requests) || !Number.isInteger(row.requests) || !nonnegative(row.errors) || !Number.isInteger(row.errors) || row.errors > row.requests) { diagnostics.recordsExcluded++; continue; }
    const missingLatency = row.p95_ms === null || row.p95_ms === undefined;
    const latencyValue = nonnegative(row.p95_ms) ? row.p95_ms : null;
    const missingCost = row.cost_usd === null || row.cost_usd === undefined;
    const costValue = nonnegative(row.cost_usd) ? row.cost_usd : null;
    const record: UsageRecord = {
      date, service, region, requests: row.requests, errors: row.errors,
      p95_ms: latencyValue,
      cost_usd: costValue,
    };
    const validLatency = latencyValue !== null;
    const validCost = costValue !== null;
    candidates.push({
      record,
      rawKey: JSON.stringify(Object.keys(row).sort().map(k => [k, (row as Record<string, unknown>)[k]])),
      missingLatency, invalidLatency: !missingLatency && !validLatency,
      missingCost, invalidCost: !missingCost && !validCost,
    });
  }

  // Compare all original source fields before normalization: only exact source copies are removed.
  const seen = new Set<string>();
  const retained = candidates.filter(candidate => {
    if (seen.has(candidate.rawKey)) { diagnostics.duplicatesRemoved++; return false; }
    seen.add(candidate.rawKey);
    return true;
  });
  // Count field-quality issues after exact duplicate removal.
  diagnostics.missingLatency = retained.filter(c => c.missingLatency).length;
  diagnostics.invalidLatency = retained.filter(c => c.invalidLatency).length;
  diagnostics.missingCosts = retained.filter(c => c.missingCost).length;
  diagnostics.invalidCosts = retained.filter(c => c.invalidCost).length;
  const records = retained.map(c => c.record);

  // Preserve and report differing rows that share normalized service, date, and region.
  const groups = new Map<string, UsageRecord[]>();
  for (const r of records) { const k = JSON.stringify([r.date, r.service, r.region]); groups.set(k, [...(groups.get(k) ?? []), r]); }
  for (const group of groups.values()) if (group.length > 1) {
    diagnostics.conflictingGroups++;
    diagnostics.conflictRecords += group.length;
    diagnostics.conflicts.push({ date: group[0].date, service: group[0].service, region: group[0].region, recordCount: group.length });
  }
  diagnostics.validRecords = records.length;
  const dates = [...new Set(records.map(r => r.date))].sort();
  const services = [...new Set(records.map(r => r.service))].sort();
  return { records: records.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service) || a.region.localeCompare(b.region)), services, dates, diagnostics };
}

export function loadDataset(): Dataset {
  const file = path.join(process.cwd(), 'data', 'service-usage.json');
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(parsed)) throw new Error('Dataset root must be a JSON array');
  return processRows(parsed);
}
