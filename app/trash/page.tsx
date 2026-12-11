import Link from "next/link";
import { format } from "date-fns";

import { TrashItemActions } from "@/app/components/trash-item-actions";
import { AuthError } from "@/be/auth/auth-error";
import {
  getDeletedSheets,
  type GetDeletedSheetsData,
} from "@/be/sheet/get-deleted-sheets";

export default async function TrashPage(): Promise<React.JSX.Element> {
  // Anonymous visitors see the empty trash (same behavior as when this went
  // through a server action); other errors propagate.
  let sheets: GetDeletedSheetsData = [];
  try {
    const result = await getDeletedSheets();
    sheets = result.success ? result.data : [];
  } catch (error) {
    if (!(error instanceof AuthError)) {
      throw error;
    }
  }

  return (
    <div className="flex h-screen flex-col bg-card">
      <header className="flex h-14 items-center justify-between border-b border-border px-4">
        <h1 className="text-xl font-semibold">Trash</h1>
        <Link
          href="/"
          className="rounded-lg border border-input px-4 py-2 text-sm font-medium text-secondary-foreground transition-colors hover:bg-muted"
        >
          Back to Sheets
        </Link>
      </header>

      <main className="flex-1 overflow-auto p-6">
        {sheets.length === 0 ? (
          <div className="text-center text-muted-foreground">
            <p>Trash is empty</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {sheets.map((sheet) => (
              <TrashItem
                key={sheet.id}
                id={sheet.id}
                content={sheet.content}
                deletedAt={sheet.deletedAt!}
              />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

function TrashItem({
  id,
  content,
  deletedAt,
}: {
  id: string;
  content: string;
  deletedAt: Date;
}): React.JSX.Element {
  const title = getPreviewTitle(content);

  return (
    <li className="flex items-center justify-between rounded-lg border border-border p-4">
      <div>
        <div className="font-medium">{title || "Untitled"}</div>
        <div className="text-sm text-muted-foreground">
          Deleted {format(deletedAt, "d. MMM yyyy")}
        </div>
      </div>
      <div className="flex gap-2">
        <TrashItemActions sheetId={id} />
      </div>
    </li>
  );
}

function getPreviewTitle(content: string): string {
  const titleMatch = content.match(/^T:\s*(.+)$/m);
  if (titleMatch) {
    return titleMatch[1].trim();
  }
  return content.split("\n")[0]?.slice(0, 50) ?? "Untitled";
}
