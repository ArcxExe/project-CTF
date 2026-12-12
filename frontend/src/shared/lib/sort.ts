export const compareStudentNames = (a?: string | null, b?: string | null): number =>
  (a ?? "").trim().localeCompare((b ?? "").trim(), "ru", { sensitivity: "accent" });
