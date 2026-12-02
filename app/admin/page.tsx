import Link from "next/link";

export default function AdminHome() {
  const items = [
    { href: "/admin/import", title: "Monthly import check", text: "Pull a month from ComAp and compare the figures with an issued report." },
    { href: "/admin/users", title: "Users", text: "Invite Silverstone staff and client users, and remove access." },
    { href: "/admin/comap", title: "ComAp connection test", text: "Check the WebSupervisor connection and list each controller's signals." },
  ];
  return (
    <>
      <div><span className="eyebrow">Silverstone admin</span><h1>Power station reporting</h1></div>
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
        {items.map((i) => (
          <Link key={i.href} href={i.href} className="card" style={{ textDecoration: "none", color: "inherit" }}>
            <h2>{i.title}</h2><span className="muted">{i.text}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
