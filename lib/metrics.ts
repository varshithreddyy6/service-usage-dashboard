import type { UsageRecord } from './data';
export type Metrics = { requests: number; errors: number; errorRate: number; cost: number; meanRecordedP95: number | null; records: number };
export function filterRecords(records: UsageRecord[], service: string): UsageRecord[] {
  return service === 'all' ? records : records.filter(record => record.service === service);
}
export function calculateMetrics(records: UsageRecord[]): Metrics {
 const requests=records.reduce((s,r)=>s+r.requests,0), errors=records.reduce((s,r)=>s+r.errors,0);
 const latencies=records.filter(r=>r.p95_ms!==null).map(r=>r.p95_ms as number);
 return {requests,errors,errorRate:requests?errors/requests*100:0,cost:Math.round(records.reduce((s,r)=>s+(r.cost_usd??0),0)*100)/100,meanRecordedP95:latencies.length?latencies.reduce((a,b)=>a+b,0)/latencies.length:null,records:records.length};
}
export function serviceRows(records: UsageRecord[]) { return [...new Set(records.map(r=>r.service))].sort().map(service=>({service,...calculateMetrics(records.filter(r=>r.service===service))})); }
