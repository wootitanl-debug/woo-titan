"use client";

import { useCallback, useEffect, useState } from "react";
import "../../admin.css";
import "../../operations/operations.css";

type Round = {
  id: string; period_id: string; status: string; scheduled_at: string;
  betting_opens_at: string; betting_closes_at: string; draw_at: string;
  mode_code: string; display_name: string; commitment_algorithm: string | null;
  commitment_hash: string | null; committed_at: string | null;
  commitment_snapshot: { probability_version_id?: string; weights_basis_points?: number[] } | null;
};
type Audit = {
  id: string; event_type: string; actor_type: string; reason: string | null;
  event_data: Record<string, unknown> | null; created_at: string;
  period_id: string; mode_code: string;
};
type Data = {
  probability: { id: string; percentages: number[]; effectiveFrom: string; effectiveUntil: string | null } | null;
  rounds: Round[]; audit: Audit[]; policy: string;
};
const when = (value: string | null) => value ? new Date(value).toLocaleString() : "—";
const shortHash = (value: string | null) => value ? `${value.slice(0, 18)}…${value.slice(-10)}` : "Not committed";

export default function WinGoFairnessControlPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/wingo/fairness", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load fairness records.");
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load fairness records.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return <main className="wt-admin"><section className="wt-admin-main">
    <header className="wt-admin-topbar">
      <a className="wt-admin-breadcrumb" href="/admin">‹ ADMIN CONSOLE <span>/</span> <b>PROBABILITY & FAIRNESS</b></a>
      <a className="wt-admin-games-back" href="/admin/wingo">WinGo Management</a>
    </header>
    <div className="wt-admin-content">
      <div className="wt-admin-heading-row">
        <div><p className="wt-admin-eyebrow">WINGO · CONTROL CENTRE</p><h1>Probability & Fairness Control</h1>
          <p className="wt-admin-subtitle">Review active outcome probabilities, round commitments and the fairness audit trail.</p></div>
        <button className="wt-ops-refresh" onClick={() => void load()}>↻ Refresh</button>
      </div>
      {error && <div className="wt-admin-notice">{error}</div>}
      <section className="wt-admin-panel">
        <div className="wt-admin-panel-heading"><div><h2>Active Outcome Probability</h2>
          <p>Read-only configuration currently used by the in-process WinGo engine.</p></div>
          <span className="wt-admin-role-pill good">READ ONLY</span></div>
        {loading ? <div className="wt-ops-empty">Loading active probability version…</div> : !data?.probability ?
          <div className="wt-ops-empty">No active probability version is configured.</div> :
          <>
            <div className="wt-ops-summary" style={{gridTemplateColumns:"repeat(5,minmax(0,1fr))"}}>
              {data.probability.percentages.map((value, digit) => <div className="wt-ops-metric" key={digit}>
                <small>Outcome {digit}</small><b>{value.toFixed(2)}%</b>
              </div>)}
            </div>
            <div className="wt-ops-note">Version {data.probability.id} · Effective from {when(data.probability.effectiveFrom)} · Total {data.probability.percentages.reduce((a,b)=>a+b,0).toFixed(2)}%</div>
          </>}
      </section>
      <section className="wt-admin-panel">
        <div className="wt-admin-panel-heading"><div><h2>Upcoming Round Commitments</h2>
          <p>Seed commitments and the probability snapshot attached to each round.</p></div><span className="wt-admin-role-pill">NO SEED REVEALS</span></div>
        {loading ? <div className="wt-ops-empty">Loading round commitments…</div> : !data?.rounds.length ?
          <div className="wt-ops-empty">No active or upcoming rounds found.</div> :
          <div className="wt-ops-table-wrap"><table className="wt-ops-table"><thead><tr>
            <th>PERIOD / MODE</th><th>STATUS</th><th>BETTING CLOSES</th><th>COMMITMENT</th><th>PROBABILITY VERSION</th>
          </tr></thead><tbody>{data.rounds.map(round=><tr key={round.id}>
            <td><b>{round.period_id}</b><small>{round.display_name}</small></td>
            <td><span className="wt-ops-pill warn">{round.status.replaceAll("_"," ")}</span></td>
            <td>{when(round.betting_closes_at)}</td>
            <td><b>{shortHash(round.commitment_hash)}</b><small>{round.commitment_algorithm || "Awaiting engine commitment"}</small><small>{when(round.committed_at)}</small></td>
            <td>{round.commitment_snapshot?.probability_version_id || "Not yet committed"}</td>
          </tr>)}</tbody></table></div>}
      </section>
      <section className="wt-admin-panel">
        <div className="wt-admin-panel-heading"><div><h2>Fairness Audit Trail</h2>
          <p>Recent engine-generated commitments, result finalizations and suspensions.</p></div><span className="wt-admin-role-pill">AUDIT LOG</span></div>
        {loading ? <div className="wt-ops-empty">Loading audit events…</div> : !data?.audit.length ?
          <div className="wt-ops-empty">No fairness events have been recorded yet.</div> :
          <div className="wt-ops-table-wrap"><table className="wt-ops-table"><thead><tr>
            <th>TIME</th><th>PERIOD / MODE</th><th>EVENT</th><th>ACTOR</th><th>DETAIL</th>
          </tr></thead><tbody>{data.audit.map(event=><tr key={event.id}>
            <td>{when(event.created_at)}</td><td><b>{event.period_id}</b><small>{event.mode_code}</small></td>
            <td>{event.event_type.replaceAll("_"," ")}</td><td>{event.actor_type}</td>
            <td>{event.reason || (event.event_data?.commitment_hash ? shortHash(String(event.event_data.commitment_hash)) : "Recorded")}</td>
          </tr>)}</tbody></table></div>}
      </section>
      <div className="wt-ops-note">{data?.policy || "Outcomes are derived by the in-process engine from a committed seed and probability snapshot. Manual outcome selection is disabled."}</div>
      <p className="wt-admin-footer">WOO TITAN · PROBABILITY & FAIRNESS AUDIT</p>
    </div>
  </section></main>;
}
