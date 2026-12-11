import { Suspense } from "react";

import { AppShell } from "@/app/components/app-shell";
import { SidebarProvider } from "@/app/components/sidebar-provider";

// Fully static layout: no per-user data is read here (user/lists live in
// client components via React Query) so every child route can be
// statically rendered / ISR-cached. The Suspense boundary is required for
// `useSearchParams()` in SheetDetail's client tree (the sheet page's
// `?list=` param); the home grid no longer uses it.
export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <SidebarProvider>
      <AppShell>
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center">
              Loading...
            </div>
          }
        >
          {children}
        </Suspense>
      </AppShell>
    </SidebarProvider>
  );
}
