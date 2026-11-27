"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAdminAuth } from "@/lib/admin-store";
import AdminShell, { navItems } from "@/components/admin/AdminShell";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, user } = useAdminAuth();
  const isLoginPage = pathname === "/admin/login";
  const adminOnly = navItems.some((i) => i.adminOnly && pathname.startsWith(i.href));

  useEffect(() => {
    if (isAuthenticated === false && !isLoginPage) {
      router.replace("/admin/login");
    }
  }, [isAuthenticated, isLoginPage, router]);

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (isAuthenticated !== true) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface">
        <p className="font-mono text-sm text-text-muted">Verificando sesión…</p>
      </div>
    );
  }

  // La API ya lo impide; esto evita mostrar una pantalla que no va a funcionar
  const blocked = adminOnly && user?.role !== "ADMIN";

  return (
    <AdminShell>
      {blocked ? (
        <p className="text-sm text-text-muted">
          {user ? "Esta sección es solo para administradores." : "Verificando permisos…"}
        </p>
      ) : (
        children
      )}
    </AdminShell>
  );
}
