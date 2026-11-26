export function estimateArrivalMinutes(distanceMeters: number): number | null {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return null;
  return Math.max(1, Math.ceil((distanceMeters / 1000 / 80) * 60));
}
