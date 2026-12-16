import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Header } from "@/components/header";
import { getAppBranding } from "@/lib/branding";
import { getSecuritySettings } from "@/lib/security-settings";
import { SessionGuard } from "@/components/session-guard";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session) {
    redirect("/login");
  }

  const [branding, security] = await Promise.all([
    getAppBranding(),
    getSecuritySettings(),
  ]);

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <SessionGuard
        idleTimeoutMinutes={security.sessionIdleTimeoutMinutes}
        warningMinutes={security.sessionWarningMinutes}
      />
      <Sidebar branding={branding} />
      <main className="flex-1 overflow-y-auto bg-background">
        <Header user={session.user} />
        <div className="container mx-auto p-6 max-w-7xl">
          {children}
        </div>
      </main>
    </div>
  );
}