"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type Role = "admin" | "operator";
type PortalUser = { id: number; username?: string; name: string; role: Role; rank_override: string | null; points: number; assessments: number; rank: string; votes: number; created_at: string };
type Mission = { id: number; title: string; location: string; date: string; commander: string; status: "Planned" | "Active" | "Complete"; description: string; objectives: string };
type Assessment = { id: number; userId: number; mission: string; combat: number; support: number; communication: number; swimming: number; total: number; date: string };
type BlacklistRecord = { id: number; name: string; reason: string; date: string; review: string };
type Rank = { code: string; name: string; points: number; tier: string };
type LoreAttachment = { id: number; name: string; mimeType: string; size: number };
type LorePage = { id: number; title: string; category: string; summary: string; content: string; updatedAt: string; attachments: LoreAttachment[] };
type PortalData = {
  user: { id: number; username: string; name: string; role: Role; is_owner: number; permissions: string[]; rank_override: string | null; created_at: string };
  users: PortalUser[];
  missions: Mission[];
  assessments: Assessment[];
  blacklist: BlacklistRecord[];
  votes: { operatorId: number; voterId: number }[];
  ranks: Rank[];
  lore: LorePage[];
  adminAccounts: { id: number; username: string; name: string; createdAt: string; permissions: string[] }[];
  highRankCount: number;
};
type PublicMission = Pick<Mission, "id" | "title" | "location" | "date" | "status" | "description" | "objectives">;
type PublicData = { operators: { name: string; points: number; rank: string }[]; missions: PublicMission[]; ranks: Rank[]; lore: LorePage[] };
type ModalKind = "mission" | "operator" | "assessment" | "blacklist" | null;
type AuthState = { needsSetup: boolean; user: { id: number; username: string; name: string; role: Role; is_owner: number; rank_override: string | null; created_at: string } | null };
type View = "overview" | "missions" | "operators" | "ranks" | "lore" | "blacklist" | "admin";

const icons: Record<View, string> = { overview: "⌂", missions: "◈", operators: "◎", ranks: "↗", lore: "▤", blacklist: "⊘", admin: "⚙" };

async function requestJson(url: string, init?: RequestInit) {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result;
}

function initials(label: string) {
  return label.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function dateLabel(value: string) {
  if (!value) return "DATE TBC";
  const parsed = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function AuthScreen({ setup, onSignedIn, onClose }: { setup: boolean; onSignedIn: () => void; onClose: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [operatorLogin, setOperatorLogin] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      await requestJson("/api/auth", {
        method: "POST",
        body: JSON.stringify({
          action: setup ? "setup" : operatorLogin ? "operator-login" : "admin-login",
          username: form.get("username"),
          name: form.get("name"),
          password: form.get("password"),
        }),
      });
      onSignedIn();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop auth-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="auth-card auth-dialog" onSubmit={submit}>
        <button type="button" className="close-button auth-close" aria-label="Close sign in" onClick={onClose}>×</button>
        <Brand />
        <p className="eyebrow">{setup ? "INITIAL COMMAND CONFIGURATION" : operatorLogin ? "OPERATOR ACCESS" : "ADMINISTRATOR ACCESS"}</p>
        <h1>{setup ? "Establish command access." : operatorLogin ? "Operator sign in." : "Administrator sign in."}</h1>
        <p className="auth-intro">{setup ? "Create the first administrator account. It will control EOS missions, operator records, scores and restricted personnel data." : operatorLogin ? "Sign in to view your operator profile and personal assessment history." : "Sign in to manage EOS missions, operator progression and restricted command records."}</p>
        <div className="field">
          <label htmlFor="username">USERNAME</label>
          <input id="username" name="username" minLength={3} maxLength={32} required autoComplete="username" defaultValue={setup ? "admin" : ""} />
        </div>
        {setup && <div className="field">
          <label htmlFor="name">ADMIN DISPLAY NAME</label>
          <input id="name" name="name" minLength={2} maxLength={60} required defaultValue="EOS Administrator" autoComplete="name" />
        </div>}
        <div className="field">
          <label htmlFor="password">PASSWORD</label>
          <input id="password" name="password" type="password" minLength={setup ? 12 : 1} maxLength={200} required autoComplete={setup ? "new-password" : "current-password"} />
          {setup && <small className="field-hint">Use at least 12 characters.</small>}
        </div>
        {error && <p className="error-message" role="alert">{error}</p>}
        <button className="button primary wide" disabled={busy}>{busy ? "PLEASE WAIT…" : setup ? "INITIALISE EOS COMMAND" : operatorLogin ? "OPERATOR SIGN IN" : "ADMINISTRATOR SIGN IN"}</button>
        {!setup && <button type="button" className="auth-switch" onClick={() => { setOperatorLogin(!operatorLogin); setError(""); }}>{operatorLogin ? "Administrator sign in" : "Operator sign in"}</button>}
        <div className="auth-foot">Public EOS information is available without an account. Command tools and restricted records require administrator access.</div>
      </form>
    </div>
  );
}

function Brand() {
  return <div className="brand"><div className="crest">EOS</div><div><b>EOS COMMAND</b><small>EXTERNAL OPERATION SERVICE</small></div></div>;
}

function PublicSite({ data, view, setView, needsSetup, openLogin }: {
  data: PublicData;
  view: "overview" | "missions" | "operators" | "ranks" | "lore";
  setView: (view: "overview" | "missions" | "operators" | "ranks" | "lore") => void;
  needsSetup: boolean;
  openLogin: () => void;
}) {
  const nav: { id: typeof view; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "missions", label: "Operations" },
    { id: "operators", label: "Operators" },
    { id: "ranks", label: "Rank structure" },
    { id: "lore", label: "Lore" },
  ];
  const discordUrl = process.env.NEXT_PUBLIC_DISCORD_URL;
  return <div className="public-shell">
    <header className="public-header">
      <button className="public-brand" onClick={() => setView("overview")} aria-label="EOS home"><Brand /></button>
      <nav className="public-nav" aria-label="Public navigation">
        {nav.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}>{item.label}</button>)}
      </nav>
      <div className="public-header-actions">
        {discordUrl && <a className="button secondary discord-link" href={discordUrl} target="_blank" rel="noreferrer">JOIN DISCORD ↗</a>}
        <button className="button primary public-login" onClick={openLogin}>{needsSetup ? "SET UP ADMIN" : "ADMIN LOGIN"}</button>
      </div>
    </header>
    <main className="public-content" key={view}>
      {view === "overview" && <PublicOverview data={data} setView={setView} />}
      {view === "missions" && <PublicMissionBoard missions={data.missions} />}
      {view === "operators" && <PublicOperators operators={data.operators} />}
      {view === "ranks" && <RankPage ranks={data.ranks} />}
      {view === "lore" && <LoreLibrary pages={data.lore} />}
    </main>
    <footer className="public-footer"><span>EOS · EXTERNAL OPERATION SERVICE</span><div className="footer-links"><span>Military roleplay &amp; operations</span>{discordUrl && <a href={discordUrl} target="_blank" rel="noreferrer">Join our Discord ↗</a>}</div></footer>
  </div>;
}

