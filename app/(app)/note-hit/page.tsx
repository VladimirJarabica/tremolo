import type { Metadata } from "next";

import { NoteHit } from "@/app/components/note-hit/note-hit";

export const metadata: Metadata = {
  title: "Note Hit • Tremolo",
  description: "Press the right key as each note crosses the line.",
};

export default function NoteHitPage(): React.JSX.Element {
  return <NoteHit />;
}
