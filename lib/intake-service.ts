export type PavingServiceType =
  | "New paving installation"
  | "Driveway paving"
  | "Remove and replace paving"
  | "Pool paving"
  | "Paving repairs";

function explicitlyRemovesPaving(text: string): boolean {
  const source = text.toLowerCase();
  return (
    /\b(?:remove|removing|lift|lifting|take\s+up|taking\s+up|rip\s+up|ripping\s+up)\b[\s\S]{0,60}\b(?:existing\s+)?(?:pavers?|paving)\b/i.test(source)
    || /\b(?:existing\s+)?(?:pavers?|paving)\b[\s\S]{0,60}\b(?:remove|removed|removing|lift|lifted|lifting|taken\s+up|ripped\s+up)\b/i.test(source)
  );
}

export function classifyPavingService(aiService: string | null | undefined, estimatorText: string): PavingServiceType {
  // Explicit estimator instructions outrank AI categorisation.
  if (explicitlyRemovesPaving(estimatorText)) return "Remove and replace paving";

  const combined = `${aiService ?? ""} ${estimatorText}`.toLowerCase();
  if (combined.includes("driveway")) return "Driveway paving";
  if (combined.includes("pool")) return "Pool paving";
  if (combined.includes("repair")) return "Paving repairs";
  if (combined.includes("remove") || combined.includes("replace")) return "Remove and replace paving";
  return "New paving installation";
}