function PublicOverview({ data, setView }: { data: PublicData; setView: (view: "overview" | "missions" | "operators" | "ranks") => void }) {
  const sortedMissions = [...data.missions].sort((a, b) => a.date.localeCompare(b.date));
  const featured = sortedMissions.find((mission) => mission.status === "Active") || sortedMissions.find((mission) => mission.status === "Planned") || sortedMissions[0];
  const totalPoints = data.operators.reduce((sum, operator) => sum + operator.points, 0);
  const activeMissions = data.missions.filter((mission) => mission.status === "Active").length;
  return <>
    <section className="public-hero">
      <div className="public-hero-copy">
        <p className="eyebrow">EXTERNAL OPERATION SERVICE</p>
        <h1>One team.<br /><span>Every operation.</span></h1>
        <p>EOS is an established military roleplay and operations group built around teamwork, operator progression and coordinated missions.</p>
        <div className="public-hero-actions"><button className="button primary" onClick={() => setView("missions")}>EXPLORE OPERATIONS <span>↗</span></button><button className="public-text-link" onClick={() => setView("ranks")}>VIEW RANK STRUCTURE</button></div>
      </div>
      <div className="public-hero-aside">
        <div className="public-emblem"><span>EOS</span><small>OPERATIONAL<br />EXCELLENCE</small></div>
        <span className="public-vertical-label">ESTABLISHED · DISCIPLINED · UNITED</span>
      </div>
      <div className="hero-index">EOS / 01</div>
    </section>
    <div className="public-stats">
      <PublicStat label="OPERATORS" value={String(data.operators.length).padStart(2, "0")} caption="Registered personnel" />
      <PublicStat label="ACTIVE OPERATIONS" value={String(activeMissions).padStart(2, "0")} caption={`${data.missions.length} published mission records`} />
      <PublicStat label="POINTS EARNED" value={totalPoints.toLocaleString()} caption="Across the operator roster" />
      <button className="public-stat-link" onClick={() => setView("operators")}><span className="stat-label">OPERATOR STANDINGS</span><span className="stat-value">VIEW ↗</span><span className="stat-foot">Explore the public leaderboard</span></button>
    </div>
    {featured && <section className="public-featured">
      <div className="public-section-intro"><p className="eyebrow">FIELD OPERATIONS</p><h2>Mission spotlight</h2><p>Discover EOS deployments and operation briefings.</p><button className="text-button" onClick={() => setView("missions")}>ALL OPERATIONS ↗</button></div>
      <article className="card public-featured-card">
        <div className="mission-card-head"><span className={`status-tag ${featured.status.toLowerCase()}`}>{featured.status.toUpperCase()}</span><span className="mono muted">{dateLabel(featured.date)}</span></div>
        <h3>{featured.title}</h3><span className="public-location">{featured.location}</span><p>{featured.description}</p>
        <button className="public-text-link" onClick={() => setView("missions")}>READ MISSION BRIEFING ↗</button>
      </article>
    </section>}
    <section className="public-leaderboard">
      <div className="section-title"><div><p className="eyebrow">PERSONNEL</p><h2>Operator standings</h2></div><button className="text-button" onClick={() => setView("operators")}>FULL ROSTER ↗</button></div>
      <PublicLeaderboard operators={data.operators.slice(0, 5)} />
    </section>
    <section className="public-rank-callout"><span className="rank-code">01—09</span><div><p className="eyebrow">PROGRESSION FRAMEWORK</p><h2>Every rank is earned.</h2><p>EOS progression recognizes operational performance, with distinct approval requirements for senior appointments.</p></div><button className="button secondary" onClick={() => setView("ranks")}>EXPLORE RANKS ↗</button></section>
  </>;
}

function PublicStat({ label, value, caption }: { label: string; value: string; caption: string }) {
  return <div className="public-stat"><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong><span className="stat-foot">{caption}</span></div>;
}

function PublicMissionBoard({ missions }: { missions: PublicMission[] }) {
  return <>
    <PageHeading eyebrow="FIELD OPERATIONS" title="Mission archive" description="Published EOS deployments, briefings and objectives." />
    <div className="mission-list">
      {missions.map((mission) => <article className="card mission-card public-mission-card" key={mission.id}>
        <div className="mission-card-head"><span className={`status-tag ${mission.status.toLowerCase()}`}>{mission.status.toUpperCase()}</span><span className="mono muted">{dateLabel(mission.date)}</span></div>
        <h2>{mission.title}</h2><div className="mission-meta-line">{mission.location}</div><p>{mission.description}</p>
        {!!mission.objectives && <><div className="public-objective-heading">MISSION OBJECTIVES</div><div className="objective-list">{mission.objectives.split("\n").filter(Boolean).map((objective) => <span className="objective-tag" key={objective}>{objective}</span>)}</div></>}
      </article>)}
      {!missions.length && <div className="card empty-state">EOS mission briefings will appear here when published.</div>}
    </div>
  </>;
}

function PublicOperators({ operators }: { operators: PublicData["operators"] }) {
  return <>
    <PageHeading eyebrow="PERSONNEL" title="Operator standings" description="Public leaderboard by accumulated EOS mission points." />
    <section className="card table-card public-roster"><PublicLeaderboard operators={operators} showAll /></section>
    <div className="notice">Points represent recorded mission assessments. Individual assessment breakdowns and progression histories are restricted to command access.</div>
  </>;
}

function PublicLeaderboard({ operators, showAll = false }: { operators: PublicData["operators"]; showAll?: boolean }) {
  if (!operators.length) return <div className="empty-state">Operator standings will appear as EOS assessments are recorded.</div>;
  return <div className="table-scroll"><table><thead><tr><th>POSITION</th><th>OPERATOR</th><th>RANK</th><th>ACCUMULATED POINTS</th></tr></thead><tbody>
    {operators.map((operator, index) => <tr key={`${operator.name}-${index}`}><td className="mono public-position">{String(index + 1).padStart(2, "0")}</td><td><div className="operator-cell"><span className="avatar small-avatar">{initials(operator.name)}</span><strong>{operator.name}</strong></div></td><td><span className="rank-pill">{operator.rank}</span></td><td className="mono">{operator.points.toLocaleString()}</td></tr>)}
  </tbody></table></div>;
}

