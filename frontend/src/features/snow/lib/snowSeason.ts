export function isSnowSeason(date: Date = new Date()): boolean {
  const month = date.getMonth();
  return month === 11 || month === 0;
}

export function getSnowSeasonKey(date: Date = new Date()): string | null {
  const month = date.getMonth();
  const year = date.getFullYear();

  if (month === 11) {
    return `${year}-${year + 1}`;
  }
  if (month === 0) {
    return `${year - 1}-${year}`;
  }
  return null;
}
