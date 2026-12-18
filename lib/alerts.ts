import type { UsageRecord } from './data';
import { calculateMetrics } from './metrics';
export type Alert = { service:string; metric:'latency'|'error rate'; previous:number; recent:number; change:number; unit:string };
const DAY=86400000;
export function findAlerts(records:UsageRecord[]):Alert[]{
 if(!records.length)return[];
 const anchor=Math.max(...records.map(r=>Date.parse(`${r.date}T00:00:00Z`)));
 const recentStart=anchor-6*DAY, previousStart=anchor-13*DAY, previousEnd=anchor-7*DAY;
 const alerts:Alert[]=[];
 for(const service of [...new Set(records.map(r=>r.service))]){
  const svc=records.filter(r=>r.service===service);
  const recent=svc.filter(r=>{const t=Date.parse(`${r.date}T00:00:00Z`);return t>=recentStart&&t<=anchor});
  const prev=svc.filter(r=>{const t=Date.parse(`${r.date}T00:00:00Z`);return t>=previousStart&&t<=previousEnd});
  if(new Set(recent.map(r=>r.date)).size<4||new Set(prev.map(r=>r.date)).size<4)continue;
  const a=calculateMetrics(recent),b=calculateMetrics(prev);
  if(a.meanRecordedP95!==null&&b.meanRecordedP95!==null&&a.meanRecordedP95>=b.meanRecordedP95*1.25&&a.meanRecordedP95-b.meanRecordedP95>=50) alerts.push({service,metric:'latency',previous:b.meanRecordedP95,recent:a.meanRecordedP95,change:(a.meanRecordedP95/b.meanRecordedP95-1)*100,unit:'%'});
  if(a.errorRate-b.errorRate>=2)alerts.push({service,metric:'error rate',previous:b.errorRate,recent:a.errorRate,change:a.errorRate-b.errorRate,unit:'pp'});
 }
 return alerts;
}
