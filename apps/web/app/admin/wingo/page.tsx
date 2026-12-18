"use client";
import { useCallback, useEffect, useState } from "react";
import "../admin.css";
import "../operations/operations.css";

type Round = { id:string;period_id:string;status:string;scheduled_at:string;betting_opens_at:string;betting_closes_at:string;draw_at:string;published_at:string|null;mode_code:string;display_name:string;bet_count:number;stake_units:string;accepted_count:number };
type Data = { modes:{mode_code:string;display_name:string}[];summary:{total_rounds:number;betting_open:number;in_progress:number;settled:number;cancelled:number};rounds:Round[];roundsEnabled:boolean;schedulerNote:string };
const when=(v:string|null)=>v?new Date(v).toLocaleString():"—";
const n=(v:string|number)=>Number(v||0).toLocaleString("en-IN");
export default function WinGoOperationsPage(){
 const [data,setData]=useState<Data|null>(null),[mode,setMode]=useState("ALL"),[status,setStatus]=useState("ALL"),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{setLoading(true);setError("");try{const r=await fetch(`/api/admin/wingo?mode=${mode}&status=${status}`,{cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"Unable to load rounds.");setData(d)}catch(e){setError(e instanceof Error?e.message:"Unable to load rounds.")}finally{setLoading(false)}},[mode,status]);
 useEffect(()=>{void load()},[load]);
 return <main className="wt-admin"><section className="wt-admin-main"><header className="wt-admin-topbar"><a className="wt-admin-breadcrumb" href="/admin">‹ ADMIN CONSOLE <span>/</span> <b>WINGO OPERATIONS</b></a><a className="wt-admin-games-back" href="/admin">Dashboard</a></header><div className="wt-admin-content">
 <div className="wt-admin-heading-row"><div><p className="wt-admin-eyebrow">GAME OPERATIONS</p><h1>WinGo Management</h1><p className="wt-admin-subtitle">Round lifecycle, mode availability and activity monitoring.</p></div><button className="wt-ops-refresh" onClick={()=>void load()}>↻ Refresh</button></div>
 {error&&<div className="wt-admin-notice">{error}</div>}
 <div className="wt-ops-summary">{[
 ["Rounds · 24 hours",data?.summary.total_rounds],["Betting open",data?.summary.betting_open],["In progress",data?.summary.in_progress],["Settled",data?.summary.settled]
 ].map(([label,value])=><div className="wt-ops-metric" key={String(label)}><small>{label}</small><b>{loading?"—":n(value as number)}</b></div>)}</div>
 <section className="wt-admin-panel"><div className="wt-admin-panel-heading"><div><h2>Round Monitor</h2><p>Latest 100 stored rounds, newest first.</p></div><span className={`wt-ops-pill ${data?.roundsEnabled?"good":"bad"}`}>{data?.roundsEnabled?"ROUND CREATION ENABLED":"ROUND CREATION PAUSED"}</span></div>
 <div className="wt-ops-toolbar"><select value={mode} onChange={e=>setMode(e.target.value)}><option value="ALL">All game modes</option>{data?.modes.map(m=><option key={m.mode_code} value={m.mode_code}>{m.display_name}</option>)}</select><select value={status} onChange={e=>setStatus(e.target.value)}><option value="ALL">All round statuses</option>{["SCHEDULED","BETTING_OPEN","BETTING_CLOSED","DRAWING","SETTLED","CANCELLED","SUSPENDED"].map(s=><option key={s}>{s}</option>)}</select><button onClick={()=>void load()}>Apply filters</button></div>
 {loading?<div className="wt-ops-empty">Loading round records…</div>:!data?.rounds.length?<div className="wt-ops-empty">No round records match these filters.</div>:<div className="wt-ops-table-wrap"><table className="wt-ops-table"><thead><tr><th>PERIOD / MODE</th><th>STATUS</th><th>BET WINDOW</th><th>BETS</th><th>BC STAKED</th><th>DRAW TIME</th></tr></thead><tbody>{data.rounds.map(r=><tr key={r.id}><td><b>{r.period_id}</b><small>{r.display_name} · Created {when(r.scheduled_at)}</small></td><td><span className={`wt-ops-pill ${r.status==="SETTLED"?"good":r.status==="CANCELLED"?"bad":r.status==="BETTING_OPEN"?"warn":""}`}>{r.status.replaceAll("_"," ")}</span></td><td>{when(r.betting_opens_at)}<small>Closes {when(r.betting_closes_at)}</small></td><td><b>{n(r.bet_count)}</b><small>{n(r.accepted_count)} accepted</small></td><td>{n(r.stake_units)} BC</td><td>{when(r.draw_at)}<small>{r.published_at?`Published ${when(r.published_at)}`:"Not published"}</small></td></tr>)}</tbody></table></div>}
 </section>
 <div className="wt-ops-note">{data?.schedulerNote||"Round lifecycle records are read-only in this release. No manual round creation, result manipulation or forced status changes are exposed."}</div>
 <p className="wt-admin-footer">WOO TITAN · WINGO OPERATIONS MONITOR</p></div></section></main>
}
