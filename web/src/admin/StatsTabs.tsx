import { useCallback, useEffect, useMemo, useState } from "react";
import { tierInfo } from "@fathom/shared";
import type { TierPoints } from "@fathom/shared";
import { admin } from "./adminApi";
import { ITEMS, SLOTS, SLOT_INFO } from "@fathom/shared";

/* ------------------------------------------------------------------------- */
/* Players: who played in a time frame, and what they did                    */
/* ------------------------------------------------------------------------- */

interface PlayersData {
  from: string;
  to: string;
  totals: { activePlayers: number; newPlayers: number; withAccounts: number; dailies: number; unlimitedRuns: number; quickRuns: number; partyGames: number; abyss: number };
  players: {
    id: string;
    nickname: string | null;
    username: string | null;
    joined: number;
    lastActive: number;
    dailies: number;
    dailyAvg: number | null;
    unlimitedRuns: number;
    quickRuns: number;
    partyGames: number;
    partyWins: number;
    abyss: number;
  }[];
}
interface PlayerDetail {
  id: string;
  nickname: string | null;
  username: string | null;
  friendCode: string | null;
  joined: number;
  activity: { at: number; what: string }[];
  pearls: number;
  owned: string[];
  customTitles: { id: string; text: string }[];
  ban: { reason: string; banned_at: number } | null;
}

