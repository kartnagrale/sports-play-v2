import { test, expect, request, type APIRequestContext, type Page } from "@playwright/test";
import { fixtureWrite } from "./configuration-fixture";
import crypto from "node:crypto";
import fs from "node:fs";

const api = process.env.PHASE3_API_URL || "http://localhost:58093/api";
const evidence = process.env.UI_EVIDENCE || "../output/auction-live-verification";
test.skip(!process.env.PHASE3_API_URL, "Requires the local isolated auction runtime");
test.setTimeout(240000);

async function command(client: APIRequestContext, path: string, data?: any, method="POST", status=200) {
  const prepared = await fixtureWrite(client, api, path, method, data, 3);
  const csrf = await (await client.get(api+"/auth/csrf")).json();
  const response = await client.fetch(api+path,{method,headers:{...prepared.headers,"X-XSRF-TOKEN":csrf.token},data:prepared.data});
  expect(response.status(),method+" "+path+" "+await response.text()).toBe(status);
  return status===204 ? null : response.json();
}
async function login(page: Page, account: {email:string,password:string}) {
  await page.goto("/login");
  await page.getByLabel("Email",{exact:true}).fill(account.email);
  await page.getByLabel("Password",{exact:true}).fill(account.password);
  await page.getByTestId("login-submit").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("navigation",{name:"Role-based navigation",exact:true})).toBeVisible();
}
async function bid(page: Page, amount:number) {
  await page.getByTestId("bid-amount").fill(String(amount));
  const response = page.waitForResponse(r=>r.url().endsWith("/bid")&&r.request().method()==="POST");
  await page.getByTestId("place-bid-btn").click();
  expect((await response).status()).toBe(200);
}
async function animation(page: Page, testId: string, result: string) {
  const card = page.getByTestId(testId);
  await expect(card).toBeVisible();
  await expect(card.locator("strong").filter({hasText:result}).first()).toBeVisible();
  await expect.poll(()=>card.locator("svg g").evaluateAll(nodes=>nodes.flatMap(n=>n.getAnimations().map(a=>(a as CSSAnimation).animationName)).some(name=>name.includes("strike")))).toBe(true);
}

async function verifyCatPlayback(page: Page, theme: string, price: string, screenshot: string) {
  const card = page.locator('[data-celebration="cat-dance"]');
  await expect(card).toHaveAttribute("data-theme", theme);
  await expect(card.getByTestId("sold-price")).toHaveText(price);
  await expect.poll(()=>card.locator("video").evaluate(v=>(v as HTMLVideoElement).currentTime)).toBeGreaterThan(.15);
  const state = () => card.evaluate(el => {
    const video = el.querySelector("video")!;
    const audio = el.querySelector("audio") || video;
    return {
      clip: video.currentSrc,
      videoTime: video.currentTime,
      videoFrames: video.getVideoPlaybackQuality().totalVideoFrames,
      audioTime: audio.currentTime,
      muted: audio.muted,
      paused: audio.paused,
      audioBytes: (audio as any).webkitAudioDecodedByteCount || 0,
    };
  });
  let playback = await state();
  const automatic = !playback.muted && !playback.paused && playback.audioBytes > 0;
  if (!automatic) await card.getByRole("button", {name: /Play sound|Play video and sound/}).click();
  await expect.poll(async () => {
    const current = await state();
    return !current.muted && !current.paused && current.audioBytes > 0;
  }).toBe(true);
  playback = await state();
  await page.screenshot({path: screenshot});
  return {theme, price, automatic, ...playback};
}

