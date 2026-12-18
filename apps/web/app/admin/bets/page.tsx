"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import "../admin.css";
import "../operations/operations.css";

type Selection={type:string;code:string;stakeUnits:string;feeUnits:string;contractUnits:string};
type Bet={id:string;total_stake_units:string;total_fee_units:string;total_contract_units:string;status:string;accepted_at:string;settled_at:string|null;period_id:string;mode_code:string;public_id:string;display_name:string;mobile_e164:string|null;selections:Selection[]};
type Data={summary:{total_bets:number;open_bets:number;total_stake_units:string;total_fee_units:string;total_contract_units:string};bets:Bet[]};
const n=(v:string|number)=>Number(v||0).toLocaleString("en-IN");
const when=(v:string|null)=>v?new Date(v).toLocaleString():"—";
export default function BetMonitoringPage(){
 const [data,setData]=useState<Data|null>(null),[q,setQ]=useState(""),[search,setSearch]=useState(""),[status,setStatus]=useState("ALL"),[mode,setMode]=useState("ALL"),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{setLoading(true);setError("");try{const p=new URLSearchParams({q:search,status,mode});const r=await fetch(`/api/admin/bets?${p}`,{cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"Unable to load bets.");setData(d)}catch(e){setError(e instanceof Error?e.message:"Unable to load bets.")}finally{setLoading(false)}},[search,status,mode]);
 useEffect(()=>{void load()},[load]);
 function apply(e:FormEvent){e.preventDefault();setSearch(q.trim())}
 return <main className="wt-admin"><section className="wt-admin-main"><header className="wt-admin-topbar"><a className="wt-admin-breadcrumb" href="/admin">‹ ADMIN CONSOLE <span>/</span> <b>BET MONITORING</b></a><a className="wt-admin-games-back" href="/admin">Dashboard</a></header><div className="wt-admin-content">
 <div className="wt-admin-heading-row"><div><p className="wt-admin-eyebrow">GAME OPERATIONS</p><h1>Bet Monitoring</h1><p className="wt-admin-subtitle">Review accepted wagers, player references, selections and BC exposure.</p></div><button className="wt-ops-refresh" onClick={()=>void load()}>↻ Refresh</button></div>
 {error&&<div className="wt-admin-notice">{error}</div>}
 <div className="wt-ops-summary">{[
 ["Bets · 24 hours",data?.summary.total_bets],["Open bets",data?.summary.open_bets],["BC wagered",data?.summary.total_stake_units],["Contract amount",data?.summary.total_contract_units]
 ].map(([label,value])=><div className="wt-ops-metric" key={String(label)}><small>{label}</small><b>{loading?"—":n(value as string|number)}</b></div>)}</div>
 <section className="wt-admin-panel"><div className="wt-admin-panel-heading"><div><h2>Bet Records</h2><p>Latest 100 records · Search by bet ID, period, player ID or mobile.</p></div><span className="wt-admin-role-pill">{data?.bets.length??0} RECORDS</span></div>
 <form className="wt-ops-toolbar" onSubmit={apply}><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search bet ID, period, player ID or mobile…"/><select value={status} onChange={e=>setStatus(e.target.value)}><option value="ALL">All statuses</option>{["ACCEPTED","SETTLED","WON","LOST","REFUNDED","CANCELLED"].map(s=><option key={s}>{s}</option>)}</select><select value={mode} onChange={e=>setMode(e.target.value)}><option value="ALL">All modes</option>{["30S","1M","3M","5M"].map(s=><option key={s}>{s}</option>)}</select><button type="submit">Search</button></form>
 {loading?<div className="wt-ops-empty">Loading bet records…</div>:!data?.bets.length?<div className="wt-ops-empty">No bet records match these filters.</div>:<div className="wt-ops-table-wrap"><table className="wt-ops-table"><thead><tr><th>PLAYER</th><th>PERIOD / MODE</th><th>SELECTIONS</th><th>STAKE</th><th>FEE / CONTRACT</th><th>STATUS / TIME</th></tr></thead><tbody>{data.bets.map(b=><tr key={b.id}><td><b>{b.display_name||"Player"}</b><small>{b.public_id} · {b.mobile_e164||"No mobile"}</small><small>Bet {b.id.slice(0,8)}…</small></td><td><b>{b.period_id}</b><small>{b.mode_code}</small></td><td><div className="wt-ops-selection">{b.selections.map((s,i)=><span key={`${b.id}-${i}`}>{s.type} {s.code} · {n(s.stakeUnits)} BC</span>)}</div></td><td><b>{n(b.total_stake_units)} BC</b></td><td>{n(b.total_fee_units)} BC fee<small>{n(b.total_contract_units)} BC contract</small></td><td><span className={`wt-ops-pill ${b.status==="WON"?"good":b.status==="LOST"?"bad":b.status==="ACCEPTED"?"warn":""}`}>{b.status}</span><small>{when(b.accepted_at)}</small><small>Settled {when(b.settled_at)}</small></td></tr>)}</tbody></table></div>}
 </section>
 <div className="wt-ops-note">This is a monitoring view. Bet records are immutable here; no Admin action can edit, delete, cancel or alter accepted wagers.</div>
 <p className="wt-admin-footer">WOO TITAN · BET MONITORING</p></div></section></main>
}
