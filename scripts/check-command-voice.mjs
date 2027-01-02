// Explicit one-off smoke test only. Never log credentials, response bodies or personal data.
if (process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_GIT_COMMIT_REF === 'codex/pearson-command-centre-jan02') {
 const key = process.env.OPENAI_API_KEY?.trim();
 if (!key) console.log('Voice check: MISSING');
 else try {
  const r=await fetch('https://api.openai.com/v1/audio/speech',{
   method:'POST', headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({model:'gpt-4o-mini-tts',voice:'cedar',input:'Voice check complete.',instructions:'Speak clearly in a calm British accent.',speed:1,response_format:'mp3'}),signal:AbortSignal.timeout(20000)
  });
  if (r.ok) {
   const b=new Uint8Array(await r.arrayBuffer());
   const mp3=b.length>1000 && ((b[0]===255 && (b[1]&224)===224)||String.fromCharCode(...b.slice(0,3))==='ID3');
   console.log('Voice check: '+(mp3?'MP3 OK':'unexpected format')+' '+b.length+' bytes');
  } else {
   const data=await r.json().catch(()=>null);
   const info=data?.error;
   const description=String(info?.message??'');
   const problem=[info?.code,info?.type].find(v=>['invalid_api_key','insufficient_quota','rate_limit_exceeded','model_not_found','billing_hard_limit_reached','billing_not_active'].includes(v)) ||
   (/quota|credits|billing|balance/i.test(description)?'quota or billing':/rate limit|per minute|per day|too many requests/i.test(description)?'rate limit':!data?'non-JSON error':'unclassified');
   console.log('Voice check: HTTP '+r.status+' '+problem+' retry-after '+(Number(r.headers.get('retry-after'))||'unspecified'));
  }
 } catch {console.log('Voice check: network error')}
} else console.log('Voice check: skipped outside preview branch');
