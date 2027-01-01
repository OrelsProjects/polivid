/** A tool call as an agent would make it. Clip ids are stand-ins: A is the earlier clip, B the one after it. */
export interface PlaybookCall {
  tool: string;
  args: Record<string, unknown>;
}

export interface PlaybookTable {
  head: string[];
  rows: string[][];
}

export interface PlaybookEntry {
  /** Unique across the whole playbook. Used in links and by read_editing_playbook. */
  id: string;
  title: string;
  /** Other names people use for it. */
  also?: string[];
  level: "basic" | "advanced";
  what: string;
  /** What the viewer feels. */
  feel?: string;
  use?: string;
  avoid?: string;
  /** Steps, in order. */
  how?: string[];
  /** Real calls. A test checks every one against the tool's own arguments. */
  calls?: PlaybookCall[];
  timing?: string;
  mistakes?: string[];
  example?: string;
  points?: string[];
  table?: PlaybookTable;
  /** Where a fact comes from, when it is measured or published. */
  basis?: string;
  related?: string[];
}

export interface PlaybookChapter {
  id: string;
  title: string;
  intro: string;
  entries: PlaybookEntry[];
}
