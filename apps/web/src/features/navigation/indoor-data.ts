import { indoorLayoutSchema, indoorPointsSchema } from '@hk/contracts';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { getJson } from '../live/queries';
import type { JourneyStep } from './journey-steps';
import type { StationRouteContext } from '@hk/contracts';

export function planQueries(venue: string, kind: 'station' | 'building') {
  const base = `/api/v1/routes/indoor/${kind === 'station' ? 'stations' : 'buildings'}/${venue}`;
  const common = { staleTime: 21600000, retry: 1 };
  return {
    points: queryOptions({
      ...common,
      queryKey: ['indoor-points', venue, kind],
      queryFn: async ({ signal }) =>
        indoorPointsSchema.parse(await getJson(`${base}/points`, signal)),
    }),
    layout: queryOptions({
      ...common,
      queryKey: ['indoor-layout', venue, kind],
      queryFn: async ({ signal }) =>
        indoorLayoutSchema.parse(await getJson(`${base}/layout`, signal)),
    }),
  };
}

// Only warm the current or immediately upcoming venue. Query observers share
// requests with the actual plan and cancel if the journey changes.
export function useUpcomingPlan(
  steps: JourneyStep[],
  index: number,
  contexts: StationRouteContext[],
  active: boolean,
) {
  const target = steps[index]?.map ?? steps[index + 1]?.map;
  const venue = contexts.find((c) => c.venue.id === target?.venueId)?.venue;
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  const enabled =
    active && !!venue && !connection?.saveData && !connection?.effectiveType?.includes('2g');
  const queries = planQueries(venue?.id ?? '', venue?.kind ?? 'station');
  useQuery({ ...queries.points, enabled, retry: false });
  useQuery({ ...queries.layout, enabled, retry: false });
}
