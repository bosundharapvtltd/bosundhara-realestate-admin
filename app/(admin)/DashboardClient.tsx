"use client";

import { useState, useEffect, useCallback, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Clock,
  CheckCircle2,
  XCircle,
  MessageSquare,
  Star,
  Users,
  ArrowRight,
  TrendingUp,
  Eye,
  Calendar,
  Ban,
  Tag,
  RotateCcw
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import toast from "react-hot-toast";
import type { DashboardStats } from "@/lib/types";
import { formatPrice, timeAgo, getStatusColor, capitalize, formatDate } from "@/lib/utils";
import { getInsightsData } from "@/app/actions/dashboard";
import { approveProperty, rejectProperty, markAsSold, markAsUnsold } from "@/app/actions/properties";

interface DashboardClientProps {
  stats: DashboardStats;
  recentProperties: Record<string, any>[];
  recentMessages: Record<string, any>[];
  recentReviews: Record<string, any>[];
}

/* ── Stat card config ── */
const statCards = [
  { label: "Total Properties", key: "totalProperties" as keyof DashboardStats, icon: Building2, iconBg: "bg-blue-100", iconColor: "text-blue-600" },
  { label: "Pending Approval", key: "pendingProperties" as keyof DashboardStats, icon: Clock, iconBg: "bg-amber-100", iconColor: "text-amber-600" },
  { label: "Approved", key: "approvedProperties" as keyof DashboardStats, icon: CheckCircle2, iconBg: "bg-emerald-100", iconColor: "text-emerald-600" },
  { label: "Rejected", key: "rejectedProperties" as keyof DashboardStats, icon: XCircle, iconBg: "bg-red-100", iconColor: "text-red-600" },
  { label: "Total Messages", key: "totalMessages" as keyof DashboardStats, icon: MessageSquare, iconBg: "bg-violet-100", iconColor: "text-violet-600" },
  { label: "Sold Properties", key: "soldProperties" as keyof DashboardStats, icon: Tag, iconBg: "bg-orange-100", iconColor: "text-orange-600" },
  { label: "Total Reviews", key: "totalReviews" as keyof DashboardStats, icon: Star, iconBg: "bg-yellow-100", iconColor: "text-yellow-600" },
  { label: "Total Users", key: "totalUsers" as keyof DashboardStats, icon: Users, iconBg: "bg-pink-100", iconColor: "text-pink-600" },
];

const isRemoteImageSrc = (src: string | null | undefined) =>
  typeof src === "string" && /^https?:\/\//i.test(src);

/* ──────────────────────────────────────────────────── */
/*  Interactive Insights Chart with tabs & date range   */
/* ──────────────────────────────────────────────────── */
type InsightsTab = "day" | "week" | "month" | "year";

interface InsightPoint { date: string; count: number; }
interface InsightsPayload {
  properties: InsightPoint[];
  messages: InsightPoint[];
  reviews: InsightPoint[];
}

function getDefaultRange(tab: InsightsTab): { from: string; to: string } {
  const now = new Date();
  const to = now.toISOString().split("T")[0];
  const d = new Date(now);
  switch (tab) {
    case "day":   d.setDate(d.getDate() - 7);   break;
    case "week":  d.setDate(d.getDate() - 30);  break;
    case "month": d.setMonth(d.getMonth() - 6); break;
    case "year":  d.setFullYear(d.getFullYear() - 2); break;
  }
  return { from: d.toISOString().split("T")[0], to };
}

function bucketData(
  raw: InsightPoint[],
  tab: InsightsTab,
  from: string,
  to: string
): InsightPoint[] {
  const start = new Date(from);
  const end = new Date(to);
  const buckets: Record<string, number> = {};

  // Generate all bucket keys
  const cur = new Date(start);
  while (cur <= end) {
    let key: string;
    if (tab === "year") {
      key = cur.getFullYear().toString();
    } else if (tab === "month") {
      key = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}`;
    } else if (tab === "week") {
      // Monday of this week
      const mon = new Date(cur);
      const day = mon.getDay();
      const diff = mon.getDate() - day + (day === 0 ? -6 : 1);
      mon.setDate(diff);
      key = mon.toISOString().split("T")[0];
    } else {
      key = cur.toISOString().split("T")[0];
    }
    buckets[key] = 0;

    // Advance
    if (tab === "year") cur.setFullYear(cur.getFullYear() + 1);
    else if (tab === "month") cur.setMonth(cur.getMonth() + 1);
    else if (tab === "week") cur.setDate(cur.getDate() + 7);
    else cur.setDate(cur.getDate() + 1);
  }

  // Fill in actual data
  raw.forEach((p) => {
    const d = new Date(p.date);
    let key: string;
    if (tab === "year") key = d.getFullYear().toString();
    else if (tab === "month") key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    else if (tab === "week") {
      const mon = new Date(d);
      const day = mon.getDay();
      const diff = mon.getDate() - day + (day === 0 ? -6 : 1);
      mon.setDate(diff);
      key = mon.toISOString().split("T")[0];
    } else {
      key = p.date;
    }
    if (buckets[key] !== undefined) buckets[key] += p.count;
  });

  return Object.entries(buckets)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));
}

function formatLabel(dateStr: string, tab: InsightsTab): string {
  if (tab === "year") return dateStr;
  const d = new Date(dateStr + (dateStr.length <= 7 ? "-01" : ""));
  if (tab === "month") return d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
  if (tab === "week") return d.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
  return d.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
}

function InsightsChart({ data, tab }: { data: InsightPoint[]; tab: InsightsTab }) {
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-slate-400">
        No data for this period
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.count), 1);
  const w = 720;
  const h = 220;
  const px = 45;
  const py = 20;
  const iw = w - px * 2;
  const ih = h - py * 2;

  const pts = data.map((d, i) => ({
    x: px + (data.length === 1 ? iw / 2 : (i / (data.length - 1)) * iw),
    y: py + ih - (d.count / maxVal) * ih,
  }));

  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  const area = `${line} L ${pts[pts.length - 1].x} ${py + ih} L ${pts[0].x} ${py + ih} Z`;

  const gridSteps = [0, 0.25, 0.5, 0.75, 1];

  // Show max ~12 X-axis labels
  const step = Math.max(1, Math.ceil(data.length / 12));

  return (
    <svg viewBox={`0 0 ${w} ${h + 30}`} className="w-full h-auto" preserveAspectRatio="xMidYMid meet">
      {gridSteps.map((pct, i) => {
        const y = py + ih - pct * ih;
        return (
          <g key={i}>
            <line x1={px} y1={y} x2={w - px} y2={y} stroke="#E2E8F0" strokeWidth="0.5" strokeDasharray="4 4" />
            <text x={px - 8} y={y + 3} textAnchor="end" fill="#94A3B8" fontSize="9" fontWeight="500">
              {Math.round(pct * maxVal)}
            </text>
          </g>
        );
      })}
      <defs>
        <linearGradient id="aGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#aGrad)" />
      <path d={line} fill="none" stroke="#3B82F6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r="4" fill="#fff" stroke="#3B82F6" strokeWidth="2" />
          <text x={p.x} y={p.y - 10} textAnchor="middle" fill="#334155" fontSize="9" fontWeight="700">
            {data[i].count}
          </text>
          {i % step === 0 && (
            <text x={p.x} y={h + 14} textAnchor="middle" fill="#94A3B8" fontSize="7.5" fontWeight="500">
              {formatLabel(data[i].date, tab)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

function PlatformInsights() {
  const [tab, setTab] = useState<InsightsTab>("day");
  const [range, setRange] = useState(getDefaultRange("day"));
  const [metric, setMetric] = useState<"properties" | "messages" | "reviews">("properties");
  const [rawData, setRawData] = useState<InsightsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getInsightsData(range.from + "T00:00:00Z", range.to + "T23:59:59Z");
      setRawData(result);
    } catch {
      setRawData({ properties: [], messages: [], reviews: [] });
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleTabChange = (newTab: InsightsTab) => {
    setTab(newTab);
    setRange(getDefaultRange(newTab));
  };

  const chartData = rawData ? bucketData(rawData[metric], tab, range.from, range.to) : [];

  const tabs: { key: InsightsTab; label: string }[] = [
    { key: "day", label: "Day" },
    { key: "week", label: "Week" },
    { key: "month", label: "Month" },
    { key: "year", label: "Year" },
  ];

  const metrics: { key: typeof metric; label: string; color: string }[] = [
    { key: "properties", label: "Properties", color: "bg-blue-600" },
    { key: "messages", label: "Messages", color: "bg-violet-600" },
    { key: "reviews", label: "Reviews", color: "bg-amber-500" },
  ];

  return (
    <div className="admin-card">
      <div className="px-3 py-3 sm:px-5 sm:py-4 border-b border-slate-100">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-800">Page Insights</h2>
            <p className="text-xs text-slate-400 mt-0.5">Platform activity analysis</p>
          </div>
          <div className="flex items-center gap-1.5 text-sm text-emerald-600 font-medium">
            <TrendingUp className="w-4 h-4" />
            <span>Live Data</span>
          </div>
        </div>

        {/* Tabs + Date range row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-4">
          {/* Period tabs */}
          <div className="flex items-center bg-slate-100 rounded-lg p-0.5 w-full sm:w-auto">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => handleTabChange(t.key)}
                className={`flex-1 sm:flex-none px-3 sm:px-4 py-1.5 rounded-md text-xs font-semibold transition-all text-center ${
                  tab === t.key
                    ? "bg-white text-slate-800 shadow-sm"
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Date range */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-none">
              <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              <input
                type="date"
                value={range.from}
                onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
                className="w-full pl-8 pr-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
              />
            </div>
            <span className="text-xs text-slate-400 font-medium">to</span>
            <div className="relative flex-1 sm:flex-none">
              <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              <input
                type="date"
                value={range.to}
                onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
                className="w-full pl-8 pr-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
              />
            </div>
          </div>
        </div>

        {/* Metric pills */}
        <div className="flex items-center gap-1.5 sm:gap-2 mt-3 flex-wrap">
          {metrics.map((m) => (
            <button
              key={m.key}
              onClick={() => setMetric(m.key)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold transition-all ${
                metric === m.key
                  ? `${m.color} text-white shadow-sm`
                  : "bg-slate-100 text-slate-500 hover:bg-slate-200"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${metric === m.key ? "bg-white" : m.color}`} />
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chart */}
      <div className="p-3 sm:p-5">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="w-6 h-6 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
          </div>
        ) : (
          <InsightsChart data={chartData} tab={tab} />
        )}
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────── */
/*  Main Dashboard Component                            */
/* ──────────────────────────────────────────────────── */
export default function DashboardClient({
  stats,
  recentProperties,
  recentMessages,
  recentReviews,
}: DashboardClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleAction = async (action: "view" | "approve" | "reject" | "sold" | "unsold", id: string) => {
    if (action === "view") {
      router.push(`/properties/${id}`);
      return;
    }
    
    startTransition(async () => {
      try {
         let res;
         if (action === "approve") {
           res = await approveProperty(id);
         } else if (action === "reject") {
           res = await rejectProperty(id, "Rejected from dashboard");
         } else if (action === "sold") {
           res = await markAsSold(id);
         } else if (action === "unsold") {
           res = await markAsUnsold(id);
         }
         
         if (res?.success) {
           const label = action === "unsold" ? "unsold" : action;
           toast.success(`Property marked as ${label}`);
           router.refresh();
         } else {
           toast.error(res?.error || "Action failed");
         }
      } catch {
         toast.error("Failed to update status");
      }
    });
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5 sm:mt-1">Overview of your real estate platform</p>
      </div>

      {/* ── Stats Grid ── */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {statCards.map((card, index) => (
          <div
            key={card.key}
            className="admin-card p-3 sm:p-5 animate-fade-slide-up"
            style={{ animationDelay: `${index * 50}ms` }}
          >
            <div className="flex items-center gap-2.5 sm:gap-4">
              <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl ${card.iconBg} flex items-center justify-center flex-shrink-0`}>
                <card.icon className={`w-4 h-4 sm:w-5 sm:h-5 ${card.iconColor}`} />
              </div>
              <div>
                <p className="text-[10px] sm:text-[11px] font-medium text-slate-400 uppercase tracking-wider leading-tight">
                  {card.label}
                </p>
                <p className="text-lg sm:text-2xl font-bold text-slate-900 mt-0.5">{stats[card.key]}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Main Content: 2/3 + 1/3 ── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6">
        {/* ── Left: Recent Properties (2/3) ── */}
        <div className="xl:col-span-2 admin-card">
          <div className="flex items-center justify-between px-3 py-3 sm:px-5 sm:py-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-800">Recent Properties</h2>
            <Link href="/properties" className="text-blue-600 text-xs font-medium hover:underline flex items-center gap-1">
              View All <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {recentProperties.length === 0 ? (
            <div className="p-10 text-center">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3">
                <Building2 className="w-7 h-7 text-slate-300" />
              </div>
              <p className="text-sm font-medium text-slate-500">No properties yet</p>
              <p className="text-xs text-slate-400 mt-1">Properties added to the platform will appear here.</p>
              <Link href="/post-property" className="inline-flex items-center gap-1.5 mt-4 text-xs font-semibold text-blue-600 hover:underline">
                Post your first property <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <>
              {/* ── Mobile Card Layout (below md) ── */}
              <div className="md:hidden divide-y divide-slate-100">
                {recentProperties.map((prop: any) => {
                  const statusColor = getStatusColor(prop.published_status);
                  return (
                    <div key={prop.id} className="p-4">
                      <div className="flex gap-3">
                        <div className="relative w-20 h-16 rounded-lg overflow-hidden bg-slate-100 flex-shrink-0 shadow-sm">
                          {prop.thumbnail_image_url ? (
                            <Image src={prop.thumbnail_image_url} alt={prop.title} fill unoptimized={isRemoteImageSrc(prop.thumbnail_image_url)} className="object-cover" sizes="80px" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Building2 className="w-5 h-5 text-slate-300" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <Link href={`/properties/${prop.id}`} className="text-sm font-semibold text-slate-800 hover:text-blue-600 transition-colors line-clamp-1">
                            {prop.title}
                          </Link>
                          <p className="text-[11px] text-slate-500 mt-0.5">{formatDate(prop.created_at)}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <p className="text-sm font-bold text-blue-600">{formatPrice(prop.price, prop.status_type)}</p>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${statusColor.bg} ${statusColor.text}`}>
                              {capitalize(prop.published_status)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 mt-3 flex-wrap">
                        <button onClick={() => handleAction('view', prop.id)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors">
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                        {prop.published_status !== "approved" && (
                          <button onClick={() => handleAction('approve', prop.id)} disabled={isPending} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors disabled:opacity-50">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                        )}
                        {prop.published_status !== "rejected" && (
                          <button onClick={() => handleAction('reject', prop.id)} disabled={isPending} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-red-50 text-red-600 hover:bg-red-100 transition-colors disabled:opacity-50">
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        )}
                        {prop.published_status !== "sold" && (
                          <button onClick={() => handleAction('sold', prop.id)} disabled={isPending} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-violet-50 text-violet-600 hover:bg-violet-100 transition-colors disabled:opacity-50">
                            <Ban className="w-3.5 h-3.5" /> Sold
                          </button>
                        )}
                        {prop.published_status === "sold" && (
                          <button onClick={() => handleAction('unsold', prop.id)} disabled={isPending} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors disabled:opacity-50">
                            <RotateCcw className="w-3.5 h-3.5" /> Unsold
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* ── Desktop Table Layout (md and above) ── */}
              <div className="hidden md:block overflow-x-auto w-full pb-2">
                <table className="w-full text-left border-collapse min-w-[600px]">
                  <thead>
                    <tr className="bg-[#1e2330] text-white">
                      <th className="px-5 py-3 text-[13px] font-medium tracking-wide">Listing</th>
                      <th className="px-5 py-3 text-[13px] font-medium tracking-wide w-32 border-l border-white/10">Status</th>
                      <th className="px-5 py-3 text-[13px] font-medium tracking-wide w-36 border-l border-white/10">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {recentProperties.map((prop: any) => {
                      const statusColor = getStatusColor(prop.published_status);
                      return (
                        <tr key={prop.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-5 py-4 align-top">
                            <div className="flex items-start gap-4">
                              <div className="relative w-28 h-20 rounded-md overflow-hidden bg-slate-100 flex-shrink-0 shadow-sm">
                                {prop.thumbnail_image_url ? (
                                  <Image src={prop.thumbnail_image_url} alt={prop.title} fill unoptimized={isRemoteImageSrc(prop.thumbnail_image_url)} className="object-cover" sizes="112px" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Building2 className="w-6 h-6 text-slate-300" />
                                  </div>
                                )}
                              </div>
                              <div className="flex-1 min-w-0 pt-0.5">
                                <Link href={`/properties/${prop.id}`} className="text-sm font-semibold text-slate-800 hover:text-blue-600 transition-colors truncate block">
                                  {prop.title}
                                </Link>
                                <p className="text-[12px] text-slate-500 mt-1">Posting date: {formatDate(prop.created_at)}</p>
                                <p className="text-[12px] text-slate-500 mt-0.5">Owner: <span className="font-medium text-slate-700">{prop.agent?.full_name || "Unknown"}</span></p>
                                <p className="text-sm font-semibold text-blue-600 mt-1.5">{formatPrice(prop.price, prop.status_type)}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-4 align-top">
                            <div className="pt-1">
                              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide uppercase ${statusColor.bg} ${statusColor.text}`}>
                                {capitalize(prop.published_status)}
                              </span>
                            </div>
                          </td>
                          <td className="px-5 py-4 align-top">
                            <div className="flex flex-col gap-2.5 pt-0.5">
                              <button onClick={() => handleAction('view', prop.id)} className="flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-blue-600 transition-colors">
                                 <Eye className="w-3.5 h-3.5" /> View
                              </button>
                              {prop.published_status !== "approved" && (
                                <button onClick={() => handleAction('approve', prop.id)} disabled={isPending} className="flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-emerald-600 transition-colors disabled:opacity-50">
                                   <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                                </button>
                              )}
                              {prop.published_status !== "rejected" && (
                                <button onClick={() => handleAction('reject', prop.id)} disabled={isPending} className="flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-red-600 transition-colors disabled:opacity-50">
                                   <XCircle className="w-3.5 h-3.5" /> Reject
                                </button>
                              )}
                              {prop.published_status !== "sold" && (
                                <button onClick={() => handleAction('sold', prop.id)} disabled={isPending} className="flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-violet-600 transition-colors disabled:opacity-50">
                                   <Ban className="w-3.5 h-3.5" /> Sold
                                </button>
                              )}
                              {prop.published_status === "sold" && (
                                <button onClick={() => handleAction('unsold', prop.id)} disabled={isPending} className="flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-blue-600 transition-colors disabled:opacity-50">
                                   <RotateCcw className="w-3.5 h-3.5" /> Unsold
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* ── Right Column (1/3) ── */}
        <div className="space-y-4 sm:space-y-6">
          {/* Messages */}
          <div className="admin-card">
            <div className="flex items-center justify-between px-3 py-3 sm:px-5 sm:py-4 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-800">Messages</h2>
              <Link href="/messages" className="text-blue-600 text-xs font-medium hover:underline flex items-center gap-1">
                View All <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {recentMessages.length === 0 ? (
              <div className="p-8 text-center">
                <div className="w-12 h-12 rounded-xl bg-violet-50 flex items-center justify-center mx-auto mb-2">
                  <MessageSquare className="w-6 h-6 text-violet-300" />
                </div>
                <p className="text-sm font-medium text-slate-500">No messages yet</p>
                <p className="text-xs text-slate-400 mt-1">Messages from the contact form will appear here.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentMessages.slice(0, 5).map((msg: any) => {
                  const statusColor = getStatusColor(msg.status);
                  return (
                    <div key={msg.id} className="flex items-start gap-2.5 sm:gap-3 px-3 py-3 sm:px-5 sm:py-3.5 hover:bg-slate-50/50 transition-colors">
                      <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white text-[10px] sm:text-[11px] font-bold flex-shrink-0 mt-0.5">
                        {msg.name?.charAt(0)?.toUpperCase() || "?"}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[13px] sm:text-sm font-semibold text-slate-800 truncate">{msg.name}</p>
                          <span className="text-[10px] text-slate-400 flex-shrink-0">{timeAgo(msg.created_at)}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{msg.message || msg.subject}</p>
                        <span className={`inline-flex items-center gap-1 mt-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded ${statusColor.bg} ${statusColor.text}`}>
                          <span className={`w-1 h-1 rounded-full ${statusColor.dot}`} />{capitalize(msg.status)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Reviews */}
          <div className="admin-card">
            <div className="flex items-center justify-between px-3 py-3 sm:px-5 sm:py-4 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-800">Recent Reviews</h2>
              <Link href="/reviews" className="text-blue-600 text-xs font-medium hover:underline flex items-center gap-1">
                View All <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {recentReviews.length === 0 ? (
              <div className="p-8 text-center">
                <div className="w-12 h-12 rounded-xl bg-yellow-50 flex items-center justify-center mx-auto mb-2">
                  <Star className="w-6 h-6 text-yellow-300" />
                </div>
                <p className="text-sm font-medium text-slate-500">No reviews yet</p>
                <p className="text-xs text-slate-400 mt-1">User reviews on properties will appear here.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentReviews.slice(0, 5).map((review: any) => (
                  <div key={review.id} className="flex items-start gap-2.5 sm:gap-3 px-3 py-3 sm:px-5 sm:py-3.5 hover:bg-slate-50/50 transition-colors">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-br from-yellow-400 to-amber-500 flex items-center justify-center text-white text-[10px] sm:text-[11px] font-bold flex-shrink-0 mt-0.5">
                      {review.reviewer?.full_name?.charAt(0)?.toUpperCase() || "?"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[13px] sm:text-sm font-semibold text-slate-800 truncate">{review.reviewer?.full_name || "Anonymous"}</p>
                        <span className="text-[10px] text-slate-400 flex-shrink-0">{timeAgo(review.created_at)}</span>
                      </div>
                      <div className="flex items-center gap-0.5 mt-0.5">
                        {[...Array(5)].map((_, i) => (
                          <Star key={i} className={`w-3 h-3 ${i < review.rating ? "text-yellow-400 fill-yellow-400" : "text-slate-200"}`} />
                        ))}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{review.review_text}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Bottom: Page Insights with Day/Week/Month/Year + Date pickers ── */}
      <PlatformInsights />

      {/* Footer */}
      <div className="text-center py-3">
        <p className="text-xs text-slate-400">© {new Date().getFullYear()} Bosundhara Pvt. Ltd. All rights reserved.</p>
      </div>
    </div>
  );
}
