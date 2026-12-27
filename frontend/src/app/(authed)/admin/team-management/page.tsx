"use client";

import { TeamLogo } from "@/components/TeamLogo";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { api, TeamDto, PlayerDto } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useChampionship } from "@/lib/championship";
import { toast } from "sonner";
import { SetupEmailButton } from "@/components/SetupEmailButton";
import { AtSign, Check, MailCheck, Palette, Plus, ShieldCheck, Smartphone, UserCog, Users2, Wallet } from "lucide-react";

const initial = { teamName:"", shortCode:"", primaryColor:"#D3FF24", captainFullName:"", captainEmail:"", captainMobile:"" };
interface CaptainAssignment {captainUserId:string;teamId:string;captainName:string;playerId?:string;gender?:"MALE"|"FEMALE";playerReference?:string}
interface Created { teamId:string; teamName:string; shortCode:string; captainUserId:string; captainName:string; captainEmail:string; captainMobile:string; setupPath:string; setupExpiresAt:string; messageQueued:boolean; emailStatus:string }

export default function TeamManagementPage() {
  const user = useAuth((state)=>state.user);
  const active = useChampionship((state)=>state.active);
  const [teams,setTeams]=useState<TeamDto[]>([]); const [form,setForm]=useState(initial); const [saving,setSaving]=useState(false); const [created,setCreated]=useState<Created|null>(null);
  const [assignments,setAssignments]=useState<CaptainAssignment[]>([]);const [players,setPlayers]=useState<PlayerDto[]>([]);
  const role=user?.championships.find(item=>item.championshipId===active?.id)?.role;
  const championshipId=active?.id;
  const allowed=role==="CHAMPIONSHIP_ADMIN";
  const load=useCallback((signal?:AbortSignal)=>{
    if(!championshipId)return;
    return Promise.all([api.get<TeamDto[]>(`/championships/${championshipId}/teams`,{signal}),api.get<CaptainAssignment[]>(`/championships/${championshipId}/admin/captain-players`,{signal}),api.get<PlayerDto[]>(`/championships/${championshipId}/players`,{signal})]).then(([teams,captains,players])=>{
      if(!signal?.aborted&&useChampionship.getState().active?.id===championshipId){setTeams(teams.data);setAssignments(captains.data);setPlayers(players.data);}
    }).catch(()=>{if(!signal?.aborted)toast.error("Unable to load teams");});
  },[championshipId]);
  useEffect(()=>{ const controller=new AbortController(); load(controller.signal); return ()=>controller.abort(); },[load]);
  async function submit(event:FormEvent){event.preventDefault();if(!active)return;setSaving(true);try{const {data}=await api.post<Created>(`/championships/${active.id}/admin/teams`,form,{timeout:30000});setCreated(data);setForm(initial);await load();toast.success(data.emailStatus === "ACCEPTED" ? "Team captain created and setup email sent" : "Team captain created; setup email needs attention");}catch(error:any){toast.error(error?.response?.data?.message||"Captain creation failed");}finally{setSaving(false);}}
  if(!allowed)return <div className="portal-page"><h1 className="h-heading text-3xl">Championship Admin access required</h1></div>;
  if(!active)return <div className="p-10 label-cap">Select a championship first</div>;
  return <div className="portal-page"><div className="mx-auto max-w-7xl"><div className="mb-8"><div className="label-cap text-primary">Franchise access</div><h1 className="h-heading mt-2 text-4xl font-bold md:text-5xl">Teams & captains</h1><p className="mt-3 max-w-2xl text-sm text-white/50">Create each franchise with one dedicated captain login. A setup email is sent automatically when you create the captain. They use its one-time link to choose a password.</p></div>
  {active.status!=="ACTIVE"&&<div className="mb-6 rounded-2xl border border-warning/30 bg-warning/10 p-4 text-sm text-warning">Configure and activate this championship before creating teams.</div>}
  <div className="grid gap-6 xl:grid-cols-[420px_1fr]"><form onSubmit={submit} className="card-elev rounded-2xl p-6"><div className="mb-6 flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Plus size={18}/></div><div><h2 className="h-heading text-lg">Provision franchise</h2><p className="mt-1 text-xs text-white/40">Team identity + captain access</p></div></div><div className="space-y-4"><Field label="Team name"><input className="input" required value={form.teamName} onChange={e=>setForm({...form,teamName:e.target.value})} placeholder="NEML Smashers"/></Field><div className="grid grid-cols-[1fr_88px] gap-4"><Field label="Short code"><input className="input uppercase" maxLength={6} required value={form.shortCode} onChange={e=>setForm({...form,shortCode:e.target.value.toUpperCase()})} placeholder="NMS"/></Field><Field label="Colour"><label className="grid h-[46px] cursor-pointer place-items-center rounded-lg border border-white/10" style={{background:form.primaryColor+"22"}}><Palette size={18} style={{color:form.primaryColor}}/><input type="color" className="sr-only" value={form.primaryColor} onChange={e=>setForm({...form,primaryColor:e.target.value})}/></label></Field></div><div className="my-5 border-t border-white/10"/><Field label="Captain full name"><input className="input" required value={form.captainFullName} onChange={e=>setForm({...form,captainFullName:e.target.value})}/></Field><Field label="Captain email"><input className="input" type="email" required value={form.captainEmail} onChange={e=>setForm({...form,captainEmail:e.target.value})}/></Field><Field label="Captain mobile"><input className="input" type="tel" required value={form.captainMobile} onChange={e=>setForm({...form,captainMobile:e.target.value})}/></Field><button className="btn btn-primary mt-2 w-full py-3" disabled={saving||active.status!=="ACTIVE"}><UserCog size={16}/>{saving?"Provisioning…":"Create captain login"}</button></div></form>
  <div><div className="mb-4 flex items-center justify-between"><div><div className="label-cap">Current franchises</div><h2 className="h-heading mt-1 text-2xl">{teams.length} teams ready</h2></div><span className="chip chip-primary"><ShieldCheck size={12}/>Tenant scoped</span></div>{created&&<div className="mb-4 rounded-2xl border border-primary/30 bg-primary/5 p-5"><div className="flex items-start gap-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-black"><Check size={18}/></div><div><h3 className="h-heading">{created.teamName} provisioned</h3><p className="mt-1 text-xs text-white/45">{created.captainName} · {created.captainEmail}</p><div className="mt-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2 font-mono text-sm text-white">{typeof window === "undefined" ? created.setupPath : window.location.origin + created.setupPath}</div><p className="mt-2 text-[10px] text-white/35">Share this one-time setup link securely. Expires {new Date(created.setupExpiresAt).toLocaleString()}.</p><SetupEmailButton key={created.captainUserId} initialStatus={created.emailStatus} championshipId={active.id} userId={created.captainUserId} onInvitation={(invitation, emailStatus) => setCreated({...created, setupPath: invitation.setupPath, setupExpiresAt: invitation.expiresAt, emailStatus})}/><div className="mt-3 inline-flex items-center gap-2 text-xs text-primary"><MailCheck size={14}/>{created.emailStatus === "ACCEPTED" ? "Setup email sent" : "Setup email needs attention"}</div></div></div></div>}<div className="grid gap-4 md:grid-cols-2">{teams.map(team=><article key={team.id} className="card-elev rounded-2xl p-5 transition-transform duration-200 hover:-translate-y-1"><div className="flex items-start justify-between"><TeamLogo team={team} size="md"/><span className="chip"><Users2 size={12}/>{team.totalPlayers} players</span></div><h3 className="h-heading mt-5 text-xl">{team.name}</h3><LogoEditor team={team} championshipId={active.id} onSaved={load}/><CaptainPlayer key={assignments.find(a=>a.teamId===team.id)?.playerId||team.id} championshipId={championshipId} assignment={assignments.find(a=>a.teamId===team.id)} players={players} onSaved={load}/><div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4"><div className="text-xs text-white/40">Purse available</div><div className="flex items-center gap-1 text-sm font-semibold text-primary"><Wallet size={14}/>₹{Number(team.purseRemaining).toLocaleString("en-IN")}</div></div></article>)}{teams.length===0&&<div className="md:col-span-2 grid min-h-52 place-items-center rounded-2xl border border-dashed border-white/15 text-center"><div><Users2 className="mx-auto text-white/20" size={36}/><p className="mt-3 text-sm text-white/40">No teams yet. Provision the first captain.</p></div></div>}</div></div></div>
  <div className="mt-6 grid gap-3 sm:grid-cols-3"><Hint icon={<AtSign size={15}/>} text="Email stored as login ID"/><Hint icon={<Smartphone size={15}/>} text="Setup invitation emailed automatically"/><Hint icon={<ShieldCheck size={15}/>} text="Login password is BCrypt hashed"/></div></div></div>;
}
function Field({label,children}:{label:string;children:React.ReactNode}){return <label className="block"><span className="label-cap mb-2 block">{label}</span>{children}</label>}
function Hint({icon,text}:{icon:React.ReactNode;text:string}){return <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[.02] p-3 text-xs text-white/45"><span className="text-primary">{icon}</span>{text}</div>}

function CaptainPlayer({championshipId,assignment,players,onSaved}:{championshipId:string;assignment?:CaptainAssignment;players:PlayerDto[];onSaved:()=>void}) {
  const [gender,setGender]=useState<"MALE"|"FEMALE">(assignment?.gender||"MALE");
  const [reference,setReference]=useState(assignment?.playerReference||"");const [playerId,setPlayer]=useState("");const [busy,setBusy]=useState(false);
  if(!assignment)return <p className="mt-3 text-sm text-warning">Captain login must be assigned to this team.</p>;
  if(assignment.playerId)return <p className="mt-3 text-sm text-primary">{assignment.captainName} · Preassigned captain · {assignment.gender} · {assignment.playerReference}. One roster slot; no purse cost.</p>;
  return <form className="mt-4 space-y-3 rounded-xl border border-border p-3" onSubmit={async e=>{e.preventDefault();setBusy(true);try{await api.put(`/championships/${championshipId}/admin/teams/${assignment.teamId}/captains/${assignment.captainUserId}/player`,{playerId:playerId||null,gender,playerReference:reference});onSaved();toast.success("Captain assigned to roster without an auction sale");}catch(error:any){toast.error(error?.response?.data?.message||"Assignment failed");}finally{setBusy(false);}}}>
    <p className="text-sm text-warning">{assignment.captainName}: captain must be assigned to the team roster.</p>
    <Field label="Player identity"><select className="input" value={playerId} onChange={e=>{setPlayer(e.target.value);const p=players.find(p=>p.id===e.target.value);if(p){setGender(p.gender);setReference(p.playerReference||"");}}}><option value="">Create captain player identity</option>{players.filter(p=>p.status==="AVAILABLE"&&!p.teamId).map(p=><option key={p.id} value={p.id}>{p.fullName} · {p.playerReference||"No reference"}</option>)}</select></Field>
    <Field label="Captain gender"><select className="input" value={gender} onChange={e=>setGender(e.target.value as "MALE"|"FEMALE")}><option>MALE</option><option>FEMALE</option></select></Field>
    <Field label="Employee / player reference"><input className="input" required pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,63}" value={reference} onChange={e=>setReference(e.target.value)}/></Field><p className="text-xs text-muted">Use this same reference in Excel so the import recognizes the captain.</p>
    <button className="btn btn-secondary w-full" disabled={busy}>{busy?"Assigning…":"Assign captain player"}</button>
  </form>;
}

function LogoEditor({team, championshipId, onSaved}: {team: TeamDto; championshipId: string; onSaved: () => void}) {
  const [busy, setBusy] = useState(false);
  async function save(file?: File) {
    const path = "/championships/" + championshipId + "/admin/teams/" + team.id + "/logo";
    setBusy(true);
    try {
      if (file) {
        const data = new FormData();
        data.append("file", file);
        await api.put(path, data);
      } else await api.delete(path);
      window.dispatchEvent(new Event("team-logo-changed"));
      onSaved();
      toast.success(file ? "Team logo saved" : "Team logo removed");
    } catch {
      toast.error("Could not update logo. Choose a PNG or JPEG up to 5 MB and try again.");
    } finally { setBusy(false); }
  }
  return <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
    <label className="btn btn-secondary cursor-pointer focus-within:ring-2">
      {busy ? "Saving…" : team.logoUrl ? "Replace logo" : "Upload logo"}
      <input className="sr-only" type="file" aria-label={"Logo for " + team.name}
        accept="image/png,image/jpeg" disabled={busy} onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void save(file);
        }}/>
    </label>
    {team.logoUrl && <button type="button" className="text-danger underline" disabled={busy}
      onClick={() => { if (confirm("Remove the logo for " + team.name + "?")) void save(); }}>Remove logo</button>}
    <span className="text-xs text-muted">PNG or JPEG · up to 5 MB</span>
  </div>;
}