test("live multi-user mock verifies configuration, both themes, threshold playback and hammer outcomes", async({browser})=>{
  fs.mkdirSync(evidence,{recursive:true});
  const stamp=crypto.randomUUID().slice(0,8);
  const account={email:"live-auction-"+stamp+"@example.invalid",password:crypto.randomUUID()};
  const staff=await request.newContext(), owner=await request.newContext();
  const captains=[] as {account:{email:string,password:string};client:APIRequestContext;team:any}[];
  const contexts=await Promise.all(Array.from({length:5},()=>browser.newContext({viewport:{width:1672,height:941}})));
  const [admin,first,second,light,dark]=await Promise.all(contexts.map(c=>c.newPage()));
  const pages=[admin,first,second,light,dark];
  const errors:string[]=[];
  pages.forEach(p=>p.on("pageerror",e=>errors.push(e.message)));
  const results: Record<string,unknown>={};
  try {
    await command(staff,"/auth/login",{email:process.env.APP_BOOTSTRAP_EMAIL,password:process.env.APP_BOOTSTRAP_PASSWORD});
    const created=await command(staff,"/championships",{name:"Celebration Mock "+stamp,sportType:"BADMINTON",isPublic:true,adminFullName:"Mock Administrator",adminEmail:account.email,adminMobile:"9999999999"});
    const cid=created.championship.id, room=created.championship.roomCode;
    await command(owner,"/auth/activate",{token:created.admin.setupPath.split("=")[1],password:account.password},"POST",204);
    await command(owner,"/auth/login",account);
    const settings=await command(owner,`/championships/${cid}/settings`,{auctionName:"Live Celebration Mock",maxSquadSize:12,purseLimit:1000000,minMale:0,minFemale:0,playerBasePrice:50000,bidIncrement:10000,timerSeconds:300,customRules:"{}"},"PUT");
    const auction=`/championships/${cid}/auctions/${settings.auctionId}`;
    await login(admin,account);
    await admin.goto("/admin/championship-settings");
    const toggle=admin.getByRole("switch",{name:"Special cat celebration"});
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await expect(admin.getByRole("button",{name:"Save & activate"})).toBeDisabled();
    await admin.getByLabel("Minimum celebration price (₹)").fill("60000");
    const saved=admin.waitForResponse(r=>r.url().endsWith("/settings")&&r.request().method()==="PUT");
    await admin.getByRole("button",{name:"Save & activate"}).click();
    expect((await saved).status()).toBe(200);
    await admin.reload();
    await expect(toggle).toBeChecked();
    await expect(admin.getByLabel("Minimum celebration price (₹)")).toHaveValue("60000");
    await admin.screenshot({path:evidence+"/01-configured-price.png",fullPage:true});
    results.catCelebrationPrice=60000;
    for(const [name,shortCode] of [["Cedar Strikers","CS"],["Harbor Falcons","HF"],["Summit Eleven","SE"]]){
      const captainAccount={email:"live-"+shortCode+"-"+stamp+"@example.invalid",password:crypto.randomUUID()};
      const team=await command(owner,`/championships/${cid}/admin/teams`,{teamName:name,shortCode,captainFullName:name+" Captain",captainEmail:captainAccount.email,captainMobile:"9999999999"});
      const client=await request.newContext();
      await command(client,"/auth/activate",{token:team.setupPath.split("=")[1],password:captainAccount.password},"POST",204);
      await command(client,"/auth/login",captainAccount);
      captains.push({account:captainAccount,client,team});
    }
    const players=[];
    for(const [i,name] of ["Anya Verma","Arjun Verma","Riya Shah","Dev Patel"].entries())
      players.push(await command(owner,`/championships/${cid}/admin/players`,{fullName:name,gender:i%2?"MALE":"FEMALE",basePrice:50000,skillLevel:"Advanced",auctionOrder:i+1}));
    await Promise.all([login(first,captains[0].account),login(second,captains[1].account)]);
    await Promise.all([light,dark].map(async p=>{
      await p.goto("/room/join?auction="+encodeURIComponent(room));
      await expect(p.getByLabel("Room code")).toHaveValue(room);
      await p.getByRole("button",{name:"Enter viewer room"}).click();
      await expect(p).toHaveURL(/\/auction\/broadcast$/);
      await expect(p.getByText("Live connection",{exact:true})).toBeVisible();
    }));
    await Promise.all([admin,first,second].map(async p=>{
      await p.getByRole("navigation",{name:"Role-based navigation"}).getByRole("link",{name:"Auction",exact:true}).click();
      await expect(p.getByText("Live connection",{exact:true})).toBeVisible();
    }));
    await Promise.all([light,dark].map(async p=>{
      await p.goto("/auction",{waitUntil:"domcontentloaded"});
      await expect(p.getByText("Live connection",{exact:true})).toBeVisible();
    }));
    for(const [p,theme] of [[light,"light"],[dark,"dark"]] as const){
      await p.getByLabel("Viewer theme").selectOption(theme);
      await expect(p.locator("html")).toHaveClass(new RegExp(theme));
      expect(await p.getByLabel("Viewer theme").locator("option").allTextContents()).toEqual(["Light","Dark"]);
    }
    await admin.getByTestId("admin-start").click();
    await Promise.all(pages.map(p=>expect(p.getByTestId("current-player-name")).toHaveText(players[0].fullName)));
    await bid(first,50000);
    await Promise.all([light,dark].map(p=>expect(p.getByTestId("current-bid-amount")).toHaveText("₹50,000")));
    await light.screenshot({path:evidence+"/02-live-light.png"}); await dark.screenshot({path:evidence+"/03-live-dark.png"});
    await admin.getByTestId("admin-sell").click();
    await Promise.all([light,dark].map(p=>animation(p,"sold-celebration","SOLD")));
    await Promise.all([light,dark].map(p=>expect(p.locator('[data-celebration="cat-dance"]')).toHaveCount(0)));
    await light.screenshot({path:evidence+"/04-sold-light.png"}); await dark.screenshot({path:evidence+"/05-sold-dark.png"});
    await Promise.all(pages.map(p=>expect(p.getByTestId("sold-celebration")).toHaveCount(0)));
    await Promise.all(pages.map(p=>expect(p.getByTestId("current-player-name")).toHaveText(players[1].fullName)));
    await bid(first,50000); await bid(second,60000);
    await Promise.all([light,dark].map(p=>expect(p.getByTestId("current-bid-amount")).toHaveText("₹60,000")));
    await admin.getByTestId("admin-sell").click();
    await Promise.all(pages.map(p=>expect(p.locator('[data-celebration="cat-dance"]')).toBeVisible()));
    const media = await Promise.all(([[light,"light"],[dark,"dark"]] as const).map(([p,theme]) =>
      verifyCatPlayback(p, theme, "₹60,000", evidence+"/06-cat-"+theme+".png")));
    results.catPlayback=media;
    fs.writeFileSync(evidence+"/results.json",JSON.stringify(results,null,2));
    await Promise.all(pages.map(p=>expect(p.getByTestId("sold-celebration")).toHaveCount(0,{timeout:30000})));
    await Promise.all(pages.map(p=>expect(p.getByTestId("current-player-name")).toHaveText(players[2].fullName,{timeout:30000})));
    await admin.getByTestId("admin-unsold").click();
    await Promise.all([light,dark].map(p=>animation(p,"unsold-result","UNSOLD")));
    await light.screenshot({path:evidence+"/07-unsold-light.png"}); await dark.screenshot({path:evidence+"/08-unsold-dark.png"});
    await Promise.all(pages.map(p=>expect(p.getByTestId("unsold-result")).toHaveCount(0)));
    await Promise.all(pages.map(p=>expect(p.getByTestId("current-player-name")).toHaveText(players[3].fullName)));
    await bid(first,50000); await bid(second,60000); await bid(first,70000);
    await admin.getByTestId("admin-sell").click();
    await Promise.all([light,dark].map(p=>animation(p,"sold-celebration","SOLD")));
    await Promise.all(pages.map(p=>expect(p.locator('[data-celebration="cat-dance"]')).toBeVisible()));
    const aboveThresholdMedia = await Promise.all(([[light,"light"],[dark,"dark"]] as const).map(([p,theme]) =>
      verifyCatPlayback(p, theme, "₹70,000", evidence+"/09-cat-above-threshold-"+theme+".png")));
    results.catPlayback = [...media, ...aboveThresholdMedia];
    await Promise.all(pages.map(p=>expect(p.getByTestId("sold-celebration")).toHaveCount(0,{timeout:30000})));
    const roster=await (await owner.get(api+`/championships/${cid}/players`)).json();
    expect(roster.filter((p:any)=>p.status==="SOLD")).toHaveLength(3);
    expect(roster.filter((p:any)=>p.status==="UNSOLD")).toHaveLength(1);
    await expect.poll(async()=> (await(await owner.get(api+auction+"/state")).json()).status,{timeout:30000}).toBe("COMPLETED");
    const final=await(await owner.get(api+auction+"/state")).json();
    expect(final.status).toBe("COMPLETED");
    results.final={status:final.status,players:roster.map((p:any)=>({name:p.fullName,status:p.status,soldPrice:p.soldPrice})),teams:final.teams.map((t:any)=>({name:t.name,purseRemaining:t.purseRemaining}))};
    expect(errors).toEqual([]);
    fs.writeFileSync(evidence+"/results.json",JSON.stringify(results,null,2));
  } finally {
    await Promise.all(contexts.map(c=>c.close()));
    await staff.dispose(); await owner.dispose(); await Promise.all(captains.map(c=>c.client.dispose()));
  }
});
