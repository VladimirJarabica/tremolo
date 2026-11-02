/**
 * Split ABC content into bars, preserving bar line types
 * Handles: ||, |], |:, :|, |1, |2, etc.
 * Special case: :||: (repeat end + repeat start) splits into two bars
 */
export function splitBars(content: string): string[] {
  // Match bar lines in order of specificity:
  // :||: (repeat end + start - most specific, must be first)
  // || (double bar), |] (final bar), |: (repeat start), :| (repeat end), |1-9 (volta), | (single bar)
  // But NOT | that's part of chords like [CEG]
  const barPattern = /(:\|\|:|\|\||\|\]|\|:|:\||\|[1-9]|\|)/g;

  const bars: string[] = [];
  let lastIndex = 0;
  let prependToNext = "";
  let match;

  while ((match = barPattern.exec(content)) !== null) {
    // Check if this | is inside brackets (chord)
    const beforeMatch = content.slice(0, match.index);
    const openBrackets = (beforeMatch.match(/\[/g) || []).length;
    const closeBrackets = (beforeMatch.match(/\]/g) || []).length;

    if (openBrackets > closeBrackets) {
      // Inside a chord, skip this match
      continue;
    }

    const barLine = match[0];

    // Special handling for :||: - split into two separate bars
    if (barLine === ":||:") {
      // Add content before + :|
      bars.push(content.slice(lastIndex, match.index) + ":|");
      // Skip past the entire :||: and prepend |: to next content
      lastIndex = match.index + barLine.length;
      prependToNext = "|:";
    } else {
      // Normal handling - add content before + bar line
      const contentBefore =
        prependToNext + content.slice(lastIndex, match.index);
      bars.push(contentBefore + barLine);
      prependToNext = "";
      lastIndex = match.index + barLine.length;
    }
  }

  // Add any remaining content
  if (lastIndex < content.length) {
    bars.push(prependToNext + content.slice(lastIndex));
  }

  return bars;
}

/**
 * Wrap a single stream of music (no `V:` directives) into lines of
 * `barsPerLine` bars. Any header/field lines lump in with the first bar —
 * abcjs parses fields anywhere, so this also covers the single-voice
 * full-notation case.
 */
function wrapMusic(music: string, barsPerLine: number): string {
  const bars = splitBars(music);
  if (bars.length === 0) return music;
  const lines: string[] = [];
  for (let i = 0; i < bars.length; i += barsPerLine) {
    lines.push(bars.slice(i, i + barsPerLine).join(""));
  }
  return lines.join("\n");
}

/**
 * True when the tune declares more than one voice (`V:` lines or inline `[V:]`
 * fields, usually grouped with `%%score` / `%%staves`). Such tunes cannot be wrapped by
 * counting bar lines across the whole string — each staff must break at the
 * same bar or abcjs desyncs the voices.
 */
function hasVoiceDirectives(content: string): boolean {
  return /^\s*\[?V:/m.test(content);
}

type VoiceChunk = { head: string | null; music: string[] };

function voiceId(head: string | null): string | null {
  return head?.trim().slice(2).trim().split(/\s+/)[0] ?? null;
}

/**
 * Bar indices at which a new system starts. Shared by all voices so the staves
 * always break together. A key change forces a break: abcjs keeps the key in
 * one global (not per voice) and stamps it on every staff of a new line, so a
 * mid-line `[K:]` in the top voice would leak into the start of the lower staves.
 */
function systemStarts(voices: string[][], barsPerLine: number): number[] {
  const barCount = Math.max(...voices.map((bars) => bars.length));
  const starts = [0];
  for (let bar = 1; bar < barCount; bar++) {
    const isFull = bar - starts[starts.length - 1]! >= barsPerLine;
    const changesKey = voices.some((bars) => bars[bar]?.includes("[K:"));
    if (isFull || changesKey) starts.push(bar);
  }
  return starts;
}

/**
 * Emit voices system by system (V1, V2, V3, V1, V2, …) rather than each voice
 * whole. Written whole, a `[K:]` late in the first voice would already be in
 * effect when the following voices' early lines are parsed. Voice switches must
 * be `V:` lines: an inline `[V:]` directly followed by `[K:]` or `[M:]` throws
 * in abcjs, because the voice doesn't exist until the line's music starts.
 */
function interleaveVoices(
  chunks: VoiceChunk[],
  barsPerLine: number,
): string[] {
  const voices = chunks.map((chunk) =>
    splitBars(chunk.music.join(" ").trim()),
  );
  const starts = systemStarts(voices, barsPerLine);

  return starts.flatMap((start, system) =>
    chunks.flatMap((chunk, index) => {
      const line = voices[index]!.slice(start, starts[system + 1])
        .join("")
        .trim();
      if (system > 0 && line === "") return [];
      const head =
        system === 0 || chunk.head === null
          ? chunk.head
          : `V:${voiceId(chunk.head)}`;
      return [head, line].filter(
        (part): part is string => part !== null && part !== "",
      );
    }),
  );
}

/**
 * Wrap a multi-voice tune. Header / field / directive / comment lines are kept
 * in place; consecutive voices (`V:` lines, or lines opening with an inline
 * `[V:]` field) are gathered and re-emitted system by system. A voice appearing
 * again starts a new group, so tunes already written voice-by-voice per section
 * keep their order. Newlines and spaces are equivalent in the music body, so
 * joining a voice's lines before re-splitting by bar is lossless.
 */
function wrapMultiVoice(content: string, barsPerLine: number): string {
  const out: string[] = [];
  const chunks: VoiceChunk[] = [];

  const flush = (): void => {
    if (chunks.length === 0) return;
    out.push(...interleaveVoices(chunks, barsPerLine));
    chunks.length = 0;
  };

  const openVoice = (head: string, music: string[]): void => {
    if (chunks.some((chunk) => voiceId(chunk.head) === voiceId(head))) flush();
    chunks.push({ head, music });
  };

  for (const line of content.split("\n")) {
    const inlineVoice = line.match(/^\s*\[(V:[^\]]*)\]\s*(.*)$/);
    if (inlineVoice !== null) {
      openVoice(inlineVoice[1]!, [inlineVoice[2]!]);
    } else if (/^\s*V:/.test(line)) {
      openVoice(line, []);
    } else if (/^\s*(%%|%|[A-Za-z]:)/.test(line)) {
      flush();
      out.push(line);
    } else if (chunks.length === 0) {
      chunks.push({ head: null, music: [line] });
    } else {
      chunks[chunks.length - 1]!.music.push(line);
    }
  }
  flush();
  return out.join("\n");
}

/**
 * Wrap bars into lines based on bars per line. Multi-voice tunes (with `V:`
 * or `[V:]` directives) are wrapped per-voice so the staves stay aligned; single-voice
 * tunes are wrapped as one stream.
 */
export function wrapBars(content: string, barsPerLine: number): string {
  if (barsPerLine <= 0) return content;
  if (hasVoiceDirectives(content)) {
    return wrapMultiVoice(content, barsPerLine);
  }
  return wrapMusic(content, barsPerLine);
}

/**
 * Calculate bars per line based on container width
 */
export function calculateBarsPerLine(width: number): number {
  if (width < 700) return 4;
  if (width < 850) return 5;
  if (width < 1000) return 6;
  if (width < 1500) return 7;
  return 8;
}
