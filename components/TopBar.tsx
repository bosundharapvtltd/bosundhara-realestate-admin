"use client";

import { Menu, Bell, ChevronLeft, ChevronRight } from "lucide-react";

export default function TopBar({
  onMenuClick,
  collapsed,
  onToggleCollapse,
}: {
  onMenuClick: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}) {
  return (
    <header className="sticky top-0 z-20 bg-white/80 backdrop-blur-md border-b border-slate-200/60 px-4 sm:px-6 py-3">
      <div className="flex items-center justify-between">
        {/* Mobile menu button */}
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Desktop controls + page info */}
        <div className="hidden lg:flex items-center gap-3">
          <button
            onClick={onToggleCollapse}
            className="flex items-center justify-center w-9 h-9 rounded-xl border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900 hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/60 transition-all"
            title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {collapsed ? (
              <ChevronRight className="w-5 h-5 stroke-[2.25]" />
            ) : (
              <ChevronLeft className="w-5 h-5 stroke-[2.25]" />
            )}
          </button>
          <div>
            <p className="text-xs text-slate-400 font-medium">Welcome back,</p>
            <h2 className="text-sm font-semibold text-slate-800">Administrator</h2>
          </div>
        </div>

        {/* Right side controls */}
        <div className="flex items-center gap-3">
          <button className="relative p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors">
            <Bell className="w-5 h-5" />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full pulse-dot" />
          </button>
        </div>
      </div>
    </header>
  );
}
