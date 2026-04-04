import {
  getDashboardStats,
  getRecentProperties,
  getRecentMessages,
  getRecentReviews,
} from "@/app/actions/dashboard";
import DashboardClient from "./DashboardClient";
import type { DashboardStats } from "@/lib/types";

export const dynamic = "force-dynamic";

const defaultStats: DashboardStats = {
  totalProperties: 0,
  pendingProperties: 0,
  approvedProperties: 0,
  rejectedProperties: 0,
  totalMessages: 0,
  soldProperties: 0,
  totalReviews: 0,
  totalUsers: 0,
};

export default async function DashboardPage() {
  // Fetch all data independently — if one fails, others still work
  const [stats, recentProperties, recentMessages, recentReviews] =
    await Promise.allSettled([
      getDashboardStats(),
      getRecentProperties(),
      getRecentMessages(),
      getRecentReviews(),
    ]).then((results) => [
      results[0].status === "fulfilled" ? results[0].value : defaultStats,
      results[1].status === "fulfilled" ? results[1].value : [],
      results[2].status === "fulfilled" ? results[2].value : [],
      results[3].status === "fulfilled" ? results[3].value : [],
    ]);

  return (
    <DashboardClient
      stats={stats as DashboardStats}
      recentProperties={recentProperties as Record<string, any>[]}
      recentMessages={recentMessages as Record<string, any>[]}
      recentReviews={recentReviews as Record<string, any>[]}
    />
  );
}
