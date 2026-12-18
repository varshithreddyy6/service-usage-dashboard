import { NextResponse } from 'next/server';
import { loadDataset } from '@/lib/data';
export const dynamic = 'force-dynamic';
export function GET() {
  try { return NextResponse.json(loadDataset()); }
  catch (error) { console.error('Unable to load usage dataset', error); return NextResponse.json({ error: 'Unable to read or process the usage dataset.' }, { status: 500 }); }
}
