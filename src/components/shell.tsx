"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, Building2, ClipboardList, Clock, LayoutDashboard, Library, LineChart, LogOut, PanelLeft, Search, Settings, Shield, Sun, Upload, Users } from "lucide-react";
import type { SessionUser } from "@/lib/types";
import { canSelectAllCompanies, companyTheme } from "@/lib/company-scope";
import { ROLE_LABEL } from "@/lib/labels";
import { DESK_LABEL, type FieldLang } from "@/lib/i18n";
import { phrase } from "@/lib/desk-copy";
import { BrandLogo, PageTransition, ThemeToggle } from "@/components/chrome";
import { AlertBell } from "@/components/alert-bell";
import { showToast } from "@/components/toast";

const DOTS = ["#f0ad4e", "#5bc0de", "#5cb85c", "#d9534f", "#9b59b6", "#3498db", "#e67e22", "#1abc9c"];

const MASTERS = [
  ["products", "Products"],
  ["brands", "Brands"],
  ["categories", "Categories"],
  ["customers", "Customers / Beneficiaries"],
  ["engineers", "Engineers / Service Centres"],
  ["schemes", "Schemes / Govt Portals"],
  ["issues", "Fault Category"],
  ["solutions", "Resolution Code"],
  ["holds", "Hold Status"],
] as const;

const REPORT_LINKS = [
  ["/reports/employee-work", "Employee Work Summary"],
  ["/reports/complaint-summary", "Complaint Summary"],
  ["/reports/msedcl", "MSEDCL Complaint Details"],
  ["/reports/hareda", "HAREDA Complaint Details"],
  ["/reports/meda", "MEDA Complaint Details"],
  ["/reports/technician", "Technician Wise Call Details"],
  ["/reports/category", "Category Wise Call Details"],
  ["/reports/nature", "Nature of Complaint Wise Call Details"],
  ["/reports/problem", "Actual Problem of Complaint Wise Call Details"],
  ["/reports/product", "Product Wise Call Details"],
  ["/reports/ageing", "Daily ageing"],
  ["/reports/portal-penalty", "Portal Penalty & SLA Monitor"],
  ["/reports/portal-reconciliation", "Portal Reconciliation"],
  ["/reports/daily", "Daily summary"],
  ["/counters/state", "State Ticket Count"],
  ["/counters/brand", "Brand Ticket Count"],
  ["/counters/district", "District Ticket Count"],
] as const;

const GROUPS = [
  { label: "Desk", items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }] },
  { label: "Service", items: [
    { href: "/complaints/book", label: "Book Complaint", icon: ClipboardList },
    { href: "/complaints", label: "Complaint List", icon: ClipboardList },
    { href: "/complaints?advanced=1", label: "Search Complaint New", icon: ClipboardList },
    { href: "/complaints?status=OPEN", label: "Open Complaint", icon: ClipboardList },
    { href: "/complaints?status=ASSIGNED", label: "Assigned Complaint", icon: ClipboardList },
    { href: "/complaints?reassigned=1", label: "Re-Assigned Complaint", icon: ClipboardList },
    { href: "/complaints?status=PENDING", label: "Pending Complaints", icon: ClipboardList },
    { href: "/complaints?status=CLOSED", label: "Closed Complaint", icon: ClipboardList },
    { href: "/complaints?status=HAPPY_CALLING", label: "Happy Calling Done", icon: ClipboardList },
    { href: "/complaints?status=CANCELLED", label: "Cancelled Complaint", icon: ClipboardList },
    { href: "/complaints?archived=only", label: "Archived", icon: ClipboardList },
    { href: "/complaints?status=CLOSED_UNVERIFIED", label: "Closed unverified", icon: ClipboardList },
    { href: "/complaints?status=PENDING_CLOSURE", label: "Pending closure approval", icon: ClipboardList },
    { href: "/assign", label: "Assignments", icon: ClipboardList },
    { href: "/customers", label: "Customers", icon: Users },
    { href: "/expenses", label: "Expenses", icon: ClipboardList },
    { href: "/leave", label: "Leave", icon: Clock },
    { href: "/contracts", label: "AMC", icon: ClipboardList },
  ] },
  { label: "Masters", items: [{ href: "/masters", label: "Masters", icon: Library }] },
  { label: "Reports", items: [
    { href: "/reports", label: "Reports", icon: BarChart3 },
    { href: "/performance", label: "Technician score", icon: BarChart3 },
    { href: "/reports/daily", label: "Daily summary", icon: LineChart },
    { href: "/assist", label: "Suggestions", icon: LineChart },
  ] },
  { label: "Admin", items: [
    { href: "/security", label: "Security", icon: Shield },
    { href: "/health", label: "Data health", icon: Shield },
    { href: "/engineers", label: "Signatures", icon: Users },
    { href: "/import", label: "Import", icon: Upload },
    { href: "/settings", label: "Settings", icon: Settings },
    { href: "/connect", label: "Power BI", icon: BarChart3 },
  ] },
];

