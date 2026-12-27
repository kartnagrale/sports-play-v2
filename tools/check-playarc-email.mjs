import fs from 'node:fs/promises';
const base='https://demo.playarc.tech';
const dir=process.env.PLAYARC_PRIVATE_DIR || `${process.env.LOCALAPPDATA}/PlayArc/laptop-demo`;
const credentials=JSON.parse(await fs.readFile(`${dir}/admin.credentials.json`,'utf8'));
// This probe sends real mail. Recipient selection is explicit, not a runtime allowlist.
const recipient=process.env.PLAYARC_EMAIL_TEST_RECIPIENT;
if(!recipient)throw Error('Supply PLAYARC_EMAIL_TEST_RECIPIENT to authorize the test invitation');
const cookies=new Map();
async function call(path,method='GET',body){
  let csrf;
  if(method!=='GET')csrf=(await call('/api/auth/csrf')).data.token;
  const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',Origin:base,Cookie:[...cookies].map(([k,v])=>`${k}=${v}`).join(';'),...(csrf?{'X-XSRF-TOKEN':csrf}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
  for(const c of r.headers.getSetCookie()){const p=c.split(';')[0],i=p.indexOf('=');cookies.set(p.slice(0,i),p.slice(i+1));}
  return {status:r.status,data:await r.json().catch(()=>null)};
}
const login=await call('/api/auth/login','POST',credentials);
if(login.status!==200)throw Error(`Login failed: ${login.status}`);
let state=JSON.parse(await fs.readFile(`${dir}/email-smoke-private.json`,'utf8').catch(()=>'null'));
if(state && state.recipient!==recipient)throw Error('An existing or legacy email checkpoint cannot be retargeted. Preserve it and use a separate private probe directory.');
if(!state){
  const created=await call('/api/championships','POST',{name:'PlayArc HTTPS email verification',sportType:'BADMINTON',isPublic:false,adminFullName:'PlayArc Demo Tester',adminEmail:recipient,adminMobile:'9999999999'});
  if(created.status!==200)throw Error(`Test provisioning failed: ${created.status}`);
  state={recipient,championshipId:created.data.championship.id,userId:created.data.admin.userId,
    emailStatus:created.data.admin.emailStatus,sendAttempted:true};
  await fs.writeFile(`${dir}/email-smoke-private.json`,JSON.stringify(state));
}
// An accepted send is never repeated automatically; delivery must be checked separately.
const status=state.emailStatus || 'NOT_RECORDED';
const result={checkedAt:new Date().toISOString(),origin:base,provisionedPrivateTestChampionship:true,recipient:'Explicitly selected test recipient (address withheld)',providerResult:status,inboxReceipt:'NOT_VERIFIED',activation:'Awaiting recipient; no existing password changed',automaticRetries:false};
await fs.mkdir('docs/playarc/evidence',{recursive:true});
await fs.writeFile('docs/playarc/evidence/email-smoke.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
if(status!=='ACCEPTED')process.exitCode=1;
