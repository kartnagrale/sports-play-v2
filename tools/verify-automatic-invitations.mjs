import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import crypto from 'node:crypto';

// Explicit recipient required: this check sends real invitations. Re-running
// never automatically repeats a recorded delivery attempt.
const recipient=process.env.PLAYARC_VERIFY_EMAIL;
if(!recipient || !/^[^\s@]+@[^\s@]+$/.test(recipient))throw Error('Supply PLAYARC_VERIFY_EMAIL for the authorized recipient');
const base='https://demo.playarc.tech';
const dir=process.env.PLAYARC_PRIVATE_DIR || `${process.env.LOCALAPPDATA}/PlayArc/laptop-demo`;
const credentials=JSON.parse(await fs.readFile(`${dir}/admin.credentials.json`,'utf8'));
const cookies=new Map();
async function call(path,method='GET',body){
  let csrf;
  if(method!=='GET')csrf=(await call('/api/auth/csrf')).data.token;
  const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',Origin:base,Cookie:[...cookies].map(([k,v])=>`${k}=${v}`).join(';'),...(csrf?{'X-XSRF-TOKEN':csrf}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(40000)});
  for(const c of r.headers.getSetCookie()){const p=c.split(';')[0],i=p.indexOf('=');cookies.set(p.slice(0,i),p.slice(i+1));}
  return {status:r.status,data:await r.json().catch(()=>null)};
}
const login=await call('/api/auth/login','POST',credentials);
if(login.status!==200)throw Error(`Login failed: ${login.status}`);
const stateFile=`${dir}/automatic-invitation-check.json`;
let state=JSON.parse(await fs.readFile(stateFile,'utf8').catch(()=>'null')) || {recipient};
if(state.recipient!==recipient)throw Error('The recorded verification belongs to a different recipient');
const save=()=>fs.writeFile(stateFile,JSON.stringify(state));
if(!state.existingAttempted){
  const sql=`select json_build_object('userId',u.id,'championshipId',r.championship_id,'active',u.account_enabled) from play_neml.users u join play_neml.championship_roles r on r.user_id=u.id where u.email='${recipient.replaceAll("'","''")}' and r.role='CHAMPIONSHIP_ADMIN';`;
  const rows=execFileSync('docker',['exec','playarc-laptop-demo-db-1','psql','-U','playarc_owner','-d','playarc_demo','-Atc',sql]).toString().trim().split(/\r?\n/).filter(Boolean);
  if(rows.length!==1)throw Error('Expected one existing championship administrator for the requested recipient');
  const account=JSON.parse(rows[0]);
  state.existingAttempted=true;await save();
  if(account.active)state.existingResult='ALREADY_ACTIVE';
  else {
    const sent=await call(`/api/championships/${account.championshipId}/accounts/${account.userId}/setup-email`,'POST');
    state.existingResult=sent.status===200?sent.data?.status:`HTTP_${sent.status}`;
    state.existingInvitation=sent.data?.invitation;
  }
  await save();
}
if(!state.automaticAttempted){
  const [local,domain]=recipient.split('@');
  if(domain.toLowerCase()!=='gmail.com')throw Error('Automatic verification uses a Gmail alias of the authorized mailbox');
  state.automaticAlias=`${local}+playarc-verify-${crypto.randomBytes(3).toString('hex')}@${domain}`;
  state.automaticAttempted=true;await save();
  const created=await call('/api/championships','POST',{name:'Automatic invitation verification',sportType:'BADMINTON',isPublic:false,adminFullName:'Invitation Verification',adminEmail:state.automaticAlias,adminMobile:'9999999999'});
  state.automaticResult=created.status===200?created.data?.admin?.emailStatus:`HTTP_${created.status}`;
  state.automaticAccount=created.data;await save();
}
const report={checkedAt:new Date().toISOString(),origin:base,existingAccountInvitation:state.existingResult,automaticCreationEmail:state.automaticResult,automaticCreationUsedManualSendEndpoint:false,automaticRecipient:'Gmail plus alias of the authorized mailbox; address withheld',passwordsChanged:false,automaticRetries:false};
await fs.mkdir('docs/playarc/evidence',{recursive:true});
await fs.writeFile('docs/playarc/evidence/automatic-invitations-live.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
if(!['ACCEPTED','ALREADY_ACTIVE'].includes(state.existingResult)||state.automaticResult!=='ACCEPTED')process.exitCode=1;