const CRUMB: Record<string, string> = {
  complaints: "Complaints", assign: "Assign Queue", book: "Book", counters: "Counters", masters: "Masters", reports: "Reports", analytics: "Analytics",
  security: "Security", import: "Import", settings: "Settings", profile: "Profile",
  exports: "Exports", customers: "Customers", assets: "Asset", whatsapp: "WhatsApp", scorecards: "Technician score", daily: "Daily summary", field: "Technician", assist: "Suggestions", performance: "Technician score", feedback: "Ratings", connect: "Power BI",
};

export function Shell({ user, scope, version, children }: { user: SessionUser; scope: string; version: number; children: React.ReactNode }) {
  const path = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [q, setQ] = useState("");
  const [pendingRefresh, setPendingRefresh] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [menus, setMenus] = useState<Record<string, boolean>>({ Masters: false, Complaint: true, Reports: false, Security: false });
  const [hits, setHits] = useState<{ complaints: { id: string; ticketNo: string; customerName: string; status: string }[]; customers: { id: string; name: string; phone: string }[]; engineers: { id: string; name: string }[] }>({ complaints: [], customers: [], engineers: [] });
  const [today, setToday] = useState("");
  const theme = companyTheme(scope, user.companies);
  const logo = theme === "solar" ? "SOLAR" : "PUMPS";
  const companies = [...user.companies].sort((a, b) => (a.code === "PUMPS" ? 0 : 1) - (b.code === "PUMPS" ? 0 : 1));
  const showSwitcher = canSelectAllCompanies(user) && user.companies.length > 1;

  const groups = GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (item.href === "/security" || item.href === "/import" || item.href === "/settings" || item.href === "/connect") return user.caps.security;
      if (item.href === "/reports") return user.caps.report;
      if (item.href === "/assist") return process.env.NEXT_PUBLIC_AI === "1" && user.caps.analytics;
      if (item.href === "/performance" || item.href === "/reports/daily") return user.caps.analytics;
      if (item.href === "/masters") return user.caps.masterView;
      if (item.href === "/assign") return user.caps.assign;
      if (item.href === "/complaints/book") return user.caps.book;
      if (item.href === "/expenses" || item.href === "/contracts" || item.href === "/leave") return false;
      if (item.href === "/engineers") return user.role !== "CALL_CENTRE" && user.role !== "OEM_PARTNER";
      if (item.href === "/health") return user.caps.security;
      return true;
    }),
  })).filter((group) => group.items.length);

  useEffect(() => {
    setCollapsed(false);
    const saved = window.localStorage.getItem("oswal-lang");
    if (saved === "hi" || saved === "en") {
      setLang(saved);
      document.cookie = `oswal_lang=${saved}; path=/; max-age=31536000`;
    }
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const handle = setTimeout(async () => {
      const response = await fetch(`/api/desk/search?q=${encodeURIComponent(q)}`);
      if (response.ok) setHits(await response.json());
      else showToast("Search failed");
    }, 160);
    return () => clearTimeout(handle);
  }, [q]);

  useEffect(() => {
    setToday(new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" }));
  }, []);

  useEffect(() => {
    setPendingRefresh(false);
  }, [version]);

  useEffect(() => {
    setPendingHref(null);
  }, [path]);

  useEffect(() => {
    if (path.startsWith("/complaints/book")) return;
    let timer = 0;
    let stopped = false;

    async function check() {
      if (stopped || document.hidden) return;
      const active = document.activeElement?.tagName;
      if (active && ["INPUT", "TEXTAREA", "SELECT"].includes(active)) return;
      try {
        const response = await fetch("/api/desk/live", { cache: "no-store" });
        if (!response.ok) return;
        const body = await response.json() as { version?: number };
        if (body.version !== version) setPendingRefresh(true);
      } catch {
        /* the next check tries again */
      }
    }

    function start() {
      window.clearInterval(timer);
      if (document.hidden) return;
      timer = window.setInterval(() => { void check(); }, 60_000);
    }

    function onVisibility() {
      if (document.hidden) {
        window.clearInterval(timer);
        return;
      }
      void check();
      start();
    }

    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [path, version]);

  async function choose(companyId: string) {
    const response = await fetch("/api/company", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId }) });
    if (!response.ok) {
      showToast("Could not change company view");
      return;
    }
    router.refresh();
  }

  function CompanySwitcher({ compact = false }: { compact?: boolean }) {
    if (!showSwitcher) {
      const only = user.companies[0];
      return (
        <span className={`company-pill static ${theme}`} aria-label="Company">
          {theme === "solar" ? <Sun size={14} /> : <Building2 size={14} />}
          {only?.shortName || only?.name || "Company"}
        </span>
      );
    }
    return (
      <div className={`company-switcher ${compact ? "compact" : ""}`} role="group" aria-label="Company view">
        <button type="button" className={scope === "all" ? "active all" : ""} aria-pressed={scope === "all"} onClick={() => choose("all")}>
          All Companies
        </button>
        {companies.map((company) => {
          const solar = company.code === "SOLAR";
          const active = scope === company.id;
          return (
            <button
              key={company.id}
              type="button"
              className={active ? `active ${solar ? "solar" : "pumps"}` : ""}
              aria-pressed={active}
              onClick={() => choose(company.id)}
            >
              {solar ? <Sun size={14} /> : <Building2 size={14} />}
              {company.shortName || company.name}
            </button>
          );
        })}
      </div>
    );
  }

  const trail = [{ href: "/", label: "Desk" }];
  let built = "";
  for (const part of path.split("/").filter(Boolean)) {
    built += `/${part}`;
    trail.push({ href: built, label: CRUMB[part] ?? decodeURIComponent(part) });
  }

  return (
    <div className={`app ${collapsed ? "collapsed" : ""} ${navOpen ? "nav-open" : ""}`} data-company-theme={theme}>
      <header className="topband">
        <div className="topband-row">
          <button type="button" className="icon-btn sl-burger" aria-label="Menu" onClick={() => setNavOpen((value) => !value)}><PanelLeft size={18} /></button>
          <Link href="/" className="sl-header-logo" aria-label="Oswal"><BrandLogo company={logo} /></Link>
          <input
            className="global-search"
            aria-label="Global search"
            placeholder="Search ticket, phone, serial, or customer  ⌘K"
            value={q}
            onChange={(event) => { setQ(event.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && hits.complaints[0]) {
                event.preventDefault();
                window.location.href = `/complaints/${hits.complaints[0].ticketNo}`;
              }
            }}
          />
          {user.caps.book && <Link className="btn" href="/complaints/book">+ Book Complaint</Link>}
          <span className="ist-badge">{today ? `${today} IST` : "IST"}</span>
          <CompanySwitcher />
          {(user.role === "ADMIN" || user.role === "STATE_HEAD") && <AlertBell />}
          <details className="user-menu sl-user">
            <summary className="profile-chip" aria-label="Account">{user.name}</summary>
            <div className="user-pop">
              <div style={{ padding: 8 }}>{user.name}<div className="muted">{ROLE_LABEL[user.role]}</div>{user.email}</div>
              <CompanySwitcher compact />
              <button type="button" onClick={() => setOpen(true)}>Search</button>
              {(user.role === "ADMIN" || user.role === "STATE_HEAD") && <span className="sl-menu-alert"><AlertBell /></span>}
              <ThemeToggle />
              <button type="button" onClick={() => {
                const next = lang === "hi" ? "en" : "hi";
                setLang(next);
                window.localStorage.setItem("oswal-lang", next);
                document.cookie = `oswal_lang=${next}; path=/; max-age=31536000`;
                document.documentElement.lang = next;
              }}>{lang === "hi" ? "English" : "हिंदी"}</button>
              <Link href="/profile">{DESK_LABEL[lang].Profile}</Link>
              <Link href="/exports">{DESK_LABEL[lang].Exports}</Link>
              <Link href="/field">{DESK_LABEL[lang]["Technician app"]}</Link>
              <button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }}><LogOut size={14} /> {DESK_LABEL[lang]["Sign out"]}</button>
            </div>
          </details>
        </div>
        {pendingRefresh && !path.startsWith("/complaints/book") && (
          <button type="button" className="update-notice" onClick={() => router.refresh()}>{phrase(lang, "New updates – tap to refresh")}</button>
        )}
      </header>
      <div className="workspace">
        <aside className="sidebar">
          <p className="side-section">OVERVIEW</p>
          <Link href="/" className={`side-link ${path === "/" ? "active" : ""}`} onClick={() => setNavOpen(false)}><LayoutDashboard size={16} /><span>Dashboard</span></Link>
          <p className="side-section">SERVICE DESK</p>
          <Link href="/complaints" className={`side-link ${path === "/complaints" || path.startsWith("/complaints/") && !path.startsWith("/complaints/book") ? "active" : ""}`} onClick={() => setNavOpen(false)}><ClipboardList size={16} /><span>Complaints</span></Link>
          {user.caps.assign && <Link href="/assign" className={`side-link ${path.startsWith("/assign") ? "active" : ""}`} onClick={() => setNavOpen(false)}><ClipboardList size={16} /><span>Assign Queue</span></Link>}
          {user.caps.book && <Link href="/complaints/book" className={`side-link ${path.startsWith("/complaints/book") ? "active" : ""}`} onClick={() => setNavOpen(false)}><ClipboardList size={16} /><span>Book Complaint</span></Link>}
          {user.caps.happy && <Link href="/happy-calling" className={`side-link ${path.startsWith("/happy-calling") ? "active" : ""}`} onClick={() => setNavOpen(false)}><ClipboardList size={16} /><span>Happy Calling</span></Link>}
          <Link href="/customers" className={`side-link ${path.startsWith("/customers") ? "active" : ""}`} onClick={() => setNavOpen(false)}><Users size={16} /><span>Customers</span></Link>
          {user.role !== "CALL_CENTRE" && user.role !== "OEM_PARTNER" && <Link href="/engineers" className={`side-link ${path.startsWith("/engineers") ? "active" : ""}`} onClick={() => setNavOpen(false)}><Users size={16} /><span>Engineers</span></Link>}
          {user.caps.report && (
            <>
              <p className="side-section">GOVT &amp; LEGAL</p>
              <Link href="/reports/portal-penalty" className={`side-link ${path.startsWith("/reports/portal-penalty") ? "active" : ""}`} onClick={() => setNavOpen(false)}><BarChart3 size={16} /><span>Penalty &amp; SLA</span></Link>
              <Link href="/reports/portal-reconciliation" className={`side-link ${path.startsWith("/reports/portal-reconciliation") ? "active" : ""}`} onClick={() => setNavOpen(false)}><BarChart3 size={16} /><span>Portal Reconciliation</span></Link>
              <Link href="/reports" className={`side-link ${path === "/reports" || (path.startsWith("/reports/") && !path.startsWith("/reports/portal-")) || path.startsWith("/counters") ? "active" : ""}`} onClick={() => setNavOpen(false)}><BarChart3 size={16} /><span>Reports</span></Link>
            </>
          )}
          {user.caps.masterView && (
            <div className="sl-nav">
              <p className="side-section">MASTERS</p>
              <button type="button" className={`side-link sl-parent ${path.startsWith("/masters") ? "active" : ""}`} onClick={() => setMenus((current) => ({ ...current, Masters: !current.Masters }))}>
                <Library size={16} /><span>Masters</span><i>{menus.Masters ? "‹" : "›"}</i>
              </button>
              {menus.Masters && MASTERS.map(([key, label]) => (
                <Link key={key} href={`/masters/${key}`} className={`side-sub ${path === `/masters/${key}` ? "active" : ""}`} onClick={() => setNavOpen(false)}>{label}</Link>
              ))}
            </div>
          )}
          {user.caps.settings && (
            <>
              <p className="side-section">CONFIGURATION</p>
              <Link href="/settings" className={`side-link ${path === "/settings" ? "active" : ""}`} onClick={() => setNavOpen(false)}><Settings size={16} /><span>Settings</span></Link>
              <Link href="/settings/integrations" className={`side-link ${path.startsWith("/settings/integrations") ? "active" : ""}`} onClick={() => setNavOpen(false)}><Settings size={16} /><span>Integrations</span></Link>
            </>
          )}
          <p className="sl-version">Version : 2.1</p>
        </aside>
        <main className="main">
          <nav className="crumbs" aria-label="Breadcrumb">
            {trail.map((item, index) => (
              <span key={item.href}>
                {index > 0 && " / "}
                {index === trail.length - 1 ? (DESK_LABEL[lang][item.label] ?? item.label) : <Link href={item.href}>{DESK_LABEL[lang][item.label] ?? item.label}</Link>}
              </span>
            ))}
          </nav>
          <PageTransition path={path}>{children}</PageTransition>
          <p className="sl-footer">© Oswal Pumps Ltd. All rights reserved.</p>
        </main>
      </div>
      {open && (
        <div className="palette" onClick={() => setOpen(false)}>
          <form onClick={(event) => event.stopPropagation()} onSubmit={(event) => {
            event.preventDefault();
            if (hits.complaints[0]) window.location.href = `/complaints/${hits.complaints[0].ticketNo}`;
          }}>
            <input autoFocus aria-label="Search" placeholder="Search ticket, phone, serial, or customer" value={q} onChange={(event) => setQ(event.target.value)} />
            <div>
              {hits.complaints.map((row) => <Link className="hit" key={row.id} href={`/complaints/${row.ticketNo}`} onClick={() => setOpen(false)}><b className="mono">{row.ticketNo}</b> · {row.customerName} · {row.status}</Link>)}
              {hits.customers.map((row) => <Link className="hit" key={row.id} href={`/customers/${row.id}`} onClick={() => setOpen(false)}>{row.name} · {row.phone}</Link>)}
              {hits.engineers.map((row) => <Link className="hit" key={row.id} href={`/complaints?engineerId=${row.id}`} onClick={() => setOpen(false)}>{row.name}</Link>)}
              {q.trim().length >= 2 && !hits.complaints.length && !hits.customers.length && !hits.engineers.length && <p className="muted">No matches yet.</p>}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
