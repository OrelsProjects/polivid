/**
 * Reads a cut the way an assistant editor would before it goes out: every cut and its kind, the rhythm,
 * and whatever a viewer would notice as a mistake. It works from the timeline alone, so it is instant,
 * and it can't judge what is in the pictures or how the sound is mixed.
 */
import { FPS } from "@/lib/video/schema";
import { mainTrack } from "./append-shot";
import { averageSpeed, isSilencedByTiming, sourceFrameAt, sourceSpan } from "./clip-time";
import { endOf, inSeconds, isMusic, pictureOf, soundsOf } from "./cuts";
import { assetById, timelineDurationInFrames, type Timeline, type TimelineItem } from "./schema";
import { TRANSITIONS } from "./transitions";

export interface CutReport {
  atSec: number;
  fromId: string;
  toId: string;
  /** straight, J-cut, L-cut, jump cut, or the transition's name. */
  kind: string;
}

export interface EditIssue {
  /** `error` is something a viewer sees as broken, `warning` most likely is, `tip` is a matter of taste. */
  severity: "error" | "warning" | "tip";
  atSec?: number;
  itemIds?: string[];
  message: string;
  fix?: string;
}

export interface EditCheck {
  durationSec: number;
  shots: { id: string; name?: string; startSec: number; lengthSec: number }[];
  cuts: CutReport[];
  rhythm: { shots: number; averageSec: number; medianSec: number; shortestSec: number; longestSec: number; cutsPerMinute: number } | null;
  issues: EditIssue[];
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const clock = (frames: number) => `${inSeconds(frames)} s`;

/** Stretches of 0..total that none of these cover. */
const holes = (spans: { from: number; to: number }[], total: number) => {
  const gaps: { from: number; to: number }[] = [];
  let reached = 0;
  for (const span of [...spans].sort((a, b) => a.from - b.from)) {
    if (span.from > reached) gaps.push({ from: reached, to: Math.min(total, span.from) });
    reached = Math.max(reached, span.to);
    if (reached >= total) break;
  }
  if (reached < total) gaps.push({ from: reached, to: total });
  return gaps.filter((gap) => gap.to > gap.from);
};

const isSameSource = (a: TimelineItem, b: TimelineItem) => a.kind === "video" && b.kind === "video" && a.assetId === b.assetId;

const sameFraming = (a: TimelineItem, b: TimelineItem) =>
  a.kind === "video" &&
  b.kind === "video" &&
  JSON.stringify([a.transform, a.crop, a.region, a.keyframes?.at(-1)?.scale]) === JSON.stringify([b.transform, b.crop, b.region, b.keyframes?.[0]?.scale]);

/** Netflix's ceiling for adult subtitles, in characters a second. */
const FASTEST_READING = 20;

export const checkEdit = (timeline: Timeline): EditCheck => {
  const total = timelineDurationInFrames(timeline);
  const issues: EditIssue[] = [];
  const open = timeline.tracks.filter((track) => !track.hidden);
  const pictures = open.filter((track) => track.kind === "visual").flatMap((track) => track.items);
  const texts = open.flatMap((track) => track.items).filter((item) => item.kind === "text");
  const sounds: TimelineItem[] = timeline.tracks.filter((track) => !track.hidden && !track.muted).flatMap((track) => track.items);
  const nameOf = (item: TimelineItem) => ("assetId" in item ? assetById(timeline, item.assetId)?.name : undefined);
  const main = mainTrack(timeline);
  const row = [...(main?.items ?? [])].sort((a, b) => a.from - b.from);

  if (total <= 1 || pictures.length === 0) {
    return { durationSec: inSeconds(total), shots: [], cuts: [], rhythm: null, issues: [{ severity: "error", message: "There is no picture on the timeline." }] };
  }

  // ---- Cuts and rhythm
  const cuts: CutReport[] = [];
  let moved = 0;
  for (const [index, next] of row.entries()) {
    const before = row[index - 1];
    if (!before) continue;
    const at = next.from;
    let kind = "straight";
    const lead = soundsOf(timeline, next).some((sound) => sound.from < at - 1);
    const tail = soundsOf(timeline, before).some((sound) => endOf(sound) > endOf(before) + 1);
    const edge = next.transitionIn ?? before.transitionOut;
    if (edge) {
      kind = TRANSITIONS[edge.type].name;
      moved += 1;
    } else if (lead) kind = "J-cut";
    else if (tail) kind = "L-cut";
    else if (isSameSource(before, next) && before.kind === "video" && next.kind === "video") {
      const jump = sourceFrameAt(next, 0) - sourceFrameAt(before, before.durationInFrames - 1);
      if (Math.abs(jump) <= 2) kind = sameFraming(before, next) ? "no visible cut" : "punch-in";
      else if (sameFraming(before, next)) {
        kind = "jump cut";
        issues.push({
          severity: "tip",
          atSec: inSeconds(at),
          itemIds: [before.id, next.id],
          message: "Jump cut: the same shot skips ahead with the same framing.",
          fix: "Fine if it is the style. Otherwise change the size with edit_punch_in (scale 1.15 or more), or cover it with another picture (edit_add_media, placement over).",
        });
      }
    }
    cuts.push({ atSec: inSeconds(at), fromId: before.id, toId: next.id, kind });

    const overlap = endOf(before) - next.from;
    if (overlap > 0 && !edge) {
      issues.push({ severity: "warning", atSec: inSeconds(at), itemIds: [before.id, next.id], message: `Two clips on one track overlap for ${clock(overlap)} with no transition, so part of one is hidden.`, fix: "edit_make_cut with kind straight." });
    }
    if (next.transitionIn && TRANSITIONS[next.transitionIn.type].joins === "overlap" && overlap < next.transitionIn.durationInFrames - 1) {
      issues.push({ severity: "warning", atSec: inSeconds(at), itemIds: [next.id], message: "A transition has no clip under it, so the background shows through.", fix: "Join the two clips with edit_make_cut, which overlaps them." });
    }
  }
  const lengths = row.map((item) => item.durationInFrames);
  const rhythm = lengths.length
    ? {
        shots: lengths.length,
        averageSec: inSeconds(lengths.reduce((sum, length) => sum + length, 0) / lengths.length),
        medianSec: inSeconds(median(lengths)),
        shortestSec: inSeconds(Math.min(...lengths)),
        longestSec: inSeconds(Math.max(...lengths)),
        cutsPerMinute: Math.round((cuts.length / (total / FPS / 60)) * 10) / 10,
      }
    : null;
  if (cuts.length >= 5 && moved / cuts.length > 0.34) {
    issues.push({ severity: "tip", message: `${moved} of ${cuts.length} cuts use a transition. In films about 99 in 100 are plain cuts, and transitions stop meaning anything when they are everywhere.`, fix: "Keep them for a change of time or place, and use edit_make_cut with kind straight, j or l for the rest." });
  }
  if (rhythm && lengths.length >= 4 && rhythm.medianSec > 6 && timeline.format !== "16:9") {
    issues.push({ severity: "tip", message: `The middle shot runs ${rhythm.medianSec} s, which is slow for a vertical video.`, fix: "Trim each shot to its best moment, or add cutaways and punch-ins." });
  }

  // ---- Picture
  for (const gap of holes(pictures.map((item) => ({ from: item.from, to: endOf(item) })), total)) {
    const length = gap.to - gap.from;
    const ends = gap.to >= total;
    issues.push({
      severity: length <= 3 || !timeline.finish?.background ? "error" : "tip",
      atSec: inSeconds(gap.from),
      message: ends ? `The picture ends ${clock(length)} before the video does.` : `There is no picture for ${clock(length)}.`,
      fix: ends ? "Trim the sound or titles that run past it, or hold the last frame with edit_freeze_frame." : "Close it with edit_cut_range, or if it should be black, set the background to black with edit_set_finish.",
    });
  }
  for (const item of pictures) {
    if (item.durationInFrames < 4) {
      issues.push({ severity: "error", atSec: inSeconds(item.from), itemIds: [item.id], message: `A ${item.durationInFrames}-frame shot. It reads as a glitch.`, fix: "Remove it with ripple, or give it at least half a second." });
    } else if (item.durationInFrames < 12) {
      issues.push({ severity: "tip", atSec: inSeconds(item.from), itemIds: [item.id], message: `A very short shot, ${clock(item.durationInFrames)}.`, fix: "Fine inside a fast montage. Anywhere else give it a second." });
    }
    if (item.kind === "video" && !item.freeze && Math.min(item.speed ?? 1, item.speedTo ?? item.speed ?? 1) < 0.5) {
      issues.push({ severity: "tip", atSec: inSeconds(item.from), itemIds: [item.id], message: "Slower than half speed. Frames are repeated, not invented, so it steps unless the footage was filmed at a high frame rate.", fix: "Look at it. 0.5 or faster is safer." });
    }
  }
  const played = pictures.filter((item) => item.kind === "video" && !item.freeze);
  for (const [index, item] of played.entries()) {
    for (const other of played.slice(index + 1)) {
      if (item.kind !== "video" || other.kind !== "video" || item.assetId !== other.assetId) continue;
      const shared = Math.min(item.trimStart + sourceSpan(item), other.trimStart + sourceSpan(other)) - Math.max(item.trimStart, other.trimStart);
      const together = Math.min(endOf(item), endOf(other)) > Math.max(item.from, other.from);
      if (shared > 15 && !together) {
        issues.push({ severity: "tip", atSec: inSeconds(other.from), itemIds: [item.id, other.id], message: `The same ${clock(shared)} of footage is shown twice.`, fix: "Fine as a callback or a replay. Otherwise slip one of them with edit_adjust_cut." });
      }
    }
  }
  const bursts = pictures
    .flatMap((item) => [
      ...(item.transitionIn && ["flash", "dip-white", "glitch"].includes(item.transitionIn.type) ? [item.from] : []),
      ...(item.kind !== "scene" && "effects" in item && item.effects?.movement === "strobe"
        ? Array.from({ length: Math.ceil(item.durationInFrames / 12) }, (_, flash) => item.from + flash * 12)
        : []),
    ])
    .sort((a, b) => a - b);
  const tooMany = bursts.findIndex((at, index) => index >= 3 && at - bursts[index - 3]! < FPS);
  if (tooMany >= 0) {
    issues.push({ severity: "error", atSec: inSeconds(bursts[tooMany - 3]!), message: "More than three flashes in one second, which can set off a seizure.", fix: "Spread them out or use a plain cut." });
  }

  // ---- Words
  let low = false;
  for (const item of texts) {
    if (item.kind !== "text") continue;
    const letters = item.text.replace(/\s+/g, " ").trim().length;
    const seconds = item.durationInFrames / FPS;
    const rate = letters / seconds;
    if (letters > 3 && rate > FASTEST_READING) {
      issues.push({ severity: "warning", atSec: inSeconds(item.from), itemIds: [item.id], message: `“${item.text.slice(0, 40)}” needs ${Math.round(rate)} characters a second. ${FASTEST_READING} is as fast as people read.`, fix: `Keep it up for ${Math.ceil((letters / 17) * 10) / 10} s or use fewer words.` });
    }
    if (item.role !== "caption" && seconds < 0.8 && letters > 3) {
      issues.push({ severity: "warning", atSec: inSeconds(item.from), itemIds: [item.id], message: `A title is up for only ${clock(item.durationInFrames)}.`, fix: "Give it at least a second, and long enough to read twice." });
    }
    if (timeline.format === "9:16" && (item.transform.y > 15 || item.transform.y < -36)) low = true;
  }
  if (low) {
    issues.push({ severity: "tip", message: "Some words sit where TikTok, Reels and Shorts put their own buttons and captions.", fix: "Keep words between 14% from the top and 35% from the bottom: y from -36 to 15 in edit_set_transform." });
  }
  const timed = texts.filter((item) => item.kind === "text").sort((a, b) => a.from - b.from);
  for (const [index, item] of timed.entries()) {
    const clash = timed.slice(index + 1).find((other) => other.from < endOf(item) - 2 && item.kind === "text" && other.kind === "text" && Math.abs(other.transform.y - item.transform.y) < 8 && Math.abs(other.transform.x - item.transform.x) < 20);
    if (clash) {
      issues.push({ severity: "warning", atSec: inSeconds(clash.from), itemIds: [item.id, clash.id], message: "Two pieces of text are on top of each other.", fix: "Move one with edit_set_transform, or end the first before the second starts." });
      break;
    }
  }

  // ---- Sound
  const heard = sounds.filter((item) => (item.kind === "audio" && item.volume > 0) || (item.kind === "video" && item.volume > 0 && !isSilencedByTiming(item)));
  const quiet = holes(heard.map((item) => ({ from: item.from, to: endOf(item) })), total).filter((gap) => gap.to - gap.from > 10);
  if (heard.length === 0) issues.push({ severity: "warning", message: "The video has no sound at all.", fix: "Add music with edit_add_music, or sound with edit_add_media." });
  else for (const gap of quiet) {
    issues.push({ severity: "warning", atSec: inSeconds(gap.from), message: `Complete silence for ${clock(gap.to - gap.from)}.`, fix: "Real silence sounds like a fault. Run the last sound on, or lay room tone or music under it, unless the silence is the point." });
  }
  for (const item of heard) {
    if (item.kind === "audio" && assetById(timeline, item.assetId)?.kind === "video" && !pictureOf(timeline, item)) {
      const near = pictures
        .flatMap((clip) => (clip.kind === "video" && clip.assetId === item.assetId && averageSpeed(clip) === averageSpeed(item) && !isSilencedByTiming(clip) ? [clip.from - clip.trimStart - (item.from - item.trimStart)] : []))
        .sort((a, b) => Math.abs(a) - Math.abs(b))[0];
      if (near && Math.abs(near) <= 20) {
        issues.push({ severity: "error", atSec: inSeconds(item.from), itemIds: [item.id], message: `This sound is ${Math.abs(near)} frames out of sync with its picture.`, fix: `edit_move it to ${inSeconds(item.from + near)} s.` });
      }
    }
  }
  const voices = heard.filter((item) => item.kind !== "audio" || (item.role !== "music" && item.role !== "sfx")).sort((a, b) => a.from - b.from);
  for (const [index, item] of voices.entries()) {
    const over = voices.slice(index + 1).find((other) => Math.min(endOf(other), endOf(item)) - Math.max(other.from, item.from) > FPS && Math.abs(endOf(other) - endOf(item)) + Math.abs(other.from - item.from) > 4);
    if (over) {
      issues.push({ severity: "tip", atSec: inSeconds(Math.max(item.from, over.from)), itemIds: [item.id, over.id], message: "Two clips' own sounds play at the same time for over a second.", fix: "If both have speech, lower one with edit_set_audio." });
      break;
    }
  }
  const music = heard.filter(isMusic);
  const lastMusic = [...music].sort((a, b) => endOf(b) - endOf(a))[0];
  if (lastMusic && endOf(lastMusic) >= total - 2 && !lastMusic.fadeOut && lastMusic.transitionOut === null) {
    issues.push({ severity: "tip", atSec: inSeconds(total), itemIds: [lastMusic.id], message: "The music stops dead at the end.", fix: "Fade it out over 1 to 2 s with edit_set_audio, or line its last hit up with the last frame." });
  }
  if (music.some((item) => !item.levels?.length && item.volume > 0.5) && voices.length > 0) {
    issues.push({ severity: "tip", itemIds: music.map((item) => item.id), message: "The music is at one level under speech.", fix: "edit_duck brings it down while people talk." });
  }

  const order = { error: 0, warning: 1, tip: 2 };
  return {
    durationSec: inSeconds(total),
    shots: row.map((item) => ({ id: item.id, name: nameOf(item), startSec: inSeconds(item.from), lengthSec: inSeconds(item.durationInFrames) })),
    cuts,
    rhythm,
    issues: issues.sort((a, b) => order[a.severity] - order[b.severity] || (a.atSec ?? 0) - (b.atSec ?? 0)),
  };
};
