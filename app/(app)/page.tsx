import { getAllSheets as getAllSheetsBE } from "@/be/sheet/get-all-sheets";

import { SheetGrid } from "../components/home/sheet-grid";

// Public content, identical for every visitor → ISR (24 h window; every sheet
// mutation revalidates "/" immediately). A DB-less build renders the empty
// state instead — production builds prerender the real sheet list.
export const revalidate = 86400;

export default async function AppPage(): Promise<React.JSX.Element> {
  const sheetsResult = await getAllSheetsBE();
  const initialSheets = sheetsResult.success ? sheetsResult.data : [];

  return <SheetGrid initialSheets={initialSheets} />;
}
