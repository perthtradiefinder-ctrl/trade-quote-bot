export type PaverBorderPlan = {
  totalAreaM2: string;
  borderRunM: string;
  courseWidthMm: string;
  courses: string;
  borderAreaM2: string;
  mainFieldAreaM2: string;
};

function parsePositive(value: string, label: string): number {
  if (!/^(0|[1-9][0-9]*)(?:\.[0-9]{1,5})?$/.test(value.trim())) throw new Error(`${label} is invalid`);
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error(`${label} must be greater than zero`);
  return number;
}

function parseCourses(value: string): number {
  if (!/^[1-9][0-9]?$/.test(value.trim())) throw new Error("Border courses must be a whole number from 1 to 99");
  return Number(value);
}

function trim(value: number, decimals = 5): string {
  return value.toFixed(decimals).replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}

export function calculatePaverBorderPlan(totalAreaM2: string, borderRunM: string, courseWidthMm: string, courses = "1"): PaverBorderPlan {
  const totalArea = parsePositive(totalAreaM2, "Total paving area");
  const borderRun = parsePositive(borderRunM, "Border run");
  const courseWidth = parsePositive(courseWidthMm, "Border course width");
  const courseCount = parseCourses(courses);

  const borderArea = borderRun * (courseWidth / 1000) * courseCount;
  if (borderArea >= totalArea) throw new Error("Border area must be less than the total paving area");

  return {
    totalAreaM2: trim(totalArea),
    borderRunM: trim(borderRun),
    courseWidthMm: trim(courseWidth),
    courses: String(courseCount),
    borderAreaM2: trim(borderArea),
    mainFieldAreaM2: trim(totalArea - borderArea),
  };
}
