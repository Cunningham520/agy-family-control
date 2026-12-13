import { Writable } from 'node:stream';
import { createInterface } from 'node:readline/promises';
import { validateSafeHttpUrl } from './state.mjs';

// Codes are entered only at a muted terminal prompt, never via argv or files.
async function promptCode(origin, familyId) {
  if (!process.stdin.isTTY || !process.stderr.isTTY) throw new Error('interactive_terminal_required');
  const output = new Writable({write(_data, _enc, callback) { callback(); }});
  const rl = createInterface({input:process.stdin,output,terminal:true,historySize:0});
  const controller = new AbortController();
  rl.on('SIGINT',()=>controller.abort());
  try {
    process.stderr.write(`View code for ${origin} · ${familyId} (hidden, Enter skips) `);
    return (await rl.question('', {signal:controller.signal})).trim();
  } finally {
    rl.close();
    process.stderr.write('\n');
  }
}

export async function queryViews(hosts, readCode = promptCode, request = fetch) {
  const tasks=[];
  for (const host of hosts) {
    const familyId=String(host.familyId || '').toLowerCase();
    const label=String(host.label || '').replace(/[\x00-\x1f\x7f]/g,'').slice(0,40);
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(familyId)) {
      tasks.push({label,error:'family_id_required'});
      continue;
    }
    let origin;
    try { origin=new URL(validateSafeHttpUrl(host.dashboardUrl || host.apiUrl,'dashboardUrl')).origin; }
    catch { tasks.push({label,error:'https_required'}); continue; }
    const code=await readCode(origin,familyId);
    if (!/^fcv1-[a-f0-9-]{36}$/.test(code)) {
      tasks.push({label,error:code?'invalid_code':'skipped'});
      continue;
    }
    tasks.push((async()=>{
      try {
        const response=await request(origin+'/api/v1/dashboard/usage-preview',{
          redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),
          headers:{'X-Agy-View-Family':familyId,'X-Agy-View-Code':code,Accept:'application/json'},
        });
        if (!response.ok) return {label,error:`http_${response.status}`};
        const row=await response.json();
        if (row.familyId!==familyId || !Array.isArray(row.buckets)) return {label,error:'scope_mismatch'};
        // Never print arbitrary server output, headers or response bodies.
        return {label,origin,familyId,serverTimeMs:Number(row.serverTimeMs),steps:Number(row.steps),tokens:Number(row.tokens),
          online:row.online==null?null:Number(row.online),
          buckets:row.buckets.filter(b=>/^[a-z0-9._-]{2,48}$/.test(b.bucketId) && Number.isFinite(b.remainingPpm) &&
            b.remainingPpm>=0 && b.remainingPpm<=1000000 && b.resetAtMs>row.serverTimeMs).slice(0,32).map(b=>({
              bucketId:b.bucketId,remainingPercent:b.remainingPpm/10000,resetAtMs:Number(b.resetAtMs),
              sampledAtMs:Number(b.updatedAtMs),stale:!b.updatedAtMs || row.serverTimeMs-b.updatedAtMs>900000,
            }))};
      } catch {return {label,error:'unavailable'};}
    })());
  }
  return Promise.all(tasks);
}

export async function showViews(ctx,store,selectors,json) {
  if (!selectors.length || selectors.length>8) {
    ctx.writeErr('Usage: agy-family-control host overview <label|id> [more labels, up to 8] [--json]\n');
    return 1;
  }
  const hosts=selectors.map(s=>store.hosts.find(h=>h.id===s || h.label?.toLowerCase()===s.toLowerCase()));
  if (hosts.some(h=>!h)) {ctx.writeErr('Unknown dashboard. Use host ls.\n');return 1;}
  try {
    const views=await queryViews(hosts);
    if (json) ctx.writeOut(JSON.stringify({views},null,2)+'\n');
    else for (const v of views) {
      ctx.writeOut(`${v.label} · ${v.error || `${v.tokens} tokens · ${v.steps} steps · ${v.online ?? '—'} online`}\n`);
      for (const b of v.buckets || []) ctx.writeOut(`  ${b.bucketId} ${b.remainingPercent.toFixed(1)}%${b.stale?' (stale)':''} · ${new Date(b.sampledAtMs).toLocaleString()} · reset ${new Date(b.resetAtMs).toLocaleString()}\n`);
    }
    return views.some(v=>v.error)?1:0;
  } catch {ctx.writeErr('Interactive view cancelled or terminal unavailable.\n');return 1;}
}
