import { readFile, writeFile } from "node:fs/promises";

const path = "src/pages/NewQuotePage.tsx";
let source = await readFile(path, "utf8");

function replaceOnce(oldText, newText, label) {
  const first = source.indexOf(oldText);
  if (first < 0) throw new Error(`Patch target not found: ${label}`);
  if (source.indexOf(oldText, first + oldText.length) >= 0) throw new Error(`Patch target is not unique: ${label}`);
  source = source.slice(0, first) + newText + source.slice(first + oldText.length);
}

replaceOnce(
  'const STEPS = ["Job", "Measurements", "Materials", "Labour & equipment", "Review"] as const;',
  'const STEPS = ["Job", "Measure", "Materials", "Labour", "Review"] as const;',
  "mobile step labels",
);

replaceOnce(
  '    const value = labelMatch[1].trim();\n    return value.charAt(0).toUpperCase() + value.slice(1);',
  '    const value = labelMatch[1].trim().replace(/^\\d+(?:\\.\\d+)?\\s*mm\\s+/i, "");\n    return value.charAt(0).toUpperCase() + value.slice(1);',
  "material depth prefix cleanup",
);

replaceOnce(
  '  const operationalContext = confirmedIntakeContext || [selectedJob?.description, selectedJob?.site_notes].filter(Boolean).join("\\n");',
  '  const operationalContext = [confirmedIntakeContext, selectedJob?.description, selectedJob?.site_notes].filter(Boolean).join("\\n");',
  "combined operational context",
);

await writeFile(path, source);
console.log("Applied material context and mobile step fixes.");
