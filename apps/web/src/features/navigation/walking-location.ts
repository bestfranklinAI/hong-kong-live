import { canGuideFrom } from '../../shared/location-quality';
import type { LocationFix } from '../../scene/UserLocation';

function plausible(a: LocationFix, b: LocationFix) {
  const elapsed = Math.max(0, ((b.timestamp ?? 0) - (a.timestamp ?? 0)) / 1000);
  const metres =
    111195 * Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180));
  return metres <= Math.max(25, a.accuracy + b.accuracy) + elapsed * 4;
}

/** One cancellable GPS subscription. Expired fixes never keep the camera moving. */
export function watchWalkingLocation(
  geolocation: Geolocation,
  onFix: (fix: LocationFix | null) => void,
  onError: (message: string) => void,
  now = Date.now,
) {
  let anchor: LocationFix | undefined;
  let suspect: LocationFix | undefined;
  let live = true,
    lastAt: number | undefined,
    newestAt: number | undefined,
    watch: number;
  try {
    watch = geolocation.watchPosition(
      ({ coords, timestamp }) => {
        if (
          !live ||
          !Number.isFinite(coords.latitude) ||
          !Number.isFinite(coords.longitude) ||
          Math.abs(coords.latitude) > 90 ||
          Math.abs(coords.longitude) > 180 ||
          !Number.isFinite(coords.accuracy) ||
          coords.accuracy < 0 ||
          !Number.isFinite(timestamp) ||
          now() - timestamp > 30000 ||
          timestamp - now() > 2000 ||
          (newestAt !== undefined && timestamp < newestAt)
        )
          return;
        newestAt = timestamp;
        const next: LocationFix = {
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: coords.accuracy,
          timestamp,
          heading:
            coords.heading !== null && Number.isFinite(coords.heading) && (coords.speed ?? 0) > 0.5
              ? coords.heading
              : undefined,
        };
        // A single reflected GPS fix between towers must not advance the route.
        // Accept a genuine relocation after a second independent, nearby reading.
        if (
          anchor &&
          canGuideFrom(next) &&
          timestamp - (anchor.timestamp ?? 0) < 15000 &&
          !plausible(anchor, next)
        ) {
          if (!suspect || timestamp == suspect.timestamp || !plausible(suspect, next)) {
            suspect = next;
            onError('Checking a location jump…');
            return;
          }
        }
        suspect = undefined;
        if (canGuideFrom(next)) anchor = next;
        lastAt = timestamp;
        onError('');
        onFix(next);
      },
      (error) => {
        if (live) {
          // A denied permission invalidates the old position immediately, not at expiry.
          if (error.code === 1) {
            anchor = suspect = undefined;
            lastAt = undefined;
            onFix(null);
          }
          onError(
            error.code === 1
              ? 'Location permission denied. Enable it to follow your walk.'
              : 'Waiting for a GPS signal…',
          );
        }
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 },
    );
  } catch {
    onError('Location unavailable. Check browser permission.');
    return () => {
      live = false;
    };
  }
  const timer = setInterval(() => {
    if (live && lastAt !== undefined && now() - lastAt > 30000) {
      lastAt = undefined;
      onFix(null);
      onError('GPS signal lost. Waiting to reconnect…');
    }
  }, 5000);
  return () => {
    live = false;
    geolocation.clearWatch(watch);
    clearInterval(timer);
  };
}

/** Wait for a fresh, usable origin instead of routing from the first coarse estimate. */
export function requestWalkingLocation(geolocation: Geolocation, signal?: AbortSignal) {
  return new Promise<LocationFix>((resolve, reject) => {
    let stop = () => {};
    let settled = false;
    const finish = (fix?: LocationFix, error?: Error) => {
      if (settled) return;
      settled = true;
      stop();
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (fix) resolve(fix);
      else reject(error);
    };
    const abort = () => finish(undefined, new DOMException('Location cancelled', 'AbortError'));
    const timer = setTimeout(
      () =>
        finish(
          undefined,
          new Error('Location is still imprecise. Try outdoors or choose a starting point.'),
        ),
      20000,
    );
    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener('abort', abort, { once: true });
    stop = watchWalkingLocation(
      geolocation,
      (fix) => {
        if (canGuideFrom(fix) && fix && Date.now() - (fix.timestamp ?? 0) <= 10000) finish(fix);
      },
      (message) => {
        if (/permission denied|unavailable/i.test(message)) finish(undefined, new Error(message));
      },
    );
    // Some implementations can deliver an immediate cached position.
    if (settled) stop();
  });
}
