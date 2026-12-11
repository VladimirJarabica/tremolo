"use client";

import { Suspense } from "react";
import { cn } from "@/lib/utils";
import { SheetList } from "./sheet-list";
import { Header } from "./header";

import { useSidebar } from "./sidebar-provider";
import { useUser } from "@/app/hooks/use-user";
import { useLists } from "@/app/hooks/use-lists";

export function AppShell({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { isOpen, setIsOpen } = useSidebar();
  // Per-user data is fetched client-side so the layout (and every page under
  // it) stays static/ISR-cacheable. `user`/`lists` are undefined while loading.
  const { user } = useUser();
  const { lists } = useLists();

  return (
    <div className="flex h-screen flex-col">
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm lg:hidden print:hidden"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Header - full width */}
      <Header user={user} />

      <div className="flex flex-1 mt-14 print:mt-0 relative">
        {/* Sidebar */}
        <aside
          className={cn(
            "fixed inset-y-0 print:hidden top-0 lg:top-14 left-0 z-50 w-72 transform border-r border-border backdrop-blur-xl transition-transform duration-200 ease-in-out lg:static lg:z-auto lg:translate-x-0",
            "bg-card/80 shadow-lg shadow-primary/5",
            isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          )}
        >
          {/* Suspense boundary required for useSearchParams() inside SheetList */}
          <Suspense fallback={null}>
            <SheetList
              lists={lists ?? []}
              isLoggedIn={user != null}
            />
          </Suspense>
        </aside>

        {/* Main content */}
        <main className="flex-1 max-w-[100vw]">{children}</main>
      </div>
    </div>
  );
}