const isoDay = (offset = 0) => new Date(Date.now() - 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
const when = (ms: number) => (ms ? new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");

export function PlayersTab() {
  const [from, setFrom] = useState(isoDay(-6));
  const [to, setTo] = useState(isoDay());
  const [data, setData] = useState<PlayersData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<PlayerDetail | null>(null);
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await admin<PlayersData>(`/api/admin/players?from=${from}&to=${to}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [from, to]);
  useEffect(() => {
    void load();
  }, [load]);

  const preset = (days: number) => {
    setFrom(isoDay(-(days - 1)));
    setTo(isoDay());
  };
  const rows = useMemo(
    () =>
      (data?.players ?? []).filter((p) => !filter || `${p.nickname ?? ""} ${p.username ?? ""}`.toLowerCase().includes(filter.toLowerCase())),
    [data, filter],
  );

  return (
    <div>
      <FindPlayer onOpen={async (id) => setOpen(await admin<PlayerDetail>(`/api/admin/player/${encodeURIComponent(id)}`))} />
      <BannedList />
      <details className="admin-gift-box">
        <summary>🎁 Give a player items or pearls</summary>
        <GiftPanel />
      </details>
      <details className="admin-gift-box">
        <summary>➖ Take items, titles or pearls away from a player</summary>
        <TakePanel />
      </details>
      <div className="admin-row">
        <label>
          From <input type="date" className="admin-input admin-input--date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          To <input type="date" className="admin-input admin-input--date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button className="btn" onClick={() => preset(1)}>
          Today
        </button>
        <button className="btn" onClick={() => preset(7)}>
          Last 7 days
        </button>
        <button className="btn" onClick={() => preset(30)}>
          Last 30 days
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
      {data && (
        <>
          <div className="admin-stat-cards">
            <Stat label="Active players" value={data.totals.activePlayers} />
            <Stat label="New players" value={data.totals.newPlayers} />
            <Stat label="With accounts" value={data.totals.withAccounts} />
            <Stat label="Dailies played" value={data.totals.dailies} />
            <Stat label="Unlimited dives" value={data.totals.unlimitedRuns} />
            <Stat label="Quick-mode runs" value={data.totals.quickRuns} />
            <Stat label="Party games" value={data.totals.partyGames} />
            <Stat label="Abyss dives" value={data.totals.abyss} />
          </div>
          <input className="admin-input" placeholder="Filter by name" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <table className="admin-table">
            <thead>
              <tr>
                <th>Player</th>
                <th>Last active</th>
                <th>Dailies</th>
                <th>Daily avg</th>
                <th>Unlimited</th>
                <th>Quick</th>
                <th>Party (wins)</th>
                <th>Abyss</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="admin-click-row" onClick={async () => setOpen(await admin<PlayerDetail>(`/api/admin/player/${encodeURIComponent(p.id)}`))}>
                  <td>
                    {p.nickname ?? <span className="muted">guest</span>}
                    {p.username && <span className="muted small"> @{p.username}</span>}
                  </td>
                  <td>{when(p.lastActive)}</td>
                  <td>{p.dailies || ""}</td>
                  <td>{p.dailyAvg !== null ? `${p.dailyAvg.toLocaleString()} m` : ""}</td>
                  <td>{p.unlimitedRuns || ""}</td>
                  <td>{p.quickRuns || ""}</td>
                  <td>{p.partyGames ? `${p.partyGames} (${p.partyWins})` : ""}</td>
                  <td>{p.abyss || ""}</td>
                  <td className="muted small">{when(p.joined)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="muted">Nobody played in this time frame.</p>}
        </>
      )}
      {open && <PlayerModal open={open} setOpen={setOpen} />}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="admin-stat">
      <b>{value.toLocaleString()}</b>
      <span className="muted small">{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Dailies: how people did on recent Dailies, question by question            */
/* ------------------------------------------------------------------------- */

interface DailySummary {
  date: string;
  divers: number;
  avgDepth: number | null;
  prompts: { id: string; prompt: string; category: string }[];
}
interface DailyDetail {
  date: string;
  divers: number;
  avgDepth: number | null;
  histogram: { depth: number; n: number }[];
  questions: {
    id: string;
    prompt: string;
    category: string;
    plays: number;
    successRate: number | null;
    avgPoints: number | null;
    avgSeconds: number | null;
    tiers: Record<string, number>;
    topAnswers: { answer: string; n: number }[];
    wrongGuesses: { guess: string; n: number }[];
  }[];
}

const TIER_ORDER = ["100", "85", "60", "30", "15", "10", "miss"];

export function DailiesTab({ onDelete }: { onDelete: (id: string, prompt: string) => Promise<void> }) {
  const [list, setList] = useState<DailySummary[]>([]);
  const [detail, setDetail] = useState<DailyDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    admin<DailySummary[]>("/api/admin/dailies?days=21")
      .then(setList)
      .catch((e) => setError((e as Error).message));
  }, []);
  const open = async (date: string) => {
    setError(null);
    try {
      setDetail(await admin<DailyDetail>(`/api/admin/daily/${date}`));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div>
      {error && <p className="error-text">{error}</p>}
      {!detail ? (
        <table className="admin-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Divers</th>
              <th>Avg depth</th>
              <th>Questions</th>
            </tr>
          </thead>
          <tbody>
            {list.map((d) => (
              <tr key={d.date} className="admin-click-row" onClick={() => void open(d.date)}>
                <td>
                  <b>{d.date}</b>
                </td>
                <td>{d.divers}</td>
                <td>{d.avgDepth !== null ? `${d.avgDepth.toLocaleString()} m` : "—"}</td>
                <td className="small">{d.prompts.map((p) => p.prompt).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div>
          <button className="btn" onClick={() => setDetail(null)}>
            ← All Dailies
          </button>
          <h3>
            Daily {detail.date}: {detail.divers} diver{detail.divers === 1 ? "" : "s"}
            {detail.avgDepth !== null && <span className="muted"> · average {detail.avgDepth.toLocaleString()} m</span>}
          </h3>
          <Histogram rows={detail.histogram} />
          {detail.questions.map((q, i) => (
            <div key={q.id} className={`card admin-daily-q${q.successRate !== null && q.successRate < 40 ? " admin-daily-q--hard" : ""}`}>
              <div className="admin-row">
                <b>
                  {i + 1}. {q.prompt}
                </b>
                <span className="muted small">
                  {q.category} · {q.id}
                </span>
              </div>
              <div className="admin-row small">
                <span>
                  Success <b>{q.successRate ?? "—"}%</b>
                </span>
                <span>
                  Avg points <b>{q.avgPoints ?? "—"}</b>
                </span>
                <span>
                  Avg time <b>{q.avgSeconds ?? "—"}s</b>
                </span>
                <span>
                  Plays <b>{q.plays}</b>
                </span>
              </div>
              <div className="admin-tierbar" title="How answers split across tiers">
                {TIER_ORDER.filter((t) => q.tiers[t]).map((t) => (
                  <span
                    key={t}
                    style={{ flex: q.tiers[t], background: t === "miss" ? "#555" : tierInfo(Number(t) as TierPoints).color }}
                    title={`${t === "miss" ? "Missed" : tierInfo(Number(t) as TierPoints).name}: ${q.tiers[t]}`}
                  />
                ))}
              </div>
              <div className="admin-two-col small">
                <div>
                  <b>Top answers</b>
                  <ol>
                    {q.topAnswers.map((a) => (
                      <li key={a.answer}>
                        {a.answer} <span className="muted">×{a.n}</span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div>
                  <b>Common wrong guesses</b>
                  <ol>
                    {q.wrongGuesses.map((w) => (
                      <li key={w.guess}>
                        {w.guess} <span className="muted">×{w.n}</span>
                      </li>
                    ))}
                    {q.wrongGuesses.length === 0 && <li className="muted">None</li>}
                  </ol>
                </div>
              </div>
              <button className="link-btn admin-danger" onClick={() => void onDelete(q.id, q.prompt)}>
                Delete this question (it won't appear in Unlimited)
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Histogram({ rows }: { rows: { depth: number; n: number }[] }) {
  if (!rows.length) return <p className="muted">No finished dives yet.</p>;
  // Group into 500 m buckets so the shape is readable.
  const buckets = new Map<number, number>();
  for (const r of rows) buckets.set(Math.floor(r.depth / 500) * 500, (buckets.get(Math.floor(r.depth / 500) * 500) ?? 0) + r.n);
  const keys = [...buckets.keys()].sort((a, b) => a - b);
  const max = Math.max(...buckets.values());
  return (
    <div className="admin-hist">
      {keys.map((k) => (
        <div key={k} className="admin-hist-col" title={`${k.toLocaleString()}–${(k + 499).toLocaleString()} m: ${buckets.get(k)}`}>
          <span style={{ height: `${(buckets.get(k)! / max) * 100}%` }} />
          <small>{k / 1000}k</small>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Struggling questions (shown at the top of the Questions tab)               */
/* ------------------------------------------------------------------------- */

interface Struggling {
  days: number;
  minPlays: number;
  recentDailies: { id: string; prompt: string; category: string; dailyDate: string | null; plays: number; successRate: number; avgPoints: number }[];
  allQuestions: { id: string; prompt: string; category: string; status: string; plays: number; successRate: number; avgPoints: number }[];
}

export function StrugglingPanel({ onDelete, reloadKey }: { onDelete: (id: string, prompt: string) => Promise<void>; reloadKey: number }) {
  const [data, setData] = useState<Struggling | null>(null);
  useEffect(() => {
    admin<Struggling>("/api/admin/struggling?days=21&min=15")
      .then(setData)
      .catch(() => setData(null));
  }, [reloadKey]);
  if (!data) return null;
  const rows = [...data.recentDailies.map((q) => ({ ...q, where: `Daily ${q.dailyDate ?? ""}` }))];
  for (const q of data.allQuestions) if (!rows.some((r) => r.id === q.id)) rows.push({ ...q, dailyDate: null, where: q.status === "scheduled" ? "Daily (aired)" : "Unlimited" });
  const worst = rows.filter((r) => r.successRate < 50).slice(0, 20);
  return (
    <div className="card admin-struggling">
      <h3>Questions players struggle with</h3>
      <p className="muted small">
        Lowest success rates (at least {data.minPlays} plays; Dailies from the last {data.days} days). Hard is fine; delete the ones that feel unfair.
      </p>
      {worst.length === 0 ? (
        <p className="muted">Nothing below 50% success. 🎉</p>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>Question</th>
              <th>Where</th>
              <th>Success</th>
              <th>Avg pts</th>
              <th>Plays</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {worst.map((q) => (
              <tr key={q.id}>
                <td>{q.prompt}</td>
                <td className="small">{q.where}</td>
                <td>
                  <b>{q.successRate}%</b>
                </td>
                <td>{q.avgPoints}</td>
                <td>{q.plays}</td>
                <td>
                  <button className="link-btn admin-danger" onClick={() => void onDelete(q.id, q.prompt)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/**
 * Give a player shop items (any of them, including ones normally only earned
 * through streaks) and/or pearls. Used inside a player's card, or on its own
 * with a search box.
 */
export function GiftPanel({ playerId, owned = [], onGiven }: { playerId?: string; owned?: string[]; onGiven?: (r: { pearls: number; owned: string[] }) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ id: string; nickname: string | null; friend_code: string | null }[] | null>(null);
  const [target, setTarget] = useState<string | null>(playerId ?? null);
  const [have, setHave] = useState<string[]>(owned);
  const [picked, setPicked] = useState<string[]>([]);
  const [pearls, setPearls] = useState(0);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const search = async () => {
    setMsg(null);
    try {
      const r = await admin<{ players: { id: string; nickname: string | null; friend_code: string | null }[] }>(`/api/admin/find-player?q=${encodeURIComponent(query)}`);
      setFound(r.players);
      if (r.players.length === 1) await choose(r.players[0].id);
      else setTarget(null);
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const choose = async (id: string) => {
    setTarget(id);
    const d = await admin<PlayerDetail>(`/api/admin/player/${encodeURIComponent(id)}`).catch(() => null);
    setHave(d?.owned ?? []);
  };
  const give = async () => {
    if (!target) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await admin<{ pearls: number; owned: string[] }>("/api/admin/gift", { body: { playerId: target, items: picked, pearls, note } });
      setHave(r.owned);
      setMsg(`Sent! They now have ${r.pearls.toLocaleString()} pearls.`);
      setPicked([]);
      setPearls(0);
      onGiven?.(r);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const giftable = ITEMS.filter((i) => i.price !== 0);
  return (
    <div className="admin-gift">
      <h4>🎁 Give a gift</h4>
      {!playerId && (
        <div className="admin-gift-search">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Username, friend code or name" onKeyDown={(e) => e.key === "Enter" && void search()} />
          <button className="btn btn--small" onClick={() => void search()}>
            Find
          </button>
        </div>
      )}
      {!playerId && found && found.length === 0 && <p className="muted small">No player found.</p>}
      {!playerId && found && found.length > 1 && (
        <div className="admin-gift-found">
          {found.map((p) => (
            <button key={p.id} className={`btn btn--small ${target === p.id ? "btn--primary" : ""}`} onClick={() => void choose(p.id)}>
              {p.nickname ?? "Guest"} {p.friend_code ? `(${p.friend_code})` : ""}
            </button>
          ))}
        </div>
      )}
      {target && (
        <>
          <label className="admin-gift-row">
            Pearls <input type="number" min={0} max={100000} value={pearls} onChange={(e) => setPearls(Number(e.target.value))} />
          </label>
          <div className="admin-gift-items">
            {SLOTS.map((slot) => (
              <div key={slot}>
                <b className="small">{SLOT_INFO[slot].plural}</b>
                <div className="admin-gift-chips">
                  {giftable
                    .filter((i) => i.slot === slot)
                    .map((i) => {
                      const owns = have.includes(i.id);
                      const on = picked.includes(i.id);
                      return (
                        <button
                          key={i.id}
                          disabled={owns}
                          className={`admin-gift-chip ${on ? "admin-gift-chip--on" : ""}`}
                          title={owns ? "They already have this" : i.price === null ? i.unlock : `${i.price} pearls in the shop`}
                          onClick={() => setPicked((p) => (on ? p.filter((x) => x !== i.id) : [...p, i.id]))}
                        >
                          {owns ? "✓ " : i.price === null ? "★ " : ""}
                          {i.name}
                        </button>
                      );
                    })}
                </div>
              </div>
            ))}
          </div>
          <label className="admin-gift-row">
            Note (shows in their pearl history) <input value={note} maxLength={50} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Thanks for the bug report!" />
          </label>
          <button className="btn btn--primary" disabled={busy || (!picked.length && !pearls)} onClick={() => void give()}>
            Send gift{picked.length ? ` (${picked.length} item${picked.length === 1 ? "" : "s"})` : ""}
            {pearls ? ` + ${pearls} pearls` : ""}
          </button>
          <p className="muted small">★ = normally only earned (streaks and achievements). ✓ = they already have it.</p>
        </>
      )}
      {msg && <p className="small">{msg}</p>}
    </div>
  );
}

/**
 * Take items and/or pearls away from a player (the opposite of GiftPanel).
 * Only items they own are shown. Used inside a player's card, or on its own
 * with a search box.
 */
type Titles = { id: string; text: string }[];
const NO_TITLES: Titles = [];

export function TakePanel({
  playerId,
  owned = [],
  pearls: balance = 0,
  customTitles = NO_TITLES,
  onTaken,
}: {
  playerId?: string;
  owned?: string[];
  pearls?: number;
  customTitles?: Titles;
  onTaken?: (r: { pearls: number; owned: string[]; customTitles: Titles }) => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ id: string; nickname: string | null; friend_code: string | null }[] | null>(null);
  const [target, setTarget] = useState<string | null>(playerId ?? null);
  const [have, setHave] = useState<string[]>(owned);
  const [has, setHas] = useState(balance);
  const [titles, setTitles] = useState<Titles>(customTitles);
  const [pickedTitles, setPickedTitles] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [pearls, setPearls] = useState(0);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Inside a player's card, follow the card (a gift there changes what they have).
  useEffect(() => {
    if (!playerId) return;
    setHave(owned);
    setHas(balance);
    setTitles(customTitles);
  }, [playerId, owned, balance, customTitles]);

  const search = async () => {
    setMsg(null);
    try {
      const r = await admin<{ players: { id: string; nickname: string | null; friend_code: string | null }[] }>(`/api/admin/find-player?q=${encodeURIComponent(query)}`);
      setFound(r.players);
      if (r.players.length === 1) await choose(r.players[0].id);
      else setTarget(null);
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const choose = async (id: string) => {
    setTarget(id);
    const d = await admin<PlayerDetail>(`/api/admin/player/${encodeURIComponent(id)}`).catch(() => null);
    setHave(d?.owned ?? []);
    setHas(d?.pearls ?? 0);
    setTitles(d?.customTitles ?? []);
    setPickedTitles([]);
  };
  const take = async () => {
    if (!target) return;
    const what = [
      pearls ? `${Math.min(pearls, has)} pearls` : "",
      picked.length ? `${picked.length} item${picked.length === 1 ? "" : "s"}` : "",
      pickedTitles.length ? `${pickedTitles.length} custom title${pickedTitles.length === 1 ? "" : "s"}` : "",
    ]
      .filter(Boolean)
      .join(" and ");
    if (!confirm(`Take ${what} away from this player? This can't be undone (you can gift them back later).`)) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await admin<{ pearls: number; owned: string[]; customTitles: Titles; taken: number }>("/api/admin/take", {
        body: { playerId: target, items: picked, customTitles: pickedTitles, pearls, note },
      });
      setHave(r.owned);
      setHas(r.pearls);
      setTitles(r.customTitles);
      setPickedTitles([]);
      setMsg(`Done. They now have ${r.pearls.toLocaleString()} pearls and ${r.owned.length} items.`);
      setPicked([]);
      setPearls(0);
      onTaken?.(r);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const takeable = ITEMS.filter((i) => i.price !== 0 && have.includes(i.id));
  return (
    <div className="admin-gift">
      <h4>➖ Take away</h4>
      {!playerId && (
        <div className="admin-gift-search">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Username, friend code or name" onKeyDown={(e) => e.key === "Enter" && void search()} />
          <button className="btn btn--small" onClick={() => void search()}>
            Find
          </button>
        </div>
      )}
      {!playerId && found && found.length === 0 && <p className="muted small">No player found.</p>}
      {!playerId && found && found.length > 1 && (
        <div className="admin-gift-found">
          {found.map((p) => (
            <button key={p.id} className={`btn btn--small ${target === p.id ? "btn--primary" : ""}`} onClick={() => void choose(p.id)}>
              {p.nickname ?? "Guest"} {p.friend_code ? `(${p.friend_code})` : ""}
            </button>
          ))}
        </div>
      )}
      {target && (
        <>
          <label className="admin-gift-row">
            Pearls (they have {has.toLocaleString()}){" "}
            <input type="number" min={0} max={has} value={pearls} onChange={(e) => setPearls(Math.max(0, Math.min(has, Number(e.target.value))))} />
            <button className="btn btn--small" type="button" disabled={!has} onClick={() => setPearls(has)}>
              All
            </button>
          </label>
          {takeable.length === 0 ? (
            <p className="muted small">They don't own any items besides the free starter ones.</p>
          ) : (
            <div className="admin-gift-items">
              {SLOTS.map((slot) => {
                const mine = takeable.filter((i) => i.slot === slot);
                if (!mine.length) return null;
                return (
                  <div key={slot}>
                    <b className="small">{SLOT_INFO[slot].plural}</b>
                    <div className="admin-gift-chips">
                      {mine.map((i) => {
                        const on = picked.includes(i.id);
                        return (
                          <button
                            key={i.id}
                            className={`admin-gift-chip ${on ? "admin-gift-chip--take" : ""}`}
                            onClick={() => setPicked((p) => (on ? p.filter((x) => x !== i.id) : [...p, i.id]))}
                          >
                            {on ? "✕ " : ""}
                            {i.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {titles.length > 0 && (
            <div>
              <b className="small">Custom titles they wrote</b>
              <div className="admin-gift-chips">
                {titles.map((t) => {
                  const on = pickedTitles.includes(t.id);
                  return (
                    <button key={t.id} className={`admin-gift-chip ${on ? "admin-gift-chip--take" : ""}`} onClick={() => setPickedTitles((p) => (on ? p.filter((x) => x !== t.id) : [...p, t.id]))}>
                      {on ? "✕ " : ""}"{t.text}"
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <label className="admin-gift-row">
            Reason (shows in their pearl history) <input value={note} maxLength={50} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Gifted by mistake" />
          </label>
          <button className="btn btn--danger" disabled={busy || (!picked.length && !pickedTitles.length && !pearls)} onClick={() => void take()}>
            Take away
            {[
              picked.length ? ` ${picked.length} item${picked.length === 1 ? "" : "s"}` : "",
              pickedTitles.length ? ` ${pickedTitles.length} title${pickedTitles.length === 1 ? "" : "s"}` : "",
              pearls ? ` ${pearls} pearls` : "",
            ]
              .filter(Boolean)
              .join(" +")}
          </button>
          <p className="muted small">Removed items and titles are unequipped. Custom titles are deleted for good (no refund). Free starter items can't be taken.</p>
        </>
      )}
      {msg && <p className="small">{msg}</p>}
    </div>
  );
}

/** Search by username, friend code or name, then open that player's card. */
function FindPlayer({ onOpen }: { onOpen: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ id: string; nickname: string | null; friend_code: string | null }[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const search = async () => {
    setMsg(null);
    try {
      const r = await admin<{ players: { id: string; nickname: string | null; friend_code: string | null }[] }>(`/api/admin/find-player?q=${encodeURIComponent(q)}`);
      setFound(r.players);
      if (r.players.length === 1) onOpen(r.players[0].id);
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  return (
    <div className="admin-find">
      <div className="admin-gift-search">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a player: username, friend code or name" onKeyDown={(e) => e.key === "Enter" && void search()} />
        <button className="btn btn--small" onClick={() => void search()}>
          Find
        </button>
      </div>
      {found && found.length === 0 && <p className="muted small">No player found.</p>}
      {found && found.length > 1 && (
        <div className="admin-gift-found">
          {found.map((p) => (
            <button key={p.id} className="btn btn--small" onClick={() => onOpen(p.id)}>
              {p.nickname ?? "Guest"} {p.friend_code ? `(${p.friend_code})` : ""}
            </button>
          ))}
        </div>
      )}
      {msg && <p className="small">{msg}</p>}
    </div>
  );
}

interface AdminDive {
  kind: string;
  ref: string;
  at: number;
  title: string;
  score: string;
  answers: { prompt: string; canonical: string | null; tier: number | null; seconds: number | null; wrong?: number }[];
  avgSeconds: number | null;
}

/**
 * Every dive a player has taken, newest first, each with a Remove button that
 * takes it out of their stats and the leaderboards (for cheating). Each answer
 * shows how many seconds it took.
 */
function DivesPanel({ playerId }: { playerId: string }) {
  const [data, setData] = useState<{ dives: AdminDive[]; removed: { kind: string; summary: string; pearls_taken: number; removed_at: number }[] } | null>(null);
  const [openRef, setOpenRef] = useState<string | null>(null);
  const [takePearls, setTakePearls] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    admin<{ dives: AdminDive[]; removed: never[] }>(`/api/admin/player/${encodeURIComponent(playerId)}/dives`)
      .then(setData)
      .catch((e) => setMsg((e as Error).message));
  }, [playerId]);
  useEffect(load, [load]);

  const remove = async (d: AdminDive) => {
    if (!confirm(`Remove "${d.title}" (${d.score}) from this player's stats and the leaderboards?${takePearls ? " The pearls it paid are taken back too." : ""} This can't be undone.`)) return;
    setBusy(d.ref);
    setMsg(null);
    try {
      const r = await admin<{ summary: string; pearlsTaken: number }>("/api/admin/remove-dive", { body: { playerId, kind: d.kind, ref: d.ref, takePearls } });
      setMsg(`Removed ${d.title}.${r.pearlsTaken ? ` Took back ${r.pearlsTaken} pearls.` : ""}`);
      load();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!data) return <p className="muted small">Loading dives…</p>;
  return (
    <div className="admin-dives">
      <h4>Dives ({data.dives.length})</h4>
      <label className="admin-gift-row small">
        <input type="checkbox" checked={takePearls} onChange={(e) => setTakePearls(e.target.checked)} /> Also take back the pearls a removed dive paid
      </label>
      {msg && <p className="small">{msg}</p>}
      {data.dives.length === 0 && <p className="muted small">No dives on record.</p>}
      <ul className="admin-dive-list">
        {data.dives.map((d) => {
          return (
            <li key={`${d.kind}-${d.ref}`}>
              <div className="admin-dive-head">
                <button className="link-btn admin-dive-title" onClick={() => setOpenRef(openRef === d.ref ? null : d.ref)} disabled={!d.answers.length}>
                  {d.answers.length ? (openRef === d.ref ? "▾ " : "▸ ") : ""}
                  {d.title}
                </button>
                <span className="muted small">{when(d.at)}</span>
                <span className="small">{d.score}</span>
                {d.avgSeconds !== null && <span className="muted small">avg {d.avgSeconds}s</span>}
                <button className="btn btn--small admin-danger" disabled={busy !== null} onClick={() => void remove(d)}>
                  {busy === d.ref ? "Removing…" : "Remove"}
                </button>
              </div>
              {openRef === d.ref && (
                <ol className="admin-dive-answers">
                  {d.answers.map((a, i) => (
                    <li key={i}>
                      <span className="muted">{a.prompt}</span> → <b>{a.canonical ?? "missed"}</b>
                      {a.tier ? ` · ${tierInfo(a.tier as TierPoints).name}` : ""}
                      {a.seconds !== null ? ` · ${a.seconds}s` : ""}
                      {a.wrong ? ` · ${a.wrong} wrong first` : ""}
                    </li>
                  ))}
                </ol>
              )}
            </li>
          );
        })}
      </ul>
      {data.removed.length > 0 && (
        <details className="admin-gift-box">
          <summary>Already removed ({data.removed.length})</summary>
          <ul className="admin-activity">
            {data.removed.map((r, i) => (
              <li key={i}>
                <span className="muted small">{when(r.removed_at)}</span> {r.summary}
                {r.pearls_taken ? ` (took back ${r.pearls_taken} pearls)` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}


/** Ban (asks for a reason, then to confirm) or, for a banned player, Unban. */
function BanButton({ player, onChanged }: { player: PlayerDetail; onChanged: (ban: PlayerDetail["ban"]) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const name = player.nickname ?? "this guest";
  const ban = async () => {
    const reason = window.prompt(`Why are you banning ${name}? This is shown to them. (Optional, leave blank for no reason.)`, "Using AI to cheat");
    if (reason === null) return; // cancelled
    const ok = window.confirm(
      `Ban ${name}${player.username ? ` (@${player.username})` : ""}?\n\n` +
        "• Their account is switched off: they lose its progress, scores, pearls and items, and are hidden from every leaderboard\n" +
        "• They're told they were banned and can keep playing, starting over from zero as a new player\n" +
        "• Nothing is deleted: Unban brings the account back exactly as it was\n\n" +
        "You can undo this any time with Unban.",
    );
    if (!ok) return;
    setBusy(true);
    setMsg(null);
    try {
      await admin("/api/admin/ban", { body: { playerId: player.id, reason: reason.trim() } });
      onChanged({ reason: reason.trim(), banned_at: Date.now() });
      setMsg(`${name} is banned.`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const unban = async () => {
    if (!confirm(`Unban ${name}? Their account comes back with everything it had, including its place on the leaderboards. (If they started over as a new player, they can sign back in to the old account.)`)) return;
    setBusy(true);
    setMsg(null);
    try {
      await admin("/api/admin/unban", { body: { playerId: player.id } });
      onChanged(null);
      setMsg(`${name} is unbanned.`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="admin-ban">
      {player.ban ? (
        <>
          <span className="admin-bad small">
            🚫 Banned {when(player.ban.banned_at)}
            {player.ban.reason ? ` · ${player.ban.reason}` : ""}
          </span>
          <button className="btn btn--small" disabled={busy} onClick={() => void unban()}>
            {busy ? "…" : "Unban"}
          </button>
        </>
      ) : (
        <button className="btn btn--small admin-danger" disabled={busy} onClick={() => void ban()}>
          🚫 {busy ? "Banning…" : "Ban player"}
        </button>
      )}
      {msg && <span className="small">{msg}</span>}
    </div>
  );
}

/** Everyone who's been banned, with a way to lift a ban. */
function BannedList() {
  const [bans, setBans] = useState<{ player_id: string; username_key: string | null; nickname: string | null; reason: string; banned_at: number }[] | null>(null);
  const load = useCallback(() => {
    admin<{ bans: NonNullable<typeof bans> }>("/api/admin/bans")
      .then((r) => setBans(r.bans))
      .catch(() => setBans([]));
  }, []);
  useEffect(load, [load]);
  if (!bans || bans.length === 0) return null;
  const unban = async (b: (typeof bans)[number]) => {
    const who = b.nickname ?? b.username_key ?? "this player";
    if (!confirm(`Unban ${who}? They can play again and everything they had comes back, including their place on the leaderboards.`)) return;
    await admin("/api/admin/unban", { body: { playerId: b.player_id } });
    load();
  };
  return (
    <details className="admin-gift-box">
      <summary>🚫 Banned players ({bans.length})</summary>
      <ul className="admin-activity">
        {bans.map((b) => (
          <li key={b.player_id}>
            <span className="muted small">{when(b.banned_at)}</span> <b>{b.nickname ?? "Guest"}</b>
            {b.username_key ? ` @${b.username_key}` : ""}
            {b.reason ? ` · ${b.reason}` : ""}{" "}
            <button className="link-btn small" onClick={() => void unban(b)}>
              Unban
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}


/** A player's card: ban, dives, gifts, take-aways and recent activity. */
export function PlayerModal({ open, setOpen }: { open: PlayerDetail; setOpen: (p: PlayerDetail | null) => void }) {
  return (
        <div className="modal-backdrop" onClick={() => setOpen(null)}>
          <div className="card modal admin-player-modal" onClick={(e) => e.stopPropagation()}>
            <h3>
              {open.nickname ?? "Guest"} {open.username && <span className="muted small">@{open.username}</span>}
            </h3>
            <p className="muted small">
              Joined {when(open.joined)}
              {open.friendCode ? ` · friend code ${open.friendCode}` : ""} · {open.pearls.toLocaleString()} pearls · {open.owned.length} items
              {open.customTitles?.length ? ` · custom titles: ${open.customTitles.map((t) => `"${t.text}"`).join(", ")}` : ""}
            </p>
            <BanButton player={open} onChanged={(ban) => setOpen({ ...open, ban })} />
            <DivesPanel key={`d-${open.id}`} playerId={open.id} />
            <details className="admin-gift-box">
              <summary>🎁 Give this player items or pearls</summary>
              <GiftPanel key={open.id} playerId={open.id} owned={open.owned} onGiven={(r) => setOpen({ ...open, ...r })} />
            </details>
            <details className="admin-gift-box">
              <summary>➖ Take items, titles or pearls away from this player</summary>
              <TakePanel key={`t-${open.id}`} playerId={open.id} owned={open.owned} pearls={open.pearls} customTitles={open.customTitles} onTaken={(r) => setOpen({ ...open, ...r })} />
            </details>
            <ul className="admin-activity">
              {open.activity.map((a, i) => (
                <li key={i}>
                  <span className="muted small">{when(a.at)}</span> {a.what}
                </li>
              ))}
              {open.activity.length === 0 && <li className="muted">No activity yet.</li>}
            </ul>
            <button className="btn" onClick={() => setOpen(null)}>
              Close
            </button>
          </div>
        </div>
  );
}

interface FlagRow {
  playerId: string;
  nickname: string | null;
  dives: number;
  answers: number;
  score: number;
  reasons: string[];
  lastAt: number;
}

/**
 * Players whose recent dives look like looked-up (AI) answers, with the reasons.
 * Nothing happens automatically: review, then remove dives, ban, or mark "Not cheating".
 */
export function FlaggedTab() {
  const [data, setData] = useState<{ flags: FlagRow[]; site: Record<string, string>; trackingSince: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<PlayerDetail | null>(null);
  const load = useCallback(() => {
    admin<NonNullable<typeof data>>("/api/admin/flagged")
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, []);
  useEffect(load, [load]);

  const review = async (id: string) => setOpen(await admin<PlayerDetail>(`/api/admin/player/${encodeURIComponent(id)}`));
  const dismiss = async (f: FlagRow) => {
    if (!confirm(`Mark ${f.nickname ?? "this guest"} as not cheating? They won't be flagged again unless new dives look suspicious.`)) return;
    await admin("/api/admin/flagged/dismiss", { body: { playerId: f.playerId } });
    load();
  };

  if (error) return <p className="error-text">{error}</p>;
  if (!data) return <p className="muted">Checking recent dives…</p>;
  return (
    <div>
      <p className="muted small">
        Players whose Daily and Unlimited dives in the last 30 days look like answers were looked up, for example pasted from an AI. Two or more
        signs are needed to be listed. This only suggests who to look at: open their dives before deciding.
      </p>
      <p className="muted small">
        Average player: {data.site.rare} Rare or rarer, {data.site.deep} Deep Cut or rarer, answers {data.site.answered} of prompts, {data.site.exact} typed exactly
        like the answer list.
        {data.trackingSince ? ` Typing and wrong-guess checks use dives since ${when(data.trackingSince)}.` : ""}
      </p>
      {data.flags.length === 0 && <p>Nobody looks suspicious right now. 🎉</p>}
      <ul className="admin-flags">
        {data.flags.map((f) => (
          <li key={f.playerId} className="card">
            <div className="admin-flag-head">
              <b>{f.nickname ?? "Guest"}</b>
              <span className="admin-bad small">{f.score} signs</span>
              <span className="muted small">
                {f.dives} dives · {f.answers} answers · last played {when(f.lastAt)}
              </span>
            </div>
            <ul className="admin-flag-reasons">
              {f.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <div className="admin-flag-btns">
              <button className="btn btn--small btn--primary" onClick={() => void review(f.playerId)}>
                Review dives
              </button>
              <button className="btn btn--small" onClick={() => void dismiss(f)}>
                Not cheating
              </button>
            </div>
          </li>
        ))}
      </ul>
      {open && (
        <PlayerModal
          open={open}
          setOpen={(p) => {
            setOpen(p);
            if (!p) load();
          }}
        />
      )}
    </div>
  );
}
