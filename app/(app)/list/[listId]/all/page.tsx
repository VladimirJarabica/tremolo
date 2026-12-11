import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { MultiAbcViewer } from "@/app/components/multi-abc-viewer";
import { AuthError } from "@/be/auth/auth-error";
import { getListWithSheets } from "@/be/list/get-list-with-sheets";

export default async function ListAllPage({
  params,
}: {
  params: Promise<{ listId: string }>;
}): Promise<React.JSX.Element> {
  const { listId } = await params;

  // Anonymous users and missing lists land on the home page (same behavior
  // as when this went through a server action).
  let result: Awaited<ReturnType<typeof getListWithSheets>>;
  try {
    result = await getListWithSheets({ listId });
  } catch (error) {
    if (error instanceof AuthError) {
      redirect("/");
    }
    throw error;
  }

  if (!result.success) {
    redirect("/");
  }

  const list = result.data;

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border bg-card px-4 py-3 print:hidden">
        <div className="mx-auto flex max-w-4xl items-center gap-4">
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/list/${listId}`}>← Back to list</Link>
          </Button>
          <h1 className="text-lg font-semibold text-foreground">{list.name}</h1>
        </div>
      </div>
      <div className="flex-1 p-4">
        <div className="mx-auto">
          <MultiAbcViewer items={list.items} />
        </div>
      </div>
    </div>
  );
}
