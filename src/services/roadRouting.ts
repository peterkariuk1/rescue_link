import { getMapProviderConfig } from '@/services/mapProviders';
export { estimateArrivalMinutes } from '@/services/arrivalEstimate';

export interface RoadRoute {
  coordinates: [number, number][]; // Leaflet latitude, longitude order
  distanceMeters: number;
  durationSeconds: number;
}

interface OsrmResponse {
  code?: string;
  routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
}

export async function getDrivingRoute(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }): Promise<RoadRoute> {
  const { routingUrl } = await getMapProviderConfig();
  const url = `${routingUrl}/route/v1/driving/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=full&geometries=geojson`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('The routing service is unavailable. The destination is still available.');
  const data = await response.json() as OsrmResponse;
  const route = data.code === 'Ok' ? data.routes?.[0] : undefined;
  if (!route || !route.geometry?.coordinates?.length || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
    throw new Error('No drivable road route was returned. The destination is still available.');
  }
  return { coordinates: route.geometry.coordinates.map(([longitude, latitude]) => [latitude, longitude]), distanceMeters: route.distance, durationSeconds: route.duration };
}

export const formatDistance = (meters: number) => meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
export const formatDuration = (seconds: number) => {
  const minutes = Math.round(seconds / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
};
