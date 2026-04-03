import { isAdminAuthenticated } from "@/lib/auth";
import { redirect } from "next/navigation";
import AdminShell from "@/components/AdminShell";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isAdminAuthenticated()) {
    redirect("/login");
  }

  return <AdminShell>{children}</AdminShell>;
}
