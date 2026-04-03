import { isAdminAuthenticated } from "@/lib/auth";
import { redirect } from "next/navigation";
import LoginForm from "./LoginForm";

export default function LoginPage() {
  if (isAdminAuthenticated()) {
    redirect("/");
  }

  return <LoginForm />;
}
