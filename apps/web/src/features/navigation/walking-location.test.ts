import { afterEach, expect, it, vi } from 'vitest';
import { watchWalkingLocation } from './walking-location';
afterEach(() => vi.useRealTimers());
it('rejects stale fixes, expires accepted fixes, and cancels late callbacks after stopping', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-17T08:00:00Z'));
  let success: PositionCallback = () => {};
  let failure: PositionErrorCallback = () => {};
  const geo = {
    watchPosition: vi.fn((ok: PositionCallback, bad: PositionErrorCallback) => {
      success = ok;
      failure = bad;
      return 42;
    }),
    clearWatch: vi.fn(),
  };
  const fix = vi.fn(),
    error = vi.fn();
  const stop = watchWalkingLocation(geo as unknown as Geolocation, fix, error);
  const position = (timestamp = Date.now()) =>
    ({
      timestamp,
      coords: { latitude: 22.28, longitude: 114.16, accuracy: 10, heading: 90, speed: 1 },
    }) as GeolocationPosition;
  success(position(Date.now() - 31000));
  expect(fix).not.toHaveBeenCalled();
  success(position());
  expect(fix).toHaveBeenLastCalledWith(expect.objectContaining({ lat: 22.28, heading: 90 }));
  vi.advanceTimersByTime(35000);
  expect(fix).toHaveBeenLastCalledWith(null);
  expect(error).toHaveBeenLastCalledWith(expect.stringContaining('GPS signal lost'));
  failure({ code: 1 } as GeolocationPositionError);
  expect(error).toHaveBeenLastCalledWith(expect.stringContaining('permission denied'));
  stop();
  expect(geo.clearWatch).toHaveBeenCalledWith(42);
  const calls = fix.mock.calls.length;
  success(position());
  expect(fix).toHaveBeenCalledTimes(calls);
});
it('does not turn a stationary course into facing direction', () => {
  vi.useFakeTimers();
  const fix = vi.fn();
  let success: PositionCallback = () => {};
  const geo = {
    watchPosition: (ok: PositionCallback) => {
      success = ok;
      return 1;
    },
    clearWatch: vi.fn(),
  };
  const stop = watchWalkingLocation(geo as unknown as Geolocation, fix, vi.fn());
  success({
    timestamp: Date.now(),
    coords: { latitude: 22.28, longitude: 114.16, accuracy: 10, heading: 90, speed: 0 },
  } as GeolocationPosition);
  expect(fix).toHaveBeenLastCalledWith(expect.objectContaining({ heading: undefined }));
  stop();
});
it('keeps fixes chronological, clears a denied fix, and recovers on a new position', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-17T08:00:00Z'));
  let success: PositionCallback = () => {};
  let failure: PositionErrorCallback = () => {};
  const geo = {
    watchPosition: (ok: PositionCallback, bad: PositionErrorCallback) => {
      success = ok;
      failure = bad;
      return 7;
    },
    clearWatch: vi.fn(),
  };
  const fix = vi.fn(),
    error = vi.fn();
  const stop = watchWalkingLocation(geo as unknown as Geolocation, fix, error);
  const position = (timestamp: number, latitude = 22.28) =>
    ({
      timestamp,
      coords: { latitude, longitude: 114.16, accuracy: 10, heading: null, speed: null },
    }) as GeolocationPosition;
  success(position(Date.now()));
  const accepted = fix.mock.calls.length;
  success(position(Date.now() - 1000));
  success(position(Date.now(), 91));
  expect(fix).toHaveBeenCalledTimes(accepted);
  failure({ code: 1 } as GeolocationPositionError);
  expect(fix).toHaveBeenLastCalledWith(null);
  vi.advanceTimersByTime(35000);
  expect(error).toHaveBeenLastCalledWith(expect.stringContaining('permission denied'));
  success(position(Date.now()));
  expect(error).toHaveBeenLastCalledWith('');
  expect(fix).toHaveBeenLastCalledWith(expect.objectContaining({ timestamp: Date.now() }));
  stop();
});

it('waits for a precise fresh origin and releases the watch after acquisition or cancellation', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-19T08:00:00Z'));
  const { requestWalkingLocation } = await import('./walking-location');
  let success: PositionCallback = () => {};
  const geo = {
    watchPosition: vi.fn((ok: PositionCallback) => {
      success = ok;
      return 9;
    }),
    clearWatch: vi.fn(),
  };
  const position = (accuracy: number, age = 0) =>
    ({
      timestamp: Date.now() - age,
      coords: { latitude: 22.28, longitude: 114.16, accuracy, speed: 0, heading: null },
    }) as GeolocationPosition;
  const result = requestWalkingLocation(geo as unknown as Geolocation);
  let acquired = false;
  void result.then(() => {
    acquired = true;
  });
  success(position(800));
  success(position(10, 20000));
  await Promise.resolve();
  expect(acquired).toBe(false);
  success(position(15));
  await expect(result).resolves.toMatchObject({ accuracy: 15 });
  expect(geo.clearWatch).toHaveBeenCalledExactlyOnceWith(9);
  const controller = new AbortController();
  const cancelled = requestWalkingLocation(geo as unknown as Geolocation, controller.signal);
  const rejected = expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
  controller.abort();
  await rejected;
  expect(geo.clearWatch).toHaveBeenCalledTimes(2);
});

it('ends an imprecise origin acquisition with an actionable error instead of routing from it', async () => {
  vi.useFakeTimers();
  const { requestWalkingLocation } = await import('./walking-location');
  const clearWatch = vi.fn();
  const result = requestWalkingLocation({
    watchPosition: () => 3,
    clearWatch,
  } as unknown as Geolocation);
  const rejected = expect(result).rejects.toThrow('choose a starting point');
  await vi.advanceTimersByTimeAsync(20000);
  await rejected;
  expect(clearWatch).toHaveBeenCalledExactlyOnceWith(3);
  expect(vi.getTimerCount()).toBe(0);
});
it('holds an isolated jump but accepts two consistent fixes at a new location', () => {
  vi.useFakeTimers();
  let send: PositionCallback = () => {};
  const geo = {
    watchPosition: (fn: PositionCallback) => {
      send = fn;
      return 1;
    },
    clearWatch: vi.fn(),
  };
  const fix = vi.fn(),
    error = vi.fn();
  const stop = watchWalkingLocation(geo as unknown as Geolocation, fix, error);
  const read = (latitude: number) => {
    vi.advanceTimersByTime(1000);
    send({
      timestamp: Date.now(),
      coords: { latitude, longitude: 114.16, accuracy: 8 },
    } as GeolocationPosition);
  };
  read(22.28);
  read(22.29);
  expect(fix).toHaveBeenCalledTimes(1);
  expect(error).toHaveBeenLastCalledWith(expect.stringContaining('jump'));
  read(22.28001);
  read(22.29);
  read(22.29001);
  expect(fix).toHaveBeenCalledTimes(3);
  expect(fix).toHaveBeenLastCalledWith(expect.objectContaining({ lat: 22.29001 }));
  stop();
});
