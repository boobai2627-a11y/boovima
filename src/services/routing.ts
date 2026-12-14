import { ENV_CONFIG } from '../config/env';

export interface RouteInstruction {
  text: string;
  distanceMeters: number;
}

export interface RoadRoute {
  coordinates: [number, number][];
  distanceMeters: number;
  durationSeconds: number;
  instructions: RouteInstruction[];
}

interface RoutingResponse {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
    geometry?: { coordinates?: [number, number][] };
    legs?: Array<{
      steps?: Array<{
        distance?: number;
        maneuver?: { instruction?: string };
        name?: string;
      }>;
    }>;
  }>;
}

export async function fetchRoadRoute(
  start: { lat: number; lon: number },
  end: { lat: number; lon: number },
): Promise<RoadRoute> {
  const coordinates = `${start.lon},${start.lat};${end.lon},${end.lat}`;
  const params = new URLSearchParams({
    overview: 'full',
    geometries: 'geojson',
    steps: 'true',
  });
  const response = await fetch(
    `${ENV_CONFIG.routingEndpoint}/route/v1/driving/${coordinates}?${params}`,
    { headers: { Accept: 'application/json' } },
  );

  if (!response.ok) {
    throw new Error(`Road routing failed (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as RoutingResponse;
  const route = data.routes?.[0];
  const geometry = route?.geometry?.coordinates;
  if (
    data.code !== 'Ok' ||
    !route ||
    !geometry ||
    geometry.length < 2 ||
    !Number.isFinite(route.distance) ||
    !Number.isFinite(route.duration)
  ) {
    throw new Error('The routing service returned no usable road route.');
  }

  const coordinatesLatLon = geometry.map(
    ([lon, lat]) => [lat, lon] as [number, number],
  );
  const instructions =
    route.legs?.flatMap((leg) =>
      (leg.steps ?? [])
        .map((step) => {
          const text =
            step.maneuver?.instruction?.trim() ||
            (step.name ? `Continue on ${step.name}` : 'Continue on the route');
          return {
            text,
            distanceMeters: Number.isFinite(step.distance)
              ? Math.round(step.distance!)
              : 0,
          };
        })
        .filter((step) => step.text.length > 0),
    ) ?? [];

  return {
    coordinates: coordinatesLatLon,
    distanceMeters: Math.round(route.distance!),
    durationSeconds: Math.round(route.duration!),
    instructions,
  };
}
