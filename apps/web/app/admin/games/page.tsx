"use client";
import { useEffect, useState } from "react";
import "../admin.css";
import "./games.css";

type Mode = {
  id:number; mode_code:string; display_name:string; duration_seconds:number; is_enabled:boolean;
  betting_window_seconds:number; draw_wait_seconds:number; schedule_enabled:boolean;
  start_time:string; end_time:string; days_of_week:number[]; timezone:string;
};
type Settings = { roundsEnabled:boolean; minimumBetUnits:number; maximumSelectionStakeUnits:number; maximumPlayerRoundStakeUnits:number };
const DAYS = [["Sun",0],["Mon",1],["Tue",2],["Wed",3],["Thu",4],["Fri",5],["Sat",6]] as const;
const intValue = (value:string, fallback:number) => Number.isInteger(Number(value)) ? Number(value) : fallback;

export default function GameManagementPage() {
  const [modes,setModes] = useState<Mode[]>([]);
  const [settings,setSettings] = useState<Settings>({roundsEnabled:true,minimumBetUnits:1,maximumSelectionStakeUnits:10000,maximumPlayerRoundStakeUnits:20000});
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [success,setSuccess] = useState("");
  async function load() {
    setLoading(true); setError("");
    try {
      const r=await fetch("/api/admin/games",{cache:"no-store"}); const d=await r.json();
      if(!r.ok) throw new Error(d.error||"Unable to load game settings.");
      setModes(d.modes||[]); setSettings(d.settings);
    } catch(e) { setError(e instanceof Error?e.message:"Unable to load game settings."); }
    finally { setLoading(false); }
  }
  useEffect(()=>{void load();},[]);
  function updateMode(id:number,patch:Partial<Mode>) { setModes(current=>current.map(m=>m.id===id?{...m,...patch}:m)); setSuccess(""); }
  function toggleDay(mode:Mode,day:number) {
    const days=mode.days_of_week.includes(day)?mode.days_of_week.filter(d=>d!==day):[...mode.days_of_week,day].sort((a,b)=>a-b);
    updateMode(mode.id,{days_of_week:days});
  }
  async function save() {
    setSaving(true);setError("");setSuccess("");
    try {
      const payload={...settings,modes:modes.map(m=>({id:m.id,enabled:m.is_enabled,bettingWindowSeconds:m.betting_window_seconds,drawWaitSeconds:m.draw_wait_seconds,scheduleEnabled:m.schedule_enabled,daysOfWeek:m.days_of_week,startTime:m.start_time,endTime:m.end_time,timezone:m.timezone}))};
      const r=await fetch("/api/admin/games",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const d=await r.json();
      if(!r.ok)throw new Error(d.error||"Could not save game settings.");
      setSuccess("Game configuration saved and audit recorded.");await load();
    } catch(e) {setError(e instanceof Error?e.message:"Could not save game settings.");}
    finally {setSaving(false);}
  }
  if(loading)return <main className="wt-admin-loading">Loading Game Management…</main>;
  return <main className="wt-admin"><section className="wt-admin-main">
    <header className="wt-admin-topbar"><a href="/admin" className="wt-admin-breadcrumb">‹ ADMIN CONSOLE <span>/</span> <b>GAME MANAGEMENT</b></a><a href="/admin" className="wt-admin-games-back">Dashboard</a></header>
    <div className="wt-admin-content">
      <div className="wt-admin-heading-row"><div><p className="wt-admin-eyebrow">GAME OPERATIONS</p><h1>Game Management</h1><p className="wt-admin-subtitle">Configure game modes, betting windows, BC limits and operating schedules.</p></div><div className="wt-admin-live"><span/> ADMIN CONTROL</div></div>
      {error&&<div className="wt-admin-notice">{error}</div>}{success&&<div className="wt-games-success">{success}</div>}
      <section className="wt-admin-panel wt-games-global"><div className="wt-admin-panel-heading"><div><h2>Global Game Controls</h2><p>Applies to all game modes.</p></div><span className="wt-admin-role-pill">GLOBAL</span></div>
        <label className="wt-games-switch-row"><span><b>Round creation</b><small>Master switch for creating new game rounds.</small></span><input type="checkbox" checked={settings.roundsEnabled} onChange={e=>setSettings(s=>({...s,roundsEnabled:e.target.checked}))}/></label>
        <div className="wt-games-limit-grid">
          <label>Minimum bet (BC)<input type="number" min="1" step="1" value={settings.minimumBetUnits} onChange={e=>setSettings(s=>({...s,minimumBetUnits:intValue(e.target.value,1)}))}/></label>
          <label>Maximum per selection (BC)<input type="number" min="1" step="1" value={settings.maximumSelectionStakeUnits} onChange={e=>setSettings(s=>({...s,maximumSelectionStakeUnits:intValue(e.target.value,1)}))}/></label>
          <label>Maximum per player / round (BC)<input type="number" min="1" step="1" value={settings.maximumPlayerRoundStakeUnits} onChange={e=>setSettings(s=>({...s,maximumPlayerRoundStakeUnits:intValue(e.target.value,1)}))}/></label>
        </div>
        <p className="wt-games-hint">Limits are stored as virtual BC units. The live bet-acceptance service must enforce these values before they affect betting.</p>
      </section>
      <div className="wt-games-section-title"><div><h2>Game Modes</h2><p>Each mode has independent availability and timing settings.</p></div><span>{modes.length} MODES</span></div>
      <div className="wt-games-mode-list">{modes.map(mode=><section className="wt-admin-panel wt-games-mode" key={mode.id}>
        <div className="wt-games-mode-head"><div><p className="wt-admin-eyebrow">{mode.mode_code} MODE</p><h2>{mode.display_name}</h2><small>Round duration: {mode.duration_seconds} seconds</small></div><label className="wt-games-switch"><span>{mode.is_enabled?"ENABLED":"DISABLED"}</span><input type="checkbox" checked={mode.is_enabled} onChange={e=>updateMode(mode.id,{is_enabled:e.target.checked})}/></label></div>
        <div className="wt-games-field-grid"><label>Betting window (seconds)<input type="number" min="1" max={mode.duration_seconds-1} value={mode.betting_window_seconds} onChange={e=>updateMode(mode.id,{betting_window_seconds:intValue(e.target.value,1)})}/></label><label>Draw wait (seconds)<input type="number" min="1" max="300" value={mode.draw_wait_seconds} onChange={e=>updateMode(mode.id,{draw_wait_seconds:intValue(e.target.value,5)})}/></label></div>
        <div className="wt-games-schedule-head"><div><b>Operating schedule</b><small>Set the days and daily time window for this mode.</small></div><label className="wt-games-switch"><span>{mode.schedule_enabled?"SCHEDULE ON":"SCHEDULE OFF"}</span><input type="checkbox" checked={mode.schedule_enabled} onChange={e=>updateMode(mode.id,{schedule_enabled:e.target.checked})}/></label></div>
        <div className="wt-games-days">{DAYS.map(([label,value])=><button type="button" key={value} className={mode.days_of_week.includes(value)?"chosen":""} onClick={()=>toggleDay(mode,value)}>{label}</button>)}</div>
        <div className="wt-games-field-grid wt-games-time-grid"><label>Start time<input type="time" value={mode.start_time} onChange={e=>updateMode(mode.id,{start_time:e.target.value})}/></label><label>End time<input type="time" value={mode.end_time} onChange={e=>updateMode(mode.id,{end_time:e.target.value})}/></label><label>Timezone<input value={mode.timezone} maxLength={80} onChange={e=>updateMode(mode.id,{timezone:e.target.value})}/></label></div>
        <p className="wt-games-hint">Schedule is saved as operating configuration. It takes effect when the round scheduler is connected to these settings.</p>
      </section>)}</div>
      <div className="wt-games-savebar"><button className="wt-games-refresh" onClick={()=>void load()} disabled={saving}>Reload</button><button className="wt-games-save" onClick={()=>void save()} disabled={saving||modes.length!==4}>{saving?"Saving…":"Save Game Configuration"}</button></div>
      <p className="wt-admin-footer">WOO TITAN · GAME CONFIGURATION CHANGES ARE AUDITED</p>
    </div>
  </section></main>;
}