function LoreLibrary({ pages, isAdmin = false, mutate, refresh }: { pages: LorePage[]; isAdmin?: boolean; mutate?: (action: string, values: Record<string, unknown>, success: string) => Promise<void>; refresh?: () => Promise<void> }) {
  const [activeId, setActiveId] = useState<number | null>(pages[0]?.id ?? null);
  const [editing, setEditing] = useState<LorePage | null | false>(false);
  const [uploading, setUploading] = useState(false);
  const [attachmentMessage, setAttachmentMessage] = useState("");
  const activePage = pages.find((page) => page.id === activeId) ?? pages[0];
  const categories = [...new Set(pages.map((page) => page.category))];

  function beginCreate() { setEditing(null); }
  function beginEdit(page: LorePage) { setEditing(page); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mutate) return;
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const action = editing ? "update-lore-page" : "create-lore-page";
    await mutate(action, { ...values, ...(editing ? { id: editing.id } : {}) }, editing ? "Lore page updated." : "Lore page added.");
    setEditing(false);
  }
  async function addAttachments(pageId: number, event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    if (!files.length) return;
    setUploading(true);
    setAttachmentMessage("");
    try {
      for (const file of files) {
        const form = new FormData();
        form.set("pageId", String(pageId));
        form.set("file", file);
        const response = await fetch("/api/lore/attachments", { method: "POST", body: form });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not upload attachment.");
      }
      setAttachmentMessage(`${files.length} attachment${files.length === 1 ? "" : "s"} added.`);
      await refresh?.();
    } catch (reason) {
      setAttachmentMessage(reason instanceof Error ? reason.message : "Could not upload attachment.");
    } finally {
      setUploading(false);
      input.value = "";
    }
  }
  async function removeAttachment(attachment: LoreAttachment) {
    if (!window.confirm(`Remove “${attachment.name}” from this Lore page?`)) return;
    try {
      await requestJson("/api/lore/attachments", { method: "DELETE", body: JSON.stringify({ id: attachment.id }) });
      setAttachmentMessage("Attachment removed.");
      await refresh?.();
    } catch (reason) {
      setAttachmentMessage(reason instanceof Error ? reason.message : "Could not remove attachment.");
    }
  }

  return <section className="lore-library">
    <PageHeading eyebrow="EOS ARCHIVES" title="Lore library" description="Stories, histories and reference pages from the EOS world.">
      {isAdmin && <button className="button primary" onClick={beginCreate}>＋ NEW PAGE</button>}
    </PageHeading>
    {editing !== false && <form className="card lore-editor" onSubmit={save}>
      <div className="section-title"><h2>{editing ? "Edit page" : "Create a page"}</h2><button type="button" className="text-button" onClick={() => setEditing(false)}>CANCEL</button></div>
      <div className="form-grid">
        <div className="field"><label htmlFor="lore-title">PAGE TITLE</label><input id="lore-title" name="title" defaultValue={editing?.title ?? ""} maxLength={100} required /></div>
        <div className="field"><label htmlFor="lore-category">FOLDER / CATEGORY</label><input id="lore-category" name="category" defaultValue={editing?.category ?? "GENERAL"} maxLength={40} placeholder="GENERAL" /></div>
        <div className="field span-two"><label htmlFor="lore-summary">SHORT DESCRIPTION</label><input id="lore-summary" name="summary" defaultValue={editing?.summary ?? ""} maxLength={240} placeholder="A short note shown on the folder tab" /></div>
        <div className="field span-two"><label htmlFor="lore-content">PAGE CONTENT</label><textarea id="lore-content" name="content" rows={12} maxLength={12000} defaultValue={editing?.content ?? ""} required placeholder="Write the page. Separate paragraphs with a blank line." /></div>
      </div>
      <div className="lore-editor-actions"><button className="button primary">{editing ? "SAVE PAGE" : "ADD TO LIBRARY"}</button></div>
    </form>}
    {pages.length ? <>
      <div className="lore-folder-tabs" aria-label="Lore pages">
        {categories.map((category) => <div className="lore-folder" key={category}>
          <span className="lore-folder-label">{category}</span>
          {pages.filter((page) => page.category === category).map((page) => <button key={page.id} className={`lore-page-tab ${activePage?.id === page.id ? "selected" : ""}`} onClick={() => setActiveId(page.id)}>
            <span className="lore-page-mark">✦</span><span><strong>{page.title}</strong><small>{page.summary || "Open archive page"}</small></span><span className="lore-tab-arrow">↗</span>
          </button>)}
        </div>)}
      </div>
      {activePage && <article className="card lore-open-page" key={activePage.id}>
        <div className="lore-paper-top"><span>EOS ARCHIVE / {activePage.category}</span><span>PAGE {String(activePage.id).padStart(3, "0")}</span></div>
        <div className="lore-paper-content"><p className="eyebrow">{activePage.category}</p><h2>{activePage.title}</h2>{activePage.summary && <p className="lore-summary">{activePage.summary}</p>}<div className="lore-body">{activePage.content.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
          <section className="lore-attachments"><div className="section-title"><div><h3>Attached information</h3><p className="chart-caption">Images, videos and text files for this page.</p></div>{isAdmin && <label className={`button secondary lore-upload-button ${uploading ? "disabled" : ""}`}>{uploading ? "UPLOADING…" : "＋ ATTACH FILES"}<input type="file" accept="image/*,video/*,text/*" multiple disabled={uploading} onChange={(event) => void addAttachments(activePage.id, event)} /></label>}</div>
            {attachmentMessage && <p className="lore-attachment-message" role="status">{attachmentMessage}</p>}
            {activePage.attachments.length ? <div className="lore-attachment-list">{activePage.attachments.map((attachment) => <div className="lore-attachment" key={attachment.id}><span className="lore-attachment-icon">{attachment.mimeType.startsWith("image/") ? "▧" : attachment.mimeType.startsWith("video/") ? "▶" : "TXT"}</span><a href={`/api/lore/attachments/${attachment.id}`} download>{attachment.name}<small>{attachment.mimeType} · {formatFileSize(attachment.size)} · DOWNLOAD</small></a>{isAdmin && <button className="text-button lore-delete" onClick={() => void removeAttachment(attachment)}>REMOVE</button>}</div>)}</div> : <div className="empty-state compact">No attachments on this page yet.</div>}
          </section>
          <div className="lore-paper-footer"><span>LAST UPDATED {dateLabel(activePage.updatedAt)}</span>{isAdmin && <div><button className="text-button" onClick={() => beginEdit(activePage)}>EDIT PAGE</button><button className="text-button lore-delete" onClick={() => { if (window.confirm(`Delete “${activePage.title}”?`)) void mutate?.("delete-lore-page", { id: activePage.id }, "Lore page deleted."); }}>DELETE</button></div>}</div>
        </div>
      </article>}
    </> : <div className="lore-empty card"><div className="lore-empty-icon">▤</div><h2>The folder is waiting for its first page.</h2><p>{isAdmin ? "Start the archive with a history, character file, location or story." : "EOS archive pages will appear here when published."}</p>{isAdmin && <button className="button primary" onClick={beginCreate}>CREATE FIRST PAGE</button>}</div>}
  </section>;
}

