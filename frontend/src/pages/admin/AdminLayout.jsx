import { useEffect } from "react";
import AdminSidebar from "./components/Sidebar";
import { Outlet, useLocation } from "react-router-dom";

export default function AdminLayout({ user, onLogout }) {
  const location = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);
  return (
    <div className="admin-horizontal-layout">
      <AdminSidebar user={user} onLogout={onLogout} />
      <div className="admin-horizontal-main">
        <main className="page-body admin-page-body admin-content-no-header">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
