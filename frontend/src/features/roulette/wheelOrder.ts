/** American wheel order for animation index lookup. */
export const AMERICAN_WHEEL_ORDER = [
  "0", "28", "9", "26", "30", "11", "7", "20", "32", "17", "5", "22", "34", "15", "3", "24", "36", "13", "1",
  "00", "27", "10", "25", "29", "12", "8", "19", "31", "18", "6", "21", "33", "16", "4", "23", "35", "14", "2",
] as const;

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export function pocketColor(code: string): "red" | "black" | "green" {
  if (code === "0" || code === "00") return "green";
  return RED.has(Number(code)) ? "red" : "black";
}

export function pocketIndex(code: string): number {
  const i = AMERICAN_WHEEL_ORDER.indexOf(code as (typeof AMERICAN_WHEEL_ORDER)[number]);
  return i >= 0 ? i : 0;
}