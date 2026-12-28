import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import AdminSidebar from "./AdminSidebar";
import AdminTopbar from "./AdminTopbar";
import "./AdminLayout.css";

export default function AdminLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const drawer = useRef(null);
  const menuButton = useRef(null);
  const { pathname } = useLocation();

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const toggleSidebar = useCallback(() => setSidebarOpen((o) => !o), []);

  useEffect(() => {
    closeSidebar();
  }, [pathname, closeSidebar]);

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    drawer.current?.querySelector("button")?.focus();
    const overflow = document.body.style.overflow;
    const trigger = menuButton.current;
    const onKey = (e) => {
      if (e.key === "Escape") closeSidebar();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      trigger?.focus();
      window.removeEventListener("keydown", onKey);
    };
  }, [sidebarOpen, closeSidebar]);

  return (
    <div className="admin-layout">
      <button
        type="button"
        className={`admin-sidebar-backdrop${sidebarOpen ? " visible" : ""}`}
        aria-hidden="true"
        tabIndex={-1}
        onClick={closeSidebar}
      />

      <AdminSidebar drawer={drawer} open={sidebarOpen} onNavigate={closeSidebar} />

      <div className="admin-main" inert={sidebarOpen}>
        <AdminTopbar menuButton={menuButton} onMenuToggle={toggleSidebar} menuOpen={sidebarOpen} />
        <div className="admin-content">{children}</div>
      </div>
    </div>
  );
}
