import { useEffect, useRef, useState } from 'react';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { SceneController } from './SceneController';
import type { MapSceneProps } from './types';
import './scene.css';
import { configuredCitySources } from './city-sources';

export default function MapScene(props: MapSceneProps) {
  const performanceOutput = useRef<HTMLPreElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const credits = useRef<HTMLDivElement>(null);
  const controller = useRef<SceneController | null>(null);
  const initialPresentation = useRef(props.cityPresentation ?? 'photo');
  const callbacks = useRef({
    onFollowChange: props.onFollowChange,
    onRoutePoint: props.onRoutePoint,
    onIndoorPointSelect: props.onIndoorPointSelect,
    onFacilitySelect: props.onFacilitySelect,
    onSearchPinSelect: props.onSearchPinSelect,
    onRotationChange: props.onRotationChange,
    onTrainSelect: props.onTrainSelect,
    onSelect: props.onSelect,
    onStatus: props.onStatus,
    onCameraSelect: props.onCameraSelect,
    onStationSelect: props.onStationSelect,
    onIndoorVenueSelect: props.onIndoorVenueSelect,
    onRouteStationSelect: props.onRouteStationSelect,
    onBusStopSelect: props.onBusStopSelect,
    onBusAreaSelect: props.onBusAreaSelect,
  });
  const [cityLoading, setCityLoading] = useState(false);
  const [citySlow, setCitySlow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    callbacks.current = {
      onFollowChange: props.onFollowChange,
      onRoutePoint: props.onRoutePoint,
      onIndoorPointSelect: props.onIndoorPointSelect,
      onFacilitySelect: props.onFacilitySelect,
      onSearchPinSelect: props.onSearchPinSelect,
      onRotationChange: props.onRotationChange,
      onTrainSelect: props.onTrainSelect,
      onSelect: props.onSelect,
      onStatus: props.onStatus,
      onCameraSelect: props.onCameraSelect,
      onStationSelect: props.onStationSelect,
      onIndoorVenueSelect: props.onIndoorVenueSelect,
      onRouteStationSelect: props.onRouteStationSelect,
      onBusStopSelect: props.onBusStopSelect,
      onBusAreaSelect: props.onBusAreaSelect,
    };
  }, [
    props.onFollowChange,
    props.onRoutePoint,
    props.onIndoorPointSelect,
    props.onFacilitySelect,
    props.onSearchPinSelect,
    props.onRotationChange,
    props.onTrainSelect,
    props.onSelect,
    props.onStatus,
    props.onCameraSelect,
    props.onStationSelect,
    props.onIndoorVenueSelect,
    props.onRouteStationSelect,
    props.onBusStopSelect,
    props.onBusAreaSelect,
  ]);

  useEffect(() => {
    if (!host.current || !credits.current) return;
    try {
      controller.current = new SceneController(host.current, {
        onRoutePoint: (point) => callbacks.current.onRoutePoint?.(point),
        onIndoorPointSelect: (point) => callbacks.current.onIndoorPointSelect?.(point),
        onFacilitySelect: (row) => callbacks.current.onFacilitySelect?.(row),
        creditContainer: credits.current,
        onSearchPinSelect: () => callbacks.current.onSearchPinSelect?.(),
        onRotationChange: (rotated) => callbacks.current.onRotationChange?.(rotated),
        performanceOutput: performanceOutput.current ?? undefined,
        onCameraSelect: (camera) => callbacks.current.onCameraSelect?.(camera),
        onStationSelect: (selection) => callbacks.current.onStationSelect?.(selection),
        onIndoorVenueSelect: (venue) => callbacks.current.onIndoorVenueSelect?.(venue),
        onRouteStationSelect: (id) => callbacks.current.onRouteStationSelect?.(id),
        onBusAreaSelect: (area) => callbacks.current.onBusAreaSelect?.(area),
        onBusStopSelect: (stop) => callbacks.current.onBusStopSelect?.(stop),
        onTrainSelect: (arrival) => callbacks.current.onTrainSelect?.(arrival),
        onSelect: (place) => callbacks.current.onSelect(place),
        onStatus: (status) => {
          setCityLoading(Boolean(status.cityLoading));
          setCitySlow(Boolean(status.citySlow));
          callbacks.current.onStatus?.(status);
          if (!status.ready) setError(status.message);
        },
        onFollowChange: (value) => callbacks.current.onFollowChange?.(value),
        basemap: 'none',
        mapLanguage: 'en',
        tilesetUrl: import.meta.env.VITE_HK_3D_TILESET_URL || undefined,
        citySources: configuredCitySources,
        cityPresentation: initialPresentation.current,
      });
    } catch {
      const message =
        'The map needs WebGL2 graphics support. You can still search places and check their details.';
      setError(message);
      callbacks.current.onStatus?.({ ready: false, message });
    }
    return () => {
      controller.current?.dispose();
      controller.current = null;
    };
  }, []);

  useEffect(() => {
    const reader = props.readHeading;
    if (!reader) return;
    reader.current = () => controller.current?.headingDegrees() ?? 0;
    return () => {
      reader.current = null;
    };
  }, [props.readHeading]);
  useEffect(() => {
    controller.current?.setBasemap(
      import.meta.env.VITE_MAP_BASEMAP === 'none' ? 'none' : props.basemap,
      props.mapLanguage,
    );
  }, [props.basemap, props.mapLanguage]);

  useEffect(() => {
    controller.current?.setCityPresentation(props.cityPresentation ?? 'photo');
  }, [props.cityPresentation]);
  useEffect(() => {
    controller.current?.setPedestrianNetwork(props.pedestrianNetwork);
  }, [props.pedestrianNetwork]);

  useEffect(() => {
    controller.current?.setCityView(props.cityView);
  }, [props.cityView]);

  useEffect(() => {
    controller.current?.setRainfall(props.rainfall ?? null);
  }, [props.rainfall]);

  useEffect(() => {
    controller.current?.setPlaces(props.places);
  }, [props.places]);

  useEffect(() => {
    controller.current?.setIndoorVenues(props.indoorVenues ?? []);
  }, [props.indoorVenues]);

  useEffect(() => {
    controller.current?.setContextPlaces(props.contextPlaces ?? props.places);
  }, [props.contextPlaces, props.places]);
  useEffect(() => {
    controller.current?.setQuality(props.quality);
  }, [props.quality]);
  useEffect(() => {
    controller.current?.setMode(props.mode);
  }, [props.mode]);
  useEffect(() => {
    controller.current?.setTrafficCameras(props.cameras, props.selectedCamera ?? null);
  }, [props.cameras, props.selectedCamera, props.mode]);
  useEffect(() => {
    controller.current?.setBusStops(props.busStops, props.selectedBusStop ?? null);
  }, [props.busStops, props.selectedBusStop]);

  useEffect(() => {
    controller.current?.setTrainMotion(props.trainMotion ?? null);
  }, [props.trainMotion]);

  useEffect(() => {
    controller.current?.setMtrStation(props.stationSelection ?? null);
  }, [props.stationSelection, props.mode]);
  useEffect(() => {
    controller.current?.selectPlace(props.selectedPlace);
  }, [props.selectedPlace]);
  useEffect(() => {
    controller.current?.setSearchPin(props.searchPin ?? null);
  }, [props.searchPin]);

  useEffect(() => {
    controller.current?.setNavigation(props.navigation);
  }, [props.navigation]);
  useEffect(() => {
    controller.current?.setWalkingRoute(
      props.walkingRoute ?? null,
      props.walkingContext,
      props.walkingShowHidden,
      props.stationRouteView,
      props.walkingCompletedM,
    );
  }, [
    props.walkingRoute,
    props.walkingContext,
    props.walkingShowHidden,
    props.stationRouteView,
    props.walkingCompletedM,
  ]);
  useEffect(() => {
    controller.current?.setIndoorPoints(props.indoorPoints, props.indoorFloor, props.indoorLayout);
  }, [props.indoorPoints, props.indoorFloor, props.indoorLayout]);
  useEffect(() => {
    controller.current?.selectIndoorPoint(props.indoorSelectedId);
  }, [props.indoorSelectedId]);
  useEffect(() => {
    controller.current?.setFacilities(props.facilities);
  }, [props.facilities]);

  useEffect(() => {
    if (props.command?.type === 'locate' && props.command.location)
      controller.current?.locate(props.command.location);
    else if (props.command) controller.current?.command(props.command.type);
  }, [props.command]);

  useEffect(() => {
    const canvasHost = host.current;
    const obstruction = props.frameAbove ? document.querySelector(props.frameAbove) : null;
    if (!canvasHost) return;
    if (!obstruction) {
      const resize = () => controller.current?.setViewportInsets({ top: 0, bottom: 0 });
      const observer = new ResizeObserver(resize);
      observer.observe(canvasHost);
      resize();
      return () => observer.disconnect();
    }

    const footer = obstruction.classList.contains('navigation-dock')
      ? document.querySelector('.guidance-footer')
      : null;
    let frame = 0;
    const measure = () => {
      const mapBounds = canvasHost.getBoundingClientRect();
      const panelBounds = obstruction.getBoundingClientRect();
      const overlaps = panelBounds.right > mapBounds.left && panelBounds.left < mapBounds.right;
      const topBubble = obstruction.classList.contains('navigation-dock');
      controller.current?.setViewportInsets({
        top:
          topBubble && overlaps
            ? Math.max(0, panelBounds.bottom - mapBounds.top + 16)
            : Math.min(96, mapBounds.height * 0.2),
        bottom: topBubble
          ? footer
            ? Math.max(24, mapBounds.bottom - footer.getBoundingClientRect().top + 12)
            : 24
          : overlaps
            ? Math.max(0, mapBounds.bottom - panelBounds.top + 24)
            : 0,
      });
    };
    const scheduleMeasurement = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(scheduleMeasurement);
    window.addEventListener('hk-sheet-settled', scheduleMeasurement);
    observer.observe(canvasHost);
    observer.observe(obstruction);
    if (footer) observer.observe(footer);
    measure();
    return () => {
      window.removeEventListener('hk-sheet-settled', scheduleMeasurement);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [props.frameAbove, props.selectedPlace?.id, props.overlayState]);

  return (
    <div className="map-scene" data-testid="map-scene">
      <div className="map-scene__canvas" ref={host} />
      <div className="map-scene__credits" ref={credits} />
      {props.routePicking && (
        <div className="route-centre-pin" aria-hidden="true">
          ＋
        </div>
      )}
      {import.meta.env.VITE_SCENE_DIAGNOSTICS === 'true' && (
        <details className="scene-diagnostics">
          <summary>Local render diagnostics</summary>
          <pre aria-label="Scene metrics" ref={performanceOutput} />
        </details>
      )}
      {cityLoading && (
        <div className="city-loading" role="status">
          {citySlow ? '3D loading slowly…' : 'Loading 3D detail…'}
        </div>
      )}
      {error && (
        <div className="map-scene__fallback" role="status">
          <strong>Explore through the place list</strong>
          <p>{error}</p>
        </div>
      )}
    </div>
  );
}
