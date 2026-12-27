import fs from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';

// Reads credentials only from private files; evidence contains no response bodies or tokens.
const base = process.env.PLAYARC_TEST_ORIGIN || 'http://127.0.0.1:18095';
const privateDir = process.env.PLAYARC_PRIVATE_DIR || `${process.env.LOCALAPPDATA}/PlayArc/laptop-demo`;
const WebSocketClient=createRequire(import.meta.url)(`${privateDir}/probes/node_modules/ws`);
const credentials = JSON.parse(await fs.readFile(`${privateDir}/admin.credentials.json`, 'utf8'));
const results = [];
const cookies = new Map();
const check = (name, pass, status) => results.push({name, pass, ...(status === undefined ? {} : {status})});
async function request(path, method = 'GET', body, extra = {}) {
  const r = await fetch(base + path, {method, headers: {'Content-Type':'application/json', Cookie:[...cookies].map(([k,v])=>`${k}=${v}`).join(';'), ...extra}, ...(body === undefined ? {} : {body:JSON.stringify(body)}), signal:AbortSignal.timeout(15000)});
  for (const c of r.headers.getSetCookie()) { const pair=c.split(';')[0]; const i=pair.indexOf('='); cookies.set(pair.slice(0,i),pair.slice(i+1)); }
  return {status:r.status, headers:r.headers, data:await r.json().catch(()=>null)};
}
async function handshake(origin) {
  const url = new URL('/ws', base);
  return await new Promise((resolve,reject)=>{
    const req=(url.protocol==='https:'?https:http).get(url,{headers:{Origin:origin,Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Version':'13','Sec-WebSocket-Key':crypto.randomBytes(16).toString('base64')}},r=>{r.resume();resolve(r.statusCode);});
    req.on('upgrade',(r,s)=>{s.destroy();resolve(r.statusCode);}); req.on('error',reject); req.setTimeout(15000,()=>req.destroy(Error('Handshake timeout')));
  });
}
async function stomp(token) {
  const ws = new WebSocketClient(base.replace(/^http/,'ws')+'/ws',{origin:'https://demo.playarc.tech'});
  try {
    const frame=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('STOMP timeout')),10000);
      ws.onopen=()=>ws.send(`CONNECT\naccept-version:1.2\n${token?`Authorization:Bearer ${token}\n`:''}heart-beat:0,0\n\n\0`);
      ws.onmessage=e=>{clearTimeout(timeout);resolve(String(e.data));}; ws.onclose=()=>{clearTimeout(timeout);resolve('ERROR closed');}; ws.onerror=()=>{clearTimeout(timeout);reject(Error('WebSocket failed'));};
    });
    return frame.startsWith('CONNECTED')?'CONNECTED':frame.startsWith('ERROR')?'ERROR':'OTHER';
  } finally {ws.close();}
}
async function liveUpdates() {
  let state=JSON.parse(await fs.readFile(`${privateDir}/websocket-smoke-private.json`,'utf8').catch(()=>'null'));
  async function post(path,body){const csrf=(await request('/api/auth/csrf')).data.token;return request(path,'POST',body,{'X-XSRF-TOKEN':csrf});}
  if(!state){
    const email=`playarc-ws-${crypto.randomUUID()}@example.invalid`,password=crypto.randomBytes(24).toString('base64url');
    const created=await post('/api/championships',{name:'PlayArc WebSocket verification',sportType:'BADMINTON',isPublic:false,adminFullName:'Synthetic Connection Tester',adminEmail:email,adminMobile:'9999999999'});
    if(created.status!==200)throw Error(`WebSocket test provisioning: ${created.status}`);
    state={championshipId:created.data.championship.id,userId:created.data.admin.userId,email,password,setupPath:created.data.admin.setupPath};
    await fs.writeFile(`${privateDir}/websocket-smoke-private.json`,JSON.stringify(state));
    check('inactive synthetic account login denied',(await post('/api/auth/login',{email,password})).status===401);
    const token=state.setupPath.split('=')[1];
    check('synthetic account activation',(await post('/api/auth/activate',{token,password})).status===204);
    check('used setup token rejected',(await post('/api/auth/activate',{token,password})).status===400);
  }
  const testerLogin=await post('/api/auth/login',{email:state.email,password:state.password});
  if(testerLogin.status!==200)throw Error(`Synthetic tester login: ${testerLogin.status}`);
  const invited=JSON.parse(await fs.readFile(`${privateDir}/email-smoke-private.json`,'utf8'));
  const foreignSend=await post(`/api/championships/${invited.championshipId}/accounts/${invited.userId}/setup-email`);
  check('cross-tenant email send rejected',foreignSend.status===403,foreignSend.status);
  const prefix=`/api/championships/${state.championshipId}`;
  const tenant=await request(prefix);
  if(tenant.data?.name!=='PlayArc WebSocket verification')throw Error('Live-update test tenant guard failed');
  let cfg=(await request(prefix+'/settings')).data;
  if(!cfg.auctionId){
    const csrf=(await request('/api/auth/csrf')).data.token;
    const configured=await request(prefix+'/settings','PUT',{auctionName:'HTTPS connection verification',maxSquadSize:12,purseLimit:10000,minMale:0,minFemale:0,playerBasePrice:100,bidIncrement:10,timerSeconds:30,customRules:'{}',expectedVersion:cfg.version},{'X-XSRF-TOKEN':csrf});
    if(configured.status!==200)throw Error(`Test auction configuration: ${configured.status}`);
    cfg=configured.data;
  }
  const sockets=[];
  let original;
  async function change(status){const csrf=(await request('/api/auth/csrf')).data.token;return request(`${prefix}/auctions/${cfg.auctionId}/admin/set-status`,'POST',{status},{'X-XSRF-TOKEN':csrf});}
  try {
    original=(await request(`${prefix}/auctions/${cfg.auctionId}/state`)).data.status;
    for(let i=0;i<2;i++){
      const ws=new WebSocketClient(base.replace(/^http/,'ws')+'/ws',{origin:'https://demo.playarc.tech'});
      sockets.push(ws);ws.frames=[];
      await new Promise((resolve,reject)=>{
        const t=setTimeout(()=>reject(Error('Live client connection timeout')),10000);
        ws.on('open',()=>ws.send(`CONNECT\naccept-version:1.2\nAuthorization:Bearer ${cookies.get('neml_auth')}\nheart-beat:0,0\n\n\0`));
        ws.on('message',b=>{const f=b.toString();ws.frames.push(f);if(f.startsWith('CONNECTED')){clearTimeout(t);resolve();}});
        ws.on('error',()=>{clearTimeout(t);reject(Error('Live client connection failed'));});
      });
      ws.send(`SUBSCRIBE\nid:smoke-${i}\ndestination:/topic/championship/${state.championshipId}/auction/${cfg.auctionId}\nack:auto\n\n\0`);
    }
    await new Promise(r=>setTimeout(r,500));
    const changed=await change('PAUSED');
    check('test auction state changed',changed.status===200,changed.status);
    const deadline=Date.now()+10000;
    while(Date.now()<deadline&&!sockets.every(ws=>ws.frames.some(f=>f.startsWith('MESSAGE'))))await new Promise(r=>setTimeout(r,50));
    for(let i=0;i<sockets.length;i++){
      const f=sockets[i].frames.find(f=>f.startsWith('MESSAGE'));
      const payload=f?JSON.parse(f.slice(f.indexOf('\n\n')+2).replace(/\0+$/,'')):null;
      check(`live state received by client ${i+1}`,payload?.type==='STATE'&&payload.data?.status==='PAUSED');
    }
  } finally {
    if(original)check('test auction status restored',(await change(original)).status===200);
    sockets.forEach(ws=>ws.close());
    check('synthetic test session revoked',(await post('/api/auth/logout')).status===204);
  }
}
try {
  check('health',(await request('/api/health')).status===200);
  check('login page',(await fetch(base+'/login')).status===200);
  check('anonymous session denied',(await request('/api/auth/me')).status===401);
  const noCsrfLogin=await request('/api/auth/login','POST',credentials);
  check('login without CSRF denied',[401,403].includes(noCsrfLogin.status),noCsrfLogin.status);
  const csrf=await request('/api/auth/csrf');
  check('CSRF token issued',csrf.status===200 && !!csrf.data?.token);
  const login=await request('/api/auth/login','POST',credentials,{'X-XSRF-TOKEN':csrf.data.token});
  check('existing administrator login',login.status===200,login.status);
  check('token absent from login body',login.status===200 && !login.data?.token);
  const authCookie=login.headers.getSetCookie().find(c=>c.startsWith('neml_auth=')) || '';
  check('Secure HttpOnly SameSite cookie',/; Secure/i.test(authCookie)&&/; HttpOnly/i.test(authCookie)&&/; SameSite=Lax/i.test(authCookie));
  check('authenticated session',(await request('/api/auth/me')).status===200);
  const path='/api/championships/00000000-0000-0000-0000-000000000001/accounts/00000000-0000-0000-0000-000000000002/setup-email';
  const noCsrfMail=await request(path,'POST');
  check('email send without CSRF denied',[401,403].includes(noCsrfMail.status),noCsrfMail.status);
  const foreignHandshake=await handshake('https://foreign.example');
  check('foreign WebSocket origin denied',[401,403].includes(foreignHandshake),foreignHandshake);
  check('configured WebSocket origin accepted',(await handshake('https://demo.playarc.tech'))===101);
  check('anonymous STOMP rejected',(await stomp())==='ERROR');
  if(login.status===200) check('authenticated STOMP connected',(await stomp(cookies.get('neml_auth')))==='CONNECTED');
  if(login.status===200&&process.env.PLAYARC_TEST_LIVE_UPDATES==='true')await liveUpdates();
} catch(e) {check('test execution',false,e.message);}
const report={checkedAt:new Date().toISOString(),origin:base,scope:'Login/cookie/CSRF/email authorization and WebSocket checks. No email sent by this script. Optional live-update test configures only the dedicated smoke-test championship and restores its auction status.',liveUpdatesEnabled:process.env.PLAYARC_TEST_LIVE_UPDATES==='true',results};
await fs.mkdir('docs/playarc/evidence',{recursive:true});
await fs.writeFile(`docs/playarc/evidence/${base.startsWith('https:')?'https':'local'}-smoke.json`,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
if(results.some(r=>!r.pass))process.exitCode=1;
