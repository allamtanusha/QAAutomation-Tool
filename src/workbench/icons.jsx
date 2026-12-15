const common = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.7" };

export function Icon({ name }) {
  if (name === "library") return <svg {...common}><path d="M4 7h7l2 2h7v10H4z" /></svg>;
  if (name === "gold") return <svg {...common}><ellipse cx="12" cy="7" rx="7" ry="3" /><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7" /><path d="M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" /></svg>;
  if (name === "process") return <svg {...common}><circle cx="6" cy="12" r="2" /><circle cx="12" cy="7" r="2" /><circle cx="18" cy="12" r="2" /><path d="M8 12h2M14 8.5 16.2 11" /></svg>;
  if (name === "map") return <svg {...common}><rect x="4" y="4" width="7" height="7" /><rect x="13" y="4" width="7" height="7" /><rect x="4" y="13" width="16" height="7" /></svg>;
  if (name === "folder") return <svg {...common}><path d="M3 7h7l2 2h9v9H3z" /></svg>;
  if (name === "check") return <svg {...common}><path d="M5 12.5 9 16.5 19 7.5" /></svg>;
  if (name === "chart") return <svg {...common}><path d="M4 19h16" /><path d="M7 16V9" /><path d="M12 16V5" /><path d="M17 16v-4" /></svg>;
  if (name === "code") return <svg {...common}><path d="m8 8-4 4 4 4" /><path d="m16 8 4 4-4 4" /></svg>;
  if (name === "play") return <svg {...common}><path d="m8 6 10 6-10 6z" /></svg>;
  if (name === "query") return <svg {...common}><circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" /></svg>;
  if (name === "rows") return <svg {...common}><path d="M4 6h16M4 12h16M4 18h16" /></svg>;
  if (name === "alert") return <svg {...common}><path d="M12 4 3 19h18z" /><path d="M12 10v4" /><path d="M12 16.5v.5" /></svg>;
  if (name === "flow") return <svg {...common}><circle cx="6" cy="6" r="2" /><circle cx="18" cy="12" r="2" /><circle cx="6" cy="18" r="2" /><path d="M8 6h6a4 4 0 0 1 4 4M8 18h4a4 4 0 0 0 4-4" /></svg>;
  if (name === "bug") return <svg {...common}><path d="M8 9h8v6a4 4 0 0 1-8 0z" /><path d="M12 9V6M8 12H4M20 12h-4M7 8 4 6M17 8l3-2M7 16l-3 2M17 16l3 2" /></svg>;
  return null;
}