function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Home() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [data, setData] = useState<PortalData | null>(null);
  const [publicData, setPublicData] = useState<PublicData | null>(null);
  const [view, setView] = useState<View>("overview");
  const [publicView, setPublicView] = useState<"overview" | "missions" | "operators" | "ranks" | "lore">("overview");
  const [loginOpen, setLoginOpen] = useState(false);
  const [modal, setModal] = useState<ModalKind>(null);
  const [selectedOperator, setSelectedOperator] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const publicResult = await requestJson("/api/public", { cache: "no-store" }) as PublicData;
      setPublicData(publicResult);
      const state = await requestJson("/api/auth") as AuthState;
      setAuth(state);
      if (state.user) {
        const portal = await requestJson("/api/data") as PortalData;
        setData(portal);
      } else {
        setData(null);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not load EOS.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function mutate(action: string, values: Record<string, unknown>, success: string) {
    setNotice("");
    try {
      await requestJson("/api/data", { method: "POST", body: JSON.stringify({ action, ...values }) });
      setModal(null);
      await refresh();
      setNotice(success);
      window.setTimeout(() => setNotice(""), 3200);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The request could not be completed.");
    }
  }

  async function logout() {
    await requestJson("/api/auth", { method: "POST", body: JSON.stringify({ action: "logout" }) });
    setData(null);
    setAuth({ needsSetup: false, user: null });
  }

  const isAdmin = data?.user.role === "admin";
  const isOwner = Boolean(data?.user.is_owner);
  const permissions = new Set(data?.user.permissions ?? []);
  const canManageLore = isAdmin && (isOwner || permissions.has("lore"));
  const canManageScores = isAdmin && (isOwner || permissions.has("scores"));
  const canManageMissions = isAdmin && (isOwner || permissions.has("missions"));
  const canManageOperators = isAdmin && (isOwner || permissions.has("operators"));
  const canManageRestricted = isAdmin && (isOwner || permissions.has("restricted"));
  const canManageRanks = isAdmin && (isOwner || permissions.has("ranks"));
  const operators = data?.users ?? [];
  const currentUser = data?.user;
  const visibleOperators = useMemo(() => operators.filter((operator) =>
    operator.name.toLowerCase().includes(search.toLowerCase()) ||
    (operator.username || "").toLowerCase().includes(search.toLowerCase())
  ), [operators, search]);

  if (loading) return <main className="loading-screen"><div className="loader" /><span>CONNECTING TO EOS</span></main>;
  if (!publicData) return <main className="loading-screen"><p className="error-message">{notice || "EOS public information could not be loaded."}</p></main>;
  if (!auth?.user || !data || !currentUser) return <>
    <PublicSite data={publicData} view={publicView} setView={setPublicView} needsSetup={Boolean(auth?.needsSetup)} openLogin={() => setLoginOpen(true)} />
    {loginOpen && <AuthScreen
      setup={Boolean(auth?.needsSetup)}
      onClose={() => setLoginOpen(false)}
      onSignedIn={() => { setLoginOpen(false); setLoading(true); void refresh(); }}
    />}
  </>;

  const totalPoints = operators.reduce((sum, user) => sum + user.points, 0);
  const activeMissions = data.missions.filter((mission) => mission.status === "Active").length;
  const menu: { id: View; label: string; group: string }[] = [
    { id: "overview", label: "Overview", group: "WORKSPACE" },
    { id: "missions", label: "Operations", group: "OPERATIONS" },
    { id: "lore", label: "Lore", group: "OPERATIONS" },
    { id: "operators", label: "Operators", group: "PEOPLE" },
    { id: "ranks", label: "Rank structure", group: "PEOPLE" },
    ...(canManageRestricted ? [{ id: "blacklist" as View, label: "Restricted list", group: "PEOPLE" }] : []),
  ];

  const discordUrl = process.env.NEXT_PUBLIC_DISCORD_URL;

  return <div className="app-shell">
    <aside className="sidebar">
      <Brand />
      {["WORKSPACE", "OPERATIONS", "PEOPLE"].map((group) => <div className="nav-group" key={group}>
        <div className="nav-label">{group}</div>
        <nav className="nav-list" aria-label={`${group.toLowerCase()} navigation`}>
          {menu.filter((item) => item.group === group).map((item) => <button key={item.id} className={`nav-item ${view === item.id ? "active" : ""}`} onClick={() => setView(item.id)}>
            <i>{icons[item.id]}</i><span>{item.label}</span>
          </button>)}
        </nav>
      </div>)}
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {menu.map((item) => <button key={item.id} className={`nav-item ${view === item.id ? "active" : ""}`} title={item.label} aria-label={item.label} onClick={() => setView(item.id)}><i>{icons[item.id]}</i></button>)}
        {isOwner && <button className={`nav-item ${view === "admin" ? "active" : ""}`} title="Administration" aria-label="Administration" onClick={() => setView("admin")}><i>{icons.admin}</i></button>}
        <button className="nav-item" title="Sign out" aria-label="Sign out" onClick={() => void logout()}><i>↪</i></button>
      </nav>
      {discordUrl && <a className="nav-item sidebar-discord" href={discordUrl} target="_blank" rel="noreferrer"><i>↗</i><span>Join Discord</span></a>}
      <div className="sidebar-bottom">
        {isOwner && <button className={`nav-item ${view === "admin" ? "active" : ""}`} onClick={() => setView("admin")}><i>{icons.admin}</i><span>Administration</span></button>}
        <div className="identity"><div className="avatar">{initials(currentUser.name)}</div><div className="identity-copy"><strong>{currentUser.name}</strong><small>{isOwner ? "OWNER ADMINISTRATOR" : isAdmin ? "DELEGATED ADMIN" : currentUser.rank_override || operators.find((user) => user.id === currentUser.id)?.rank || "ROA"}</small></div></div>
        <button className="nav-item signout" onClick={() => void logout()}><i>↪</i><span>Sign out</span></button>
      </div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="breadcrumb">EOS <span>/</span> <b>{view.toUpperCase()}</b></div><div className="topbar-right"><span className="live-indicator">SYSTEM ONLINE</span><span className="mono muted">{new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</span></div></header>
      {notice && <div className={`toast ${notice.toLowerCase().includes("could not") || notice.toLowerCase().includes("already") || notice.toLowerCase().includes("permission") ? "toast-error" : ""}`} role="status">{notice}</div>}
      <div className="page-content" key={view}>
        {view === "overview" && <Overview data={data} totalPoints={totalPoints} activeMissions={activeMissions} isAdmin={isAdmin} go={setView} />}
        {view === "missions" && <MissionBoard data={data} canManageMissions={canManageMissions} canManageScores={canManageScores} openModal={setModal} mutate={mutate} />}
        {view === "operators" && <OperatorPage data={data} canManageOperators={canManageOperators} canManageScores={canManageScores} canManageRanks={canManageRanks} search={search} setSearch={setSearch} visibleOperators={visibleOperators} selectedOperator={selectedOperator} setSelectedOperator={setSelectedOperator} openModal={setModal} mutate={mutate} />}
        {view === "ranks" && <RankPage ranks={data.ranks} />}
        {view === "lore" && <LoreLibrary pages={data.lore} isAdmin={canManageLore} mutate={mutate} refresh={refresh} />}
        {view === "blacklist" && canManageRestricted && <BlacklistPage records={data.blacklist} openModal={setModal} mutate={mutate} />}
        {view === "admin" && isOwner && <AdminPage data={data} mutate={mutate} />}
      </div>
    </main>
    {modal && <PortalModal kind={modal} data={data} close={() => setModal(null)} mutate={mutate} />}
  </div>;
}

function PageHeading({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children?: React.ReactNode }) {
  return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="subheading">{description}</p></div>{children}</div>;
}

function Stat({ label, value, foot }: { label: string; value: string | number; foot: React.ReactNode }) {
  return <div className="card stat-card"><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-foot">{foot}</div></div>;
}

function Overview({ data, totalPoints, activeMissions, isAdmin, go }: { data: PortalData; totalPoints: number; activeMissions: number; isAdmin: boolean; go: (view: View) => void }) {
  const nextMission = [...data.missions].sort((a, b) => a.date.localeCompare(b.date))[0];
  const leaderboard = [...data.users].sort((a, b) => b.points - a.points).slice(0, 5);
  return <>
    <PageHeading eyebrow="COMMAND OVERVIEW" title="Operations at a glance" description="Personnel readiness, current deployments and operator progression." />
    <div className="stats-grid">
      <Stat label="REGISTERED OPERATORS" value={String(data.users.length).padStart(2, "0")} foot={<><em>{isAdmin ? "Command access" : "Your operator account"}</em></>} />
      <Stat label="ACTIVE OPERATIONS" value={String(activeMissions).padStart(2, "0")} foot={<>{data.missions.length} total mission records</>} />
      <Stat label="POINTS AWARDED" value={totalPoints.toLocaleString()} foot={<>Across {data.assessments.length} visible assessments</>} />
      <Stat label="HIGH RANKS" value={String(data.highRankCount).padStart(2, "0")} foot={<>Leadership appointments & approvals</>} />
    </div>
    <div className="overview-grid">
      <section className="card featured-mission">
        <div className="section-title"><h2>Next operation</h2><button className="text-button" onClick={() => go("missions")}>MISSION BOARD ↗</button></div>
        {nextMission ? <><span className={`status-tag ${nextMission.status.toLowerCase()}`}>{nextMission.status.toUpperCase()}</span><h3>{nextMission.title}</h3><p>{nextMission.description}</p><div className="mission-facts"><div><small>AREA OF OPERATIONS</small>{nextMission.location}</div><div><small>DEPLOYMENT</small>{dateLabel(nextMission.date)}</div></div></> : <div className="empty-state">No operations scheduled.</div>}
      </section>
      <section className="card"><div className="section-title"><h2>Recent assessments</h2><button className="text-button" onClick={() => go("operators")}>PERSONNEL ↗</button></div>
        {data.assessments.slice(0, 5).map((item) => <div className="activity-row" key={item.id}><span className="activity-dot" /><div><strong>{data.users.find((user) => user.id === item.userId)?.name ?? "Operator"}</strong><p>{item.total}/40 · {item.mission}</p></div><time>{dateLabel(item.date)}</time></div>)}
        {!data.assessments.length && <div className="empty-state compact">Assessment activity will appear here.</div>}
      </section>
    </div>
    <section className="card table-card"><div className="section-title"><h2>Operator standings</h2><button className="text-button" onClick={() => go("operators")}>OPEN ROSTER ↗</button></div><RosterTable users={leaderboard} ranks={data.ranks} /></section>
  </>;
}

function RosterTable({ users, ranks }: { users: PortalUser[]; ranks: Rank[] }) {
  if (!users.length) return <div className="empty-state">No operators registered yet.</div>;
  return <div className="table-scroll"><table><thead><tr><th>OPERATOR</th><th>RANK</th><th>POINTS</th><th>PROGRESS TO NEXT RANK</th><th>ASSESSMENTS</th></tr></thead><tbody>
    {users.map((user) => {
      const position = ranks.findIndex((rank) => rank.code === user.rank);
      const current = ranks[position] || ranks[0];
      const next = ranks[position + 1];
      const progress = next ? Math.min(100, Math.max(0, (user.points - current.points) / (next.points - current.points) * 100)) : 100;
      return <tr key={user.id}><td><div className="operator-cell"><span className="avatar small-avatar">{initials(user.name)}</span><strong>{user.name}</strong></div></td><td><span className="rank-pill">{user.rank}</span></td><td className="mono">{user.points}</td><td>{next ? <><div className="progress-track"><span style={{ width: `${progress}%` }} /></div><small className="muted">{Math.max(0, next.points - user.points)} to {next.code}</small></> : <small className="muted">{user.rank === "LT" ? "Command appointment" : "LT selection required"}</small>}</td><td className="mono">{user.assessments}</td></tr>;
    })}
  </tbody></table></div>;
}

function MissionBoard({ data, canManageMissions, canManageScores, openModal, mutate }: { data: PortalData; canManageMissions: boolean; canManageScores: boolean; openModal: (kind: ModalKind) => void; mutate: (action: string, values: Record<string, unknown>, success: string) => Promise<void> }) {
  return <>
    <PageHeading eyebrow="FIELD OPERATIONS" title="Mission board" description="Plan, publish and review EOS deployments.">
      {canManageMissions && <button className="button primary" onClick={() => openModal("mission")}>＋ CREATE MISSION</button>}
    </PageHeading>
    <div className="mission-list">
      {data.missions.map((mission) => <article className="card mission-card" key={mission.id}>
        <div className="mission-card-head"><span className={`status-tag ${mission.status.toLowerCase()}`}>{mission.status.toUpperCase()}</span><span className="mono muted">{dateLabel(mission.date)}</span></div>
        <h2>{mission.title}</h2><div className="mission-meta-line">{mission.location} <span>·</span> COMMANDER {mission.commander}</div><p>{mission.description}</p>
        {!!mission.objectives && <div className="objective-list">{mission.objectives.split("\n").filter(Boolean).map((objective) => <span className="objective-tag" key={objective}>{objective}</span>)}</div>}
        {(canManageMissions || canManageScores) && <div className="mission-actions">
          {canManageScores && <button className="button secondary" onClick={() => openModal("assessment")}>ASSESS OPERATOR</button>}
          {canManageMissions && <><button className="button secondary" onClick={() => void mutate("update-mission-status", { id: mission.id, status: mission.status === "Planned" ? "Active" : mission.status === "Active" ? "Complete" : "Planned" }, `Mission set to ${mission.status === "Planned" ? "Active" : mission.status === "Active" ? "Complete" : "Planned"}.`)}>UPDATE STATUS</button>
          <button className="button danger" onClick={() => { if (window.confirm("Delete this mission and keep its assessment records?")) void mutate("delete-mission", { id: mission.id }, "Mission deleted."); }}>DELETE</button></>}
        </div>}
      </article>)}
      {!data.missions.length && <section className="card empty-state">No mission records.</section>}
    </div>
  </>;
}

function OperatorPage({ data, canManageOperators, canManageScores, canManageRanks, search, setSearch, visibleOperators, selectedOperator, setSelectedOperator, openModal, mutate }: {
  data: PortalData; canManageOperators: boolean; canManageScores: boolean; canManageRanks: boolean; search: string; setSearch: (value: string) => void; visibleOperators: PortalUser[];
  selectedOperator: number | null; setSelectedOperator: (value: number | null) => void; openModal: (kind: ModalKind) => void;
  mutate: (action: string, values: Record<string, unknown>, success: string) => Promise<void>;
}) {
  const highRank = ["LT", "OMW", "OWO"].includes(data.users.find((user) => user.id === data.user.id)?.rank ?? "");
  const canReview = canManageScores || canManageOperators || highRank;
  const focusUser = canReview ? visibleOperators.find((user) => user.id === selectedOperator) || visibleOperators[0] : data.users.find((user) => user.id === data.user.id);
  const history = focusUser ? data.assessments.filter((item) => item.userId === focusUser.id).slice().reverse() : [];
  const currentVotes = focusUser ? data.votes.filter((vote) => vote.operatorId === focusUser.id).length : 0;
  const alreadyVoted = focusUser ? data.votes.some((vote) => vote.operatorId === focusUser.id && vote.voterId === data.user.id) : false;
  return <>
    <PageHeading eyebrow="PERSONNEL MANAGEMENT" title="Operator roster" description="Mission scores build each operator’s recorded progression.">
      {canManageOperators && <button className="button primary" onClick={() => openModal("operator")}>＋ ADD OPERATOR</button>}
    </PageHeading>
    <div className="operator-layout">
      <section className="card roster-panel">
        <div className="section-title"><h2>Personnel records</h2><span className="mono muted">{data.users.length} OPERATORS</span></div>
        <input className="search-input" placeholder="Search operators…" value={search} onChange={(event) => setSearch(event.target.value)} />
        <div className="operator-list">
          {visibleOperators.map((user) => <button key={user.id} className={`operator-list-item ${focusUser?.id === user.id ? "selected" : ""}`} onClick={() => canReview && setSelectedOperator(user.id)} aria-disabled={!canReview}>
            <span className="avatar">{initials(user.name)}</span><span className="operator-list-copy"><strong>{user.name}</strong><small>{user.rank} · {user.points} PTS</small></span><span className="operator-chevron">›</span>
          </button>)}
          {!visibleOperators.length && <div className="empty-state compact">{search ? "No operators match your search." : "No operator accounts yet."}</div>}
        </div>
      </section>
      <section className="operator-detail">
        {focusUser ? <>
          <div className="card profile-card">
            <div className="profile-header"><div className="avatar profile-avatar">{initials(focusUser.name)}</div><div><p className="eyebrow">OPERATOR PROFILE</p><h2>{focusUser.name}</h2><span className="rank-pill">{focusUser.rank}</span></div></div>
            <div className="profile-metrics"><div><small>ACCUMULATED POINTS</small><strong>{focusUser.points}</strong></div><div><small>ASSESSMENTS</small><strong>{focusUser.assessments}</strong></div><div><small>RANK STATUS</small><strong>{focusUser.rank === "LT" ? "Appointed" : `${focusUser.rank} · ${data.ranks.find((rank) => rank.code === focusUser.rank)?.tier}`}</strong></div></div>
          </div>
          <div className="card chart-card"><div className="section-title"><div><h2>Progress over time</h2><p className="chart-caption">Cumulative score after each assessment</p></div><span className="chart-legend"><i /> POINTS</span></div><ProgressChart assessments={history} /></div>
          {(canManageScores || highRank && focusUser.id !== data.user.id) && <div className="admin-operator-tools">
            {focusUser.points >= 650 && focusUser.rank !== "OWO" && focusUser.rank !== "OMW" && focusUser.rank !== "LT" && <button className="button secondary" disabled={!highRank || alreadyVoted} onClick={() => void mutate("vote-owo", { userId: focusUser.id }, "High-rank vote recorded.")}>{alreadyVoted ? "YOUR OWO VOTE RECORDED" : `APPROVE OWO · ${currentVotes}/${data.highRankCount} VOTES`}</button>}
            {canManageRanks && <button className="button secondary" onClick={() => void mutate("set-lt", { userId: focusUser.id, appoint: focusUser.rank !== "LT" }, focusUser.rank === "LT" ? "LT appointment removed." : "Lieutenant appointment confirmed.")}>{focusUser.rank === "LT" ? "REMOVE LT APPOINTMENT" : "APPOINT LT"}</button>}
            {canManageOperators && <button className="button danger" onClick={() => { if (window.confirm(`Remove ${focusUser.name} and their assessment history?`)) void mutate("remove-operator", { id: focusUser.id }, "Operator account removed."); }}>REMOVE OPERATOR</button>}
          </div>}
          <section className="card assessment-panel"><div className="section-title"><h2>Assessment history</h2>{canManageScores && <button className="text-button" onClick={() => openModal("assessment")}>＋ RECORD ASSESSMENT</button>}</div><AssessmentTable rows={history.slice().reverse()} /></section>
        </> : <div className="card empty-state">Select an operator to view their record.</div>}
      </section>
    </div>
  </>;
}

function ProgressChart({ assessments }: { assessments: Assessment[] }) {
  if (!assessments.length) return <div className="chart-empty">Progress data will appear after the first assessment.</div>;
  const values = assessments.reduce<number[]>((list, item) => [...list, (list[list.length - 1] || 0) + item.total], []);
  const max = Math.max(40, ...values);
  const width = 640, height = 220, left = 42, right = 18, top = 14, bottom = 34;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const points = values.map((value, index) => `${left + (values.length === 1 ? plotWidth / 2 : index * plotWidth / (values.length - 1))},${top + plotHeight - value / max * plotHeight}`).join(" ");
  return <div className="chart-scroll"><svg className="progress-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Cumulative score progression chart">
    {[0, 0.5, 1].map((fraction) => <g key={fraction}><line x1={left} x2={width - right} y1={top + plotHeight * fraction} y2={top + plotHeight * fraction} className="chart-gridline" /><text x={left - 8} y={top + plotHeight * fraction + 4} textAnchor="end" className="chart-axis-label">{Math.round(max * (1 - fraction))}</text></g>)}
    <polyline points={points} className="chart-line" />
    {values.map((value, index) => {
      const x = left + (values.length === 1 ? plotWidth / 2 : index * plotWidth / (values.length - 1));
      const y = top + plotHeight - value / max * plotHeight;
      return <circle key={index} cx={x} cy={y} r="4" className="chart-point"><title>{`Assessment ${index + 1}: ${value} cumulative points`}</title></circle>;
    })}
    <text x={left} y={height - 5} className="chart-axis-label">ASSESSMENT 1</text><text x={width - right} y={height - 5} textAnchor="end" className="chart-axis-label">ASSESSMENT {values.length}</text>
  </svg></div>;
}

function AssessmentTable({ rows }: { rows: Assessment[] }) {
  if (!rows.length) return <div className="empty-state compact">No assessments recorded for this operator.</div>;
  return <div className="table-scroll"><table><thead><tr><th>MISSION</th><th>COMBAT</th><th>SUPPORT</th><th>COMMS</th><th>SWIMMING</th><th>TOTAL</th><th>DATE</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.mission}</td><td>{row.combat}</td><td>{row.support}</td><td>{row.communication}</td><td>{row.swimming}</td><td className="mono">{row.total}/40</td><td className="mono">{dateLabel(row.date)}</td></tr>)}</tbody></table></div>;
}

