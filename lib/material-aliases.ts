export type MaterialAliasSlot = "paver" | "base" | "bedding";

export type MaterialAliasItem = {
  item_name: string;
  item_type: string;
  unit_code: string;
  match_aliases: string[] | null;
};

export type MaterialAliasResolution = {
  matches: Partial<Record<MaterialAliasSlot, string>>;
  ambiguousSlots: MaterialAliasSlot[];
};

function canonical(value: string): string {
  return value
    .toLowerCase()
    .replace(/m²/g, "m2")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsPhrase(text: string, phrase: string): boolean {
  const haystack = ` ${canonical(text)} `;
  const needle = canonical(phrase);
  return needle.length >= 2 && haystack.includes(` ${needle} `);
}

function slotFor(item: MaterialAliasItem): MaterialAliasSlot | null {
  const name = canonical(item.item_name);
  if (item.item_type !== "material") return null;
  if (/\bbedding\b/.test(name)) return "bedding";
  if (item.unit_code === "tonne" || /\b(?:roadbase|crackerdust|base material)\b/.test(name)) return "base";
  if ((item.unit_code === "m2" || item.unit_code === "each") && /\b(?:paver|pavers|pave|flagstone|brick)\b/.test(name)) return "paver";
  return null;
}

export function resolveMaterialAliases(items: MaterialAliasItem[], text: string): MaterialAliasResolution {
  const candidates = new Map<MaterialAliasSlot, Set<string>>();
  for (const item of items) {
    const slot = slotFor(item);
    if (!slot) continue;
    const aliases = Array.isArray(item.match_aliases) ? item.match_aliases : [];
    if (!aliases.some((alias) => containsPhrase(text, alias))) continue;
    const slotItems = candidates.get(slot) ?? new Set<string>();
    slotItems.add(item.item_name);
    candidates.set(slot, slotItems);
  }

  const matches: Partial<Record<MaterialAliasSlot, string>> = {};
  const ambiguousSlots: MaterialAliasSlot[] = [];
  for (const slot of ["paver", "base", "bedding"] as const) {
    const names = [...(candidates.get(slot) ?? [])];
    if (names.length === 1) matches[slot] = names[0];
    if (names.length > 1) ambiguousSlots.push(slot);
  }
  return { matches, ambiguousSlots };
}

export function applyMaterialAliasNotes(existingNotes: unknown, resolution: MaterialAliasResolution): string | null {
  const lines = typeof existingNotes === "string" && existingNotes.trim() ? [existingNotes.trim()] : [];
  if (resolution.matches.paver) lines.push(`Paver product: ${resolution.matches.paver}`);
  if (resolution.matches.base) lines.push(`Base: ${resolution.matches.base}`);
  if (resolution.matches.bedding) lines.push(`Bedding: ${resolution.matches.bedding}`);
  return lines.length ? [...new Set(lines)].join("\n") : null;
}
