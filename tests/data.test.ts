import { describe, it, expect } from 'vitest';
import { normalizeService, processRows, type RawRecord } from '../lib/data';
import { calculateMetrics, filterRecords } from '../lib/metrics';
import { findAlerts } from '../lib/alerts';

const row = (overrides: Record<string, unknown> = {}): RawRecord => ({
  date: '2026-10-01', service: ' Payments-API ', region: 'ap-south-1',
  requests: 100, errors: 2, p95_ms: 120, cost_usd: 4, ...overrides,
});

describe('usage data processing', () => {
  it('normalizes service names', () => expect(normalizeService(' Payments-API ')).toBe('payments-api'));

  it('removes only exact source duplicate records', () => {
    const d = processRows([row(), row()]);
    expect(d.records).toHaveLength(1);
    expect(d.diagnostics.duplicatesRemoved).toBe(1);
  });

  it('retains and flags differing same-date service-region records', () => {
    const d = processRows([row(), row({ service: 'payments-api', requests: 90 })]);
    expect(d.records).toHaveLength(2);
    expect(d.diagnostics.conflictingGroups).toBe(1);
    expect(d.diagnostics.conflictRecords).toBe(2);
  });

  it('excludes missing latency from latency metrics only', () => {
    const d = processRows([row({ p95_ms: null }), row({ date: '2026-10-02', p95_ms: 200 })]);
    const m = calculateMetrics(d.records);
    expect(m.requests).toBe(200);
    expect(m.meanRecordedP95).toBe(200);
    expect(d.diagnostics.missingLatency).toBe(1);
    expect(d.diagnostics.invalidLatency).toBe(0);
  });

  it('distinguishes invalid latency and cost values from missing values', () => {
    const d = processRows([
      row({ p95_ms: -4, cost_usd: -1 }),
      row({ date: '2026-10-02', p95_ms: '120ms', cost_usd: '4.00' }),
      row({ date: '2026-10-03', p95_ms: null, cost_usd: null }),
    ]);
    expect(d.diagnostics.invalidLatency).toBe(2);
    expect(d.diagnostics.missingLatency).toBe(1);
    expect(d.diagnostics.invalidCosts).toBe(2);
    expect(d.diagnostics.missingCosts).toBe(1);
  });

  it('counts missing and invalid fields after duplicate removal', () => {
    const duplicate = row({ p95_ms: null, cost_usd: -1 });
    const d = processRows([duplicate, duplicate]);
    expect(d.diagnostics.duplicatesRemoved).toBe(1);
    expect(d.diagnostics.missingLatency).toBe(1);
    expect(d.diagnostics.invalidLatency).toBe(0);
    expect(d.diagnostics.missingCosts).toBe(0);
    expect(d.diagnostics.invalidCosts).toBe(1);
  });

  it('excludes invalid cost without excluding record usage', () => {
    const d = processRows([row({ cost_usd: -5 })]);
    const m = calculateMetrics(d.records);
    expect(d.records).toHaveLength(1);
    expect(m.requests).toBe(100);
    expect(m.cost).toBe(0);
    expect(d.diagnostics.invalidCosts).toBe(1);
  });

  it('calculates aggregate request totals and weighted error rate', () => {
    const d = processRows([row({ requests: 100, errors: 10 }), row({ date: '2026-10-02', requests: 900, errors: 9 })]);
    const m = calculateMetrics(d.records);
    expect(m.requests).toBe(1000);
    expect(m.errors).toBe(19);
    expect(m.errorRate).toBeCloseTo(1.9);
  });

  it('filters records by service for downstream metrics', () => {
    const d = processRows([row({ service: 'api-a', requests: 100 }), row({ service: 'api-b', requests: 900 })]);
    const selected = filterRecords(d.records, 'api-a');
    expect(selected.map(r => r.service)).toEqual(['api-a']);
    expect(calculateMetrics(selected).requests).toBe(100);
    expect(filterRecords(d.records, 'all')).toHaveLength(2);
  });

  it('excludes malformed non-object rows instead of throwing', () => {
    const d = processRows([null, 'bad', [], row()]);
    expect(d.records).toHaveLength(1);
    expect(d.diagnostics.recordsExcluded).toBe(3);
  });

  it('calculates mean recorded p95 with every retained record as one observation', () => {
    const d = processRows([
      row({ p95_ms: 100 }),
      row({ p95_ms: 300, requests: 110 }),
      row({ date: '2026-10-02', p95_ms: 800 }),
    ]);
    expect(calculateMetrics(d.records).meanRecordedP95).toBe(400);
  });

  it('flags latency deterioration using dataset-anchored seven-day windows', () => {
    const records: ReturnType<typeof processRows>['records'] = [];
    for (let day = 1; day <= 14; day++) {
      records.push({ ...row({ date: `2026-10-${String(day).padStart(2, '0')}`, p95_ms: day >= 8 ? 300 : 100 }), service: 'svc' } as (typeof records)[number]);
    }
    const alert = findAlerts(records).find(a => a.metric === 'latency' && a.service === 'svc');
    expect(alert).toBeDefined();
    expect(alert?.previous).toBe(100);
    expect(alert?.recent).toBe(300);
  });
});