function RankPage({ ranks }: { ranks: Rank[] }) {
  const tierNames: Record<string, string> = { HR: "HIGH RANKS", MR: "MIDDLE RANKS", LR: "LOW RANKS" };
  return <>
    <PageHeading eyebrow="PROGRESSION FRAMEWORK" title="Rank structure" description="Thresholds and appointment rules established by EOS command." />
    {["HR", "MR", "LR"].map((tier) => <section key={tier}><div className="rank-tier">{tierNames[tier]} · {tier}</div><div className="rank-grid">{ranks.filter((rank) => rank.tier === tier).slice().reverse().map((rank) => <article key={rank.code} className="card rank-card"><span className="rank-code">{rank.code}</span><div className="rank-name">{rank.name}</div><div className="rank-points">{rank.code === "LT" ? "HANDPICKED APPOINTMENT" : rank.code === "OWO" ? "650 PTS · MAJORITY HR APPROVAL" : `${rank.points} POINTS`}</div></article>)}</div></section>)}
    <div className="notice"><strong>Promotion rules:</strong> LT is handpicked by the Assistant Director of External Operations and cannot be earned through points alone. OWO requires majority approval from current High Ranks. OMW requires 800 points. Other ranks follow the displayed thresholds.</div>
    <div className="card assessment-rules"><div className="section-title"><h2>Mission assessment · 40 points maximum</h2></div><div className="skill-grid">{[["10", "Combat", "Effectiveness and ability during engagements."], ["10", "Support", "Assistance and contribution to the squad."], ["10", "Communication", "Clarity, coordination and following instructions."], ["10", "Swimming", "Performance in water-based challenges."]].map(([value, name, detail]) => <div className="skill-card" key={name}><span className="rank-code">{value}<small>/10</small></span><strong>{name}</strong><p>{detail}</p></div>)}</div></div>
  </>;
}

