"use client";

import { useEffect, useState } from "react";

type AdminData = { id:string; mobile:string; role:string };

export default function AdminHomePage() {
  const [admin,setAdmin] = useState<AdminData|null>(null);
  const [loading,setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/me",{cache:"no-store"})
      .then(async r => ({ok:r.ok,data:await r.json()}))
      .then(({ok,data}) => {
        if (!active) return;
        if (!ok || !data.authenticated) { window.location.href="/admin/login"; return; }
        setAdmin(data.admin);
      })
      .catch(() => { if(active) window.location.href="/admin/login"; })
      .finally(() => { if(active) setLoading(false); });
    return () => { active=false; };
  },[]);

  async function logout() {
    await fetch("/api/auth/logout",{method:"POST"});
    window.location.href="/admin/login";
  }

  return (
    <main style={{minHeight:"100vh",background:"#101010",color:"#f7f4ed",padding:20,fontFamily:"Arial,sans-serif"}}>
      <div style={{maxWidth:680,margin:"0 auto"}}>
        <header style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"16px 0",borderBottom:"1px solid #383838"}}>
          <strong style={{color:"#e8c36e",letterSpacing:2}}>WOO TITAN · ADMIN</strong>
          {admin && <button onClick={logout} style={{background:"#252525",border:"1px solid #555",borderRadius:8,color:"#e8c36e",padding:"9px 12px"}}>Sign out</button>}
        </header>
        {loading ? <p style={{color:"#aaa"}}>Checking Admin session...</p> : admin ? <>
          <h1 style={{fontSize:27,marginTop:28}}>Admin access is active</h1>
          <section style={{background:"#252525",border:"1px solid #383838",borderRadius:14,padding:17,marginTop:16}}>
            <p style={{color:"#aaa69e",fontSize:12,marginTop:0}}>SIGNED-IN ACCOUNT</p>
            <p>Admin ID: <strong>{admin.id}</strong></p>
            <p>Mobile: <strong>{admin.mobile}</strong></p>
            <p>Role: <strong style={{color:"#e8c36e"}}>{admin.role}</strong></p>
          </section>
          <p style={{color:"#aaa69e",fontSize:13,lineHeight:1.6,marginTop:20}}>Secure Admin authentication is now the foundation for QR management and deposit review. Those modules will be added after this access layer is deployed and verified.</p>
        </> : null}
      </div>
    </main>
  );
}
