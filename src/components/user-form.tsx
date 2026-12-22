"use client";

import { useEffect, useState } from "react";
import { ROLES } from "@/lib/types";
import { ROLE_LABEL } from "@/lib/labels";

export function UserForm({ companies, states, districts, brands }: { companies: { id: string; shortName: string }[]; states: { id: string; name: string }[]; districts: { id: string; name: string }[]; brands: { id: string; name: string }[] }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  if (!ready) return <p className="muted">Loading user form…</p>;
  return (
    <form className="book-card" onSubmit={async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const response = await fetch("/api/desk/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          email: data.get("email"),
          password: data.get("password"),
          role: data.get("role"),
          phone: data.get("phone"),
          companyIds: data.getAll("companyIds"),
          stateIds: data.getAll("stateIds"),
          districtIds: data.getAll("districtIds"),
          brandIds: data.getAll("brandIds"),
        }),
      });
      if (response.ok) window.location.reload();
      else alert((await response.json()).error);
    }}>
      <header className="book-card-head"><span>+</span><div><h2>Create user</h2><p>Name, login, and the desk role.</p></div></header>
      <div className="filter-grid">
        <label className="stack">Name<input name="name" aria-label="Name" required /></label>
        <label className="stack">Email<input name="email" type="email" aria-label="Email" required /></label>
        <label className="stack">Password<input name="password" type="password" aria-label="Password" required /></label>
        <label className="stack">Mobile<input name="phone" aria-label="Mobile" /></label>
        <label className="stack">Role<select name="role">{ROLES.filter((role) => role !== "DEALER").map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}</select></label>
      </div>
      <div className="filters">
        {companies.map((company) => <label key={company.id} className="chip"><input type="checkbox" name="companyIds" value={company.id} /> {company.shortName}</label>)}
      </div>
      <div className="filters">
        <select name="stateIds" multiple size={4}>{states.map((state) => <option key={state.id} value={state.id}>{state.name}</option>)}</select>
        <select name="districtIds" multiple size={4}>{districts.map((district) => <option key={district.id} value={district.id}>{district.name}</option>)}</select>
        <select name="brandIds" multiple size={4}>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select>
      </div>
      <button className="btn">Create user</button>
    </form>
  );
}
