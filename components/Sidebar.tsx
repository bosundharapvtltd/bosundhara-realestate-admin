"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  MessageSquare,
  Star,
  PlusCircle,
  LogOut,
  X,
  Home
} from "lucide-react";
import { logoutAction } from "@/app/actions/auth";

const navItems = [
  {
    label: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
  },
  {
    label: "Properties",
    href: "/properties",
    icon: Building2,
  },
  {
    label: "Post Property",
    href: "/post-property",
    icon: PlusCircle,
  },
  {
    label: "My Properties",
    href: "/my-properties",
    icon: Home,
  },
  {
    label: "Messages",
    href: "/messages",
    icon: MessageSquare,
  },
  {
    label: "Reviews",
    href: "/reviews",
    icon: Star,
  },
];

export default function Sidebar({
  mobileOpen,
  onCloseMobile,
  collapsed,
}: {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
}) {
  const pathname = usePathname();

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  const sidebarContent = (
    <>
      {/* Logo */}
      <div className={`flex items-center border-b border-white/10 overflow-hidden transition-all duration-300 ${collapsed ? 'justify-center px-2 py-4' : 'px-4 py-4'}`}>
        {collapsed ? (
          <Image
            src="/favicon_io/android-chrome-192x192.png"
            alt="Bosundhara"
            width={36}
            height={36}
            className="flex-shrink-0 rounded-lg"
          />
        ) : (
          <div className="flex items-center gap-3 min-w-0">
            <Image
              src="/favicon_io/android-chrome-192x192.png"
              alt="Bosundhara"
              width={36}
              height={36}
              className="flex-shrink-0 rounded-lg"
            />
            <div className="min-w-0">
              <h1 className="text-white font-bold text-sm leading-tight truncate">
                Bosundhara
              </h1>
              <p className="text-slate-400 text-[10px] uppercase tracking-widest font-medium">
                Admin Panel
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onCloseMobile}
              className={`group flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${active
                  ? "bg-blue-600 text-white shadow-md shadow-blue-900/20"
                  : "text-slate-400 hover:bg-white/5 hover:text-white"
                }`}
              title={collapsed ? item.label : undefined}
            >
              <item.icon
                className={`w-5 h-5 flex-shrink-0 transition-colors ${active
                    ? "text-white"
                    : "text-slate-400 group-hover:text-white"
                  }`}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
              {active && !collapsed && (
                <div className="ml-auto w-1.5 h-1.5 rounded-full bg-white" />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Footer: Logout only */}
      <div className="px-3 py-4 border-t border-white/10 mt-auto">
        <form action={logoutAction}>
          <button
            type="submit"
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 text-sm font-medium transition-all w-full"
            title={collapsed ? "Logout" : undefined}
          >
            <LogOut className="w-5 h-5 flex-shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </form>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      {/* Mobile sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-white flex flex-col transform transition-transform duration-300 lg:hidden shadow-2xl ${mobileOpen ? "translate-x-0" : "-translate-x-full"
          }`}
      >
        <button
          onClick={onCloseMobile}
          className="absolute top-4 right-4 p-1 rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
        {sidebarContent}
      </aside>

      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:flex flex-col fixed inset-y-0 left-0 z-30 bg-slate-900 text-white transition-all duration-300 ${collapsed ? "w-[72px]" : "w-64"
          }`}
      >
        {sidebarContent}
      </aside>

      {/* Spacer to push content right */}
      <div
        className={`hidden lg:block flex-shrink-0 transition-all duration-300 ${collapsed ? "w-[72px]" : "w-64"
          }`}
      />
    </>
  );
}
