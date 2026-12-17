"use client";

import { FormEvent, useState } from "react";

export default function AdminSetupPage() {
  const [key, setKey] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/bootstrap", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bootstrapKey: key, mobile, password })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Setup failed.");
      window.location.href = "/admin";
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Setup failed.");
    } finally { setBusy(false); }
  }

  return (
    <main style={{minHeight:"100vh",background:"#101010",color:"#f7f4ed",display:"grid",placeItems:"center",padding:20,fontFamily:"Arial,sans-serif"}}>
      <form onSubmit={submit} style={{width:"100%",maxWidth:420,background:"#252525",border:"1px solid #49402d",borderRadius:18,padding:22}}>
        <p style={{color:"#e8c36e",letterSpacing:2,fontSize:11,fontWeight:700}}>WOO TITAN · SECURE SETUP</p>
        <h1 style={{fontSize:24,margin:"8px 0"}}>Create Main Admin</h1>
        <p style={{color:"#aaa69e",fontSize:13,lineHeight:1.5}}>One-time setup. This page works only while no Main Admin exists and a protected setup key is configured on the server.</p>
        <label style={label}>One-time setup key</label>
        <input required type="password" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)} style={field}/>
        <label style={label}>Admin mobile number</label>
        <input required inputMode="tel" autoComplete="tel" value={mobile} onChange={e=>setMobile(e.target.value)} style={field} placeholder="10-digit mobile number"/>
        <label style={label}>Strong password (minimum 12 characters)</label>
        <input required minLength={12} maxLength={128} type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} style={field}/>
        {message && <p role="alert" style={{color:"#f18b8b",fontSize:13}}>{message}</p>}
        <button disabled={busy} style={button}>{busy ? "Creating..." : "Create Main Admin"}</button>
      </form>
    </main>
  );
}
const label: React.CSSProperties = {display:"block",fontSize:12,color:"#c8c2b5",margin:"15px 0 6px"};
const field: React.CSSProperties = {width:"100%",padding:13,borderRadius:9,border:"1px solid #494949",background:"#171717",color:"#fff",outline:"none"};
const button: React.CSSProperties = {width:"100%",marginTop:20,padding:14,border:0,borderRadius:9,background:"linear-gradient(110deg,#f4d78b,#d5a746)",color:"#201707",fontWeight:800};
