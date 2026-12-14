export const DEFAULT_CTF_NORM = 40;
export const MIN_CTF_NORM = 1;
export const MAX_CTF_NORM = 100000;

export function formatCtfNormRange(
  norms: Array<number | null | undefined>,
  fallback: number = DEFAULT_CTF_NORM,
): { label: string; singleNorm: number | null } {
  const valid = Array.from(
    new Set(
      norms
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= MIN_CTF_NORM && n <= MAX_CTF_NORM),
    ),
  ).sort((a, b) => a - b);

  if (valid.length === 0) {
    return { label: String(fallback), singleNorm: fallback };
  }
  if (valid.length === 1) {
    return { label: String(valid[0]), singleNorm: valid[0] };
  }
  return { label: `${valid[0]}–${valid[valid.length - 1]}`, singleNorm: null };
}