function BlacklistPage({ records, openModal, mutate }: { records: BlacklistRecord[]; openModal: (kind: ModalKind) => void; mutate: (action: string, values: Record<string, unknown>, success: string) => Promise<void> }) {
  return <>
    <PageHeading eyebrow="RESTRICTED PERSONNEL" title="Blacklist" description="Private command records for membership and conduct decisions."><button className="button primary" onClick={() => openModal("blacklist")}>＋ ADD RECORD</button></PageHeading>
    <div className="notice">Blacklist records are visible only to administrator accounts. Keep entries factual, relevant and reviewed in accordance with EOS policy.</div>
    {records.map((record) => <article className="card blacklist-card" key={record.id}><div className="mission-card-head"><span className="status-tag restricted">RESTRICTED</span><span className="mono muted">ADDED {dateLabel(record.date)}{record.review ? ` · REVIEW ${dateLabel(record.review)}` : ""}</span></div><h2>{record.name}</h2><p>{record.reason}</p><button className="button danger" onClick={() => { if (window.confirm("Remove this blacklist record?")) void mutate("remove-blacklist", { id: record.id }, "Blacklist record removed."); }}>REMOVE RECORD</button></article>)}
    {!records.length && <div className="card empty-state">No blacklist records.</div>}
  </>;
}

function AdminPage({ data, mutate }: { data: PortalData; mutate: (action: string, values: Record<string, unknown>, success: string) => Promise<void> }) {
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await mutate("update-account", { username: form.get("username"), name: form.get("name"), password: form.get("password") }, "Command account updated.");
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update account.");
    }
  }
  return <>
    <PageHeading eyebrow="OWNER CONTROL" title="Administration" description="Manage your owner account and assign scoped access to other administrators." />
    <div className="admin-grid">
      <section className="card"><div className="section-title"><h2>Command account</h2><span className="rank-pill">ADMIN</span></div><form className="form-grid" onSubmit={submit}>
        <div className="field"><label htmlFor="admin-username">OWNER USERNAME · FIXED</label><input id="admin-username" name="username" defaultValue={data.user.username} minLength={3} maxLength={32} required readOnly /></div>
        <div className="field"><label htmlFor="admin-name">DISPLAY NAME</label><input id="admin-name" name="name" defaultValue={data.user.name} minLength={2} maxLength={60} required /></div>
        <div className="field span-two"><label htmlFor="admin-password">NEW PASSWORD · LEAVE EMPTY TO KEEP CURRENT</label><input id="admin-password" name="password" type="password" minLength={12} maxLength={200} autoComplete="new-password" /></div>
        {error && <p className="error-message span-two">{error}</p>}<button className="button primary span-two">SAVE ACCOUNT</button>
      </form></section>
      <section className="card"><div className="section-title"><h2>Access overview</h2></div><div className="admin-stat"><span>Operator accounts</span><strong>{data.users.length}</strong></div><div className="admin-stat"><span>Registered command account</span><strong>{data.user.username}</strong></div><div className="admin-stat"><span>High Ranks with portal access</span><strong>{data.highRankCount}</strong></div><p className="security-note">Use a unique password for every account. Login sessions are signed and stored in secure HTTP-only cookies; passwords are salted and hashed before storage.</p></section>
    </div>
    <section className="card table-card account-table"><div className="section-title"><h2>Operator accounts</h2><span className="mono muted">{data.users.length} OPERATORS + OWNER</span></div>
      <div className="table-scroll"><table><thead><tr><th>NAME</th><th>USERNAME</th><th>ACCESS</th><th>RANK</th><th>JOINED</th><th></th></tr></thead><tbody>
        <tr><td>{data.user.name}</td><td className="mono">{data.user.username}</td><td><span className="rank-pill">ADMIN</span></td><td className="muted">COMMAND</td><td>{dateLabel(data.user.created_at ?? "")}</td><td /></tr>
        {data.users.map((user) => <tr key={user.id}><td>{user.name}</td><td className="mono">{user.username}</td><td><span className="rank-pill">{user.role.toUpperCase()}</span></td><td className="mono">{user.rank}</td><td>{dateLabel(user.created_at)}</td><td><button className="button danger compact-button" onClick={() => { if (window.confirm(`Remove ${user.name} and their assessment history?`)) void mutate("remove-operator", { id: user.id }, "Operator account removed."); }}>REMOVE</button></td></tr>)}
      </tbody></table></div>
    </section>
    <AdminAccessManager data={data} mutate={mutate} />
  </>;
}

const adminPermissionOptions = [
  ["lore", "Lore pages", "Create, edit and remove Lore pages."],
  ["scores", "Scores", "Review assessments and record scores."],
  ["missions", "Missions", "Create missions and update or remove mission records."],
  ["operators", "Operators", "Create and remove operator accounts."],
  ["restricted", "Restricted records", "View and manage blacklist entries."],
  ["ranks", "Rank appointments", "Set or remove Lieutenant appointments."],
] as const;

