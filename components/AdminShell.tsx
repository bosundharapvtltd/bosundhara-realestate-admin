"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { RefreshCw } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import TopBar from "@/components/TopBar";

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const pathname = usePathname();
  const showRefreshButton = !pathname.startsWith("/post-property");

  const handlePageRefresh = () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    window.location.reload();
  };

  return (
    <div className="flex min-h-screen bg-admin-bg overflow-x-hidden">
      <Sidebar
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        collapsed={collapsed}
      />
      <div className="flex-1 flex flex-col min-w-0 w-full overflow-x-hidden">
        <TopBar
          onMenuClick={() => setMobileOpen(true)}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((prev) => !prev)}
        />
        <main className="flex-1 p-3 sm:p-4 md:p-6 overflow-x-hidden max-w-full">
          {showRefreshButton && (
            <div className="mb-4 flex justify-end">
              <button
                onClick={handlePageRefresh}
                disabled={isRefreshing}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900 transition-colors disabled:opacity-50"
                title="Refresh Page"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
