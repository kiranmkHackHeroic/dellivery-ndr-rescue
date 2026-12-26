import {randomUUID} from 'node:crypto';

export async function createSandboxTenant({
  baseUrl=process.env.TMS_BASE_URL||'https://d2fx6o52qv8n2b.cloudfront.net',
  fetchFn=fetch,
  sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),
  idempotencyKey=randomUUID(),
}={}) {
  let lastError;
  for(let attempt=0;attempt<5;attempt++) {
    let response;
    try {
      response=await fetchFn(`${baseUrl}/v1/sandbox/tenants`,{
        method:'POST',
        headers:{'Content-Type':'application/json','Idempotency-Key':idempotencyKey},
        body:JSON.stringify({name:'Rescue evaluation demo'}),
        signal:AbortSignal.timeout(15000),
      });
    } catch(error) {
      lastError=error;
      if(attempt===4) break;
      await sleep(500*2**attempt);
      continue;
    }
    if(response.ok) {
      let data;
      try { data=await response.json(); }
      catch { throw Error('Sandbox tenant response was not valid JSON'); }
      const apiKey=data.api_key||data.key||data.token||data.tenant?.api_key;
      if(typeof apiKey!=='string'||!apiKey) throw Error('Sandbox tenant response missing API key');
      return apiKey;
    }
    let responseText='';
    try { responseText=await response.text(); } catch {}
    let message='';
    try {
      const data=JSON.parse(responseText);
      message=typeof data.error==='string'?data.error:(typeof data.message==='string'?data.message:'');
    } catch {
      message=responseText.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
    }
    lastError=Error(`Sandbox tenant creation failed: HTTP ${response.status}${message?' — '+message.slice(0,160):''}`);
    if(response.status!==429&&response.status<500) throw lastError;
    if(attempt===4) break;
    const retryAfter=Number(response.headers.get('retry-after'));
    await sleep(retryAfter>0?retryAfter*1000:500*2**attempt);
  }
  throw lastError||Error('Sandbox tenant creation failed');
}