function AdminAccessManager({ data, mutate }: { data: PortalData; mutate: (action: string, values: Record<string, unknown>, success: string) => Promise<void> }) {
  const [drafts, setDrafts] = useState<Record<number, string[]>>({});
  async function addAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    await mutate("add-admin", { username: form.get("username"), name: form.get("name"), password: form.get("password"), permissions: form.getAll("permissions") }, "Administrator account created.");
    formElement.reset();
  }
  function draftFor(admin: PortalData["adminAccounts"][number]) { return drafts[admin.id] ?? admin.permissions; }
  function toggle(admin: PortalData["adminAccounts"][number], permission: string) {
    const current = draftFor(admin);
    setDrafts({ ...drafts, [admin.id]: current.includes(permission) ? current.filter((item) => item !== permission) : [...current, permission] });
  }
  return <section className="card admin-access-manager">
    <div className="section-title"><div><h2>Delegated administrators</h2><p className="chart-caption">Only the owner account can create admins and change their permissions.</p></div><span className="rank-pill">OWNER ONLY</span></div>
    <form className="admin-create-form" onSubmit={addAdmin}>
      <h3>Create administrator</h3>
      <div className="form-grid"><div className="field"><label>DISPLAY NAME</label><input name="name" minLength={2} maxLength={60} required /></div><div className="field"><label>USERNAME</label><input name="username" minLength={3} maxLength={32} required autoComplete="off" /></div><div className="field span-two"><label>TEMPORARY PASSWORD</label><input name="password" type="password" minLength={12} maxLength={200} required autoComplete="new-password" /></div></div>
      <div className="admin-permission-grid">{adminPermissionOptions.map(([id, label, description]) => <label className="admin-permission-option" key={id}><input type="checkbox" name="permissions" value={id} /><span><strong>{label}</strong><small>{description}</small></span></label>)}</div>
      <button className="button primary">CREATE ADMIN ACCOUNT</button>
    </form>
    <div className="delegated-admin-list">{data.adminAccounts.map((admin) => <article className="delegated-admin" key={admin.id}>
      <div className="delegated-admin-heading"><div><h3>{admin.name}</h3><span className="mono muted">@{admin.username}</span></div><button className="button danger compact-button" onClick={() => { if (window.confirm(`Remove administrator ${admin.name}?`)) void mutate("remove-admin", { id: admin.id }, "Administrator account removed."); }}>REMOVE ADMIN</button></div>
      <div className="admin-permission-grid">{adminPermissionOptions.map(([id, label, description]) => <label className="admin-permission-option" key={id}><input type="checkbox" checked={draftFor(admin).includes(id)} onChange={() => toggle(admin, id)} /><span><strong>{label}</strong><small>{description}</small></span></label>)}</div>
      <div className="delegated-admin-actions"><span className="mono muted">{draftFor(admin).length} CAPABILITIES</span><button className="button secondary compact-button" disabled={draftFor(admin).join("|") === admin.permissions.join("|")} onClick={() => void mutate("update-admin-permissions", { id: admin.id, permissions: draftFor(admin) }, `Permissions updated for ${admin.name}.`)}>SAVE PERMISSIONS</button></div>
    </article>)}{!data.adminAccounts.length && <div className="empty-state compact">No delegated administrators yet.</div>}</div>
  </section>;
}

function PortalModal({ kind, data, close, mutate }: { kind: Exclude<ModalKind, null>; data: PortalData; close: () => void; mutate: (action: string, values: Record<string, unknown>, success: string) => Promise<void> }) {
  const today = new Date().toISOString().slice(0, 10);
  const title = { mission: "Publish an operation", operator: "Register an operator", assessment: "Record mission assessment", blacklist: "Add restricted record" }[kind];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (kind === "mission") await mutate("create-mission", values, "Mission published.");
    if (kind === "operator") await mutate("add-operator", values, "Operator account created.");
    if (kind === "assessment") await mutate("assess", values, "Assessment recorded.");
    if (kind === "blacklist") await mutate("add-blacklist", values, "Blacklist record added.");
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <form className="modal-panel" onSubmit={submit}>
      <div className="modal-heading"><h2>{title}</h2><button type="button" className="close-button" aria-label="Close dialog" onClick={close}>×</button></div>
      {kind === "mission" && <div className="form-grid">
        <div className="field span-two"><label>MISSION TITLE</label><input name="title" required maxLength={100} /></div><div className="field"><label>LOCATION</label><input name="location" required maxLength={100} /></div><div className="field"><label>DEPLOYMENT DATE</label><input type="date" name="date" required defaultValue={today} /></div><div className="field"><label>MISSION COMMANDER</label><input name="commander" required maxLength={80} defaultValue="EOS Command" /></div><div className="field"><label>STATUS</label><select name="status"><option>Planned</option><option>Active</option><option>Complete</option></select></div><div className="field span-two"><label>BRIEFING</label><textarea name="description" rows={4} required maxLength={2000} /></div><div className="field span-two"><label>OBJECTIVES · ONE PER LINE</label><textarea name="objectives" rows={3} maxLength={2000} /></div>
      </div>}
      {kind === "operator" && <div className="form-grid">
        <div className="field"><label>DISPLAY NAME</label><input name="name" required minLength={2} maxLength={60} /></div><div className="field"><label>USERNAME</label><input name="username" required minLength={3} maxLength={32} autoComplete="off" /></div><div className="field span-two"><label>TEMPORARY PASSWORD</label><input name="password" type="password" required minLength={12} maxLength={200} autoComplete="new-password" /><small className="field-hint">Share temporary credentials with the operator privately.</small></div>
      </div>}
      {kind === "assessment" && <div className="form-grid">
        <div className="field span-two"><label>OPERATOR</label><select name="userId" required>{data.users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select></div>
        <div className="field span-two"><label>MISSION</label><select name="mission" required onChange={(event) => { const selected = event.target.selectedOptions[0]; const hidden = document.getElementById("mission-id") as HTMLInputElement | null; if (hidden) hidden.value = selected.dataset.id || ""; }}><option value="">Select an operation</option>{data.missions.map((mission) => <option key={mission.id} value={mission.title} data-id={mission.id}>{mission.title}</option>)}<option value="Other mission">Other mission</option></select><input id="mission-id" type="hidden" name="missionId" /></div>
        {(["combat", "support", "communication", "swimming"] as const).map((key) => <div className="field" key={key}><label>{key.toUpperCase()} · 0–10</label><input name={key} type="number" min="0" max="10" defaultValue="0" required /></div>)}
        <div className="field span-two"><label>ASSESSMENT DATE</label><input type="date" name="date" defaultValue={today} required /></div>
      </div>}
      {kind === "blacklist" && <div className="form-grid">
        <div className="field span-two"><label>NAME / KNOWN ALIAS</label><input name="name" required maxLength={100} /></div><div className="field span-two"><label>REASON AND RELEVANT DETAILS</label><textarea name="reason" rows={4} required maxLength={2000} /></div><div className="field"><label>RECORD DATE</label><input type="date" name="date" required defaultValue={today} /></div><div className="field"><label>REVIEW DATE · OPTIONAL</label><input type="date" name="review" /></div>
      </div>}
      <div className="modal-actions"><button type="button" className="button secondary" onClick={close}>CANCEL</button><button className="button primary">{kind === "mission" ? "PUBLISH MISSION" : kind === "assessment" ? "SAVE ASSESSMENT" : kind === "operator" ? "CREATE ACCOUNT" : "ADD RECORD"}</button></div>
    </form>
  </div>;
}
