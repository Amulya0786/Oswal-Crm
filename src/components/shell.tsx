"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, ClipboardList, Clock, LayoutDashboard, Library, LineChart, LogOut, PanelLeft, Search, Settings, Shield, Upload, Users } from "lucide-react";
import type { SessionUser } from "@/lib/types";
import { ROLE_LABEL } from "@/lib/labels";
import { DESK_LABEL, type FieldLang } from "@/lib/i18n";
import { phrase } from "@/lib/desk-copy";
import { BrandLogo, PageTransition, ThemeToggle } from "@/components/chrome";
import { AlertBell } from "@/components/alert-bell";
import { showToast } from "@/components/toast";

const DOTS = ["#f0ad4e", "#5bc0de", "#5cb85c", "#d9534f", "#9b59b6", "#3498db", "#e67e22", "#1abc9c"];

const MASTERS = [
  ["pincodes", "Pincode"],
  ["categories", "Category"],
  ["hsn", "HSN Code"],
  ["products", "Products"],
  ["customers", "Customer"],
  ["engineers", "Engineer/Service Center"],
  ["brands", "OEM/Brand"],
  ["issues", "Complaint Issue"],
  ["sources", "Complaint Source"],
  ["holds", "Complaint Hold Status"],
  ["heads", "Pump Head"],
  ["capacities", "HP/Capacity"],
  ["checklist", "Check List"],
  ["problems", "Actual Problem"],
  ["solutions", "Actual Solution"],
  ["beneficiaries", "Upload Beneficiary Data"],
  ["states", "States"],
  ["districts", "City / district"],
  ["areas", "Area / block"],
  ["schemes", "Scheme"],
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
  ["/reports/customer-product", "Customer Product Summary"],
  ["/reports/past-service", "Equipment Past Service"],
  ["/reports/ageing", "Daily ageing"],
  ["/reports/portal-penalty", "Portal Penalty & SLA Monitor"],
  ["/reports/portal-reconciliation", "Portal Reconciliation"],
  ["/reports/daily", "Daily summary"],
  ["/counters/state", "State Ticket Count"],
  ["/counters/brand", "Brand Ticket Count"],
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
    { href: "/assign", label: "To assign", icon: ClipboardList },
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
  complaints: "Complaints", book: "Book", counters: "Counters", masters: "Masters", reports: "Reports", analytics: "Analytics",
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
  const current = user.companies.find((company) => company.id === scope);
  const logo = current?.code === "SOLAR" ? "SOLAR" : "PUMPS";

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
    setCollapsed(window.localStorage.getItem("oswal-sidebar") === "collapsed");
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
    await fetch("/api/company", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId }) });
    router.refresh();
  }

  const trail = [{ href: "/", label: "Desk" }];
  let built = "";
  for (const part of path.split("/").filter(Boolean)) {
    built += `/${part}`;
    trail.push({ href: built, label: CRUMB[part] ?? decodeURIComponent(part) });
  }

  return (
    <div className={`app ${collapsed ? "collapsed" : ""} ${navOpen ? "nav-open" : ""}`}>
      <header className="topband">
        <div className="topband-row">
          <button type="button" className="icon-btn sl-burger" aria-label="Menu" onClick={() => {
            if (window.matchMedia("(max-width: 900px)").matches) { setNavOpen((value) => !value); return; }
            const next = !collapsed;
            setCollapsed(next);
            window.localStorage.setItem("oswal-sidebar", next ? "collapsed" : "open");
          }}><PanelLeft size={18} /></button>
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
          <div className="switcher" aria-label="Company">
            {user.companies.map((company) => (
              <button key={company.id} className={scope === company.id ? "active" : ""} onClick={() => choose(company.id)}>
                <i style={{ background: company.accent }} />{company.shortName.replace("Oswal ", "")}
              </button>
            ))}
            {user.caps.allCompanies && <button className={scope === "all" ? "active" : ""} onClick={() => choose("all")}>All</button>}
          </div>
          {(user.role === "ADMIN" || user.role === "STATE_HEAD") && <AlertBell />}
          <details className="user-menu sl-user">
            <summary className="profile-chip" aria-label="Account">{user.name}</summary>
            <div className="user-pop">
              <div style={{ padding: 8 }}>{user.name}<div className="muted">{ROLE_LABEL[user.role]}</div>{user.email}</div>
              <div className="switcher" aria-label="Company">
                {user.companies.map((company) => (
                  <button key={company.id} className={scope === company.id ? "active" : ""} onClick={() => choose(company.id)}>
                    <i style={{ background: company.accent }} />{company.shortName.replace("Oswal ", "")}
                  </button>
                ))}
                {user.caps.allCompanies && <button className={scope === "all" ? "active" : ""} onClick={() => choose("all")}>All</button>}
              </div>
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
          <Link href="/" className={`side-link ${path === "/" ? "active" : ""}`}><LayoutDashboard size={16} /><span>Dashboard</span></Link>
          <p className="side-section">SERVICE DESK</p>
          {user.caps.masterView && (
            <div className="sl-nav">
              <button type="button" className={`side-link sl-parent ${path.startsWith("/masters") ? "active" : ""}`} onClick={() => setMenus((current) => ({ ...current, Masters: !current.Masters }))}>
                <Library size={16} /><span>Masters</span><i>{menus.Masters ? "‹" : "›"}</i>
              </button>
              {menus.Masters && MASTERS.map(([key, label], index) => (
                <Link key={key} href={`/masters/${key}`} className={`side-sub ${path === `/masters/${key}` ? "active" : ""}`} onClick={() => setNavOpen(false)}>
                  <i style={{ background: DOTS[index % DOTS.length] }} />{label}
                </Link>
              ))}
            </div>
          )}
          <div className="sl-nav">
            <button type="button" className={`side-link sl-parent ${path.startsWith("/complaints") || path.startsWith("/assign") || path.startsWith("/customers") ? "active" : ""}`} onClick={() => setMenus((current) => ({ ...current, Complaint: !current.Complaint }))}>
              <Users size={16} /><span>Complaint</span><i>{menus.Complaint ? "‹" : "›"}</i>
            </button>
            {menus.Complaint && (groups.find((group) => group.label === "Service")?.items ?? []).map((item, index) => {
              const url = new URL(item.href, "http://desk");
              const matchesPath = url.pathname === "/complaints"
                ? path === "/complaints"
                  && (params.get("status") ?? "") === (url.searchParams.get("status") ?? "")
                  && (params.get("reassigned") ?? "") === (url.searchParams.get("reassigned") ?? "")
                  && (params.get("advanced") ?? "") === (url.searchParams.get("advanced") ?? "")
                  && (params.get("archived") ?? "") === (url.searchParams.get("archived") ?? "")
                : path === url.pathname || path.startsWith(`${url.pathname}/`);
              return (
                <Link key={item.href} href={item.href} className={`side-sub ${matchesPath ? "active" : ""}`} onClick={() => { setPendingHref(item.href); setNavOpen(false); }}>
                  <i style={{ background: DOTS[index % DOTS.length] }} />{item.label}
                </Link>
              );
            })}
          </div>
          {user.caps.report && (
            <div className="sl-nav">
              <p className="side-section">GOVT &amp; LEGAL</p>
              <button type="button" className={`side-link sl-parent ${path.startsWith("/reports") || path.startsWith("/counters") ? "active" : ""}`} onClick={() => setMenus((current) => ({ ...current, Reports: !current.Reports }))}>
                <BarChart3 size={16} /><span>Reports</span><i>{menus.Reports ? "‹" : "›"}</i>
              </button>
              {menus.Reports && REPORT_LINKS.filter(([href]) => href !== "/reports/daily" || user.caps.analytics).map(([href, label], index) => (
                <Link key={href} href={href} className={`side-sub ${path === href ? "active" : ""}`} onClick={() => setNavOpen(false)}>
                  <i style={{ background: DOTS[index % DOTS.length] }} />{label}
                </Link>
              ))}
            </div>
          )}
          <div className="sl-nav">
            <p className="side-section">CONFIGURATION</p>
            <button type="button" className={`side-link sl-parent ${path.startsWith("/security") || path.startsWith("/settings") ? "active" : ""}`} onClick={() => setMenus((current) => ({ ...current, Security: !current.Security }))}>
              <Shield size={16} /><span>Security</span><i>{menus.Security ? "‹" : "›"}</i>
            </button>
            {menus.Security && (groups.find((group) => group.label === "Admin")?.items ?? []).map((item, index) => (
              <Link key={item.href} href={item.href} className={`side-sub ${path === item.href || path.startsWith(`${item.href}/`) ? "active" : ""}`} onClick={() => setNavOpen(false)}>
                <i style={{ background: DOTS[index % DOTS.length] }} />{item.label}
              </Link>
            ))}
            {menus.Security && user.caps.analytics && <Link href="/performance" className={`side-sub ${path === "/performance" ? "active" : ""}`}><i style={{ background: DOTS[2] }} />Technician score</Link>}
          </div>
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
