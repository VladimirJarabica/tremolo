import { notFound } from "next/navigation";
import { cache } from "react";

import { SheetDetail } from "@/app/components/sheet-detail";
import { getSheetBySlug } from "@/be/sheet/get-sheet-by-slug";

// Public sheet content, byte-identical for every visitor → ISR.
// 24 h window; every sheet mutation revalidates the affected paths
// immediately (see app/actions/*-sheet.ts).
export const revalidate = 86400;
export const dynamicParams = true;

// On-demand ISR only: nothing is prerendered at build (the build must not
// need a DB). The first request renders a slug and caches it incrementally.
export function generateStaticParams(): Array<{ slug: string }> {
  return [];
}

// Deduplicate the BE read between generateMetadata and the page render.
const loadSheet = cache(async (slug: string) => getSheetBySlug({ slug }));

export const generateMetadata = async ({
  params,
}: {
  params: Promise<{ slug: string }>;
}) => {
  const { slug } = await params;
  const sheetResult = await loadSheet(slug);

  if (!sheetResult.success) {
    return { title: "Sheet not found" };
  }

  const sheet = sheetResult.data;

  return {
    title: `${sheet.title} • Tremolo`,
    description: `View the sheet "${sheet.title}" on Tremolo. Play it in any key, transpose it, and share it with others!`,
  };
};

export default async function SheetPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<React.JSX.Element> {
  const { slug } = await params;

  // Public read only — user-specific data (lists, ownership) is fetched
  // client-side so it never lands in the cached HTML.
  const sheetResult = await loadSheet(slug);

  if (!sheetResult.success) {
    notFound();
  }

  return <SheetDetail sheet={sheetResult.data} />;
}
