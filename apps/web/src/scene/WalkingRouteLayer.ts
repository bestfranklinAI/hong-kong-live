import {
  PrimitiveCollection,
  Primitive,
  GeometryInstance,
  PolylineGeometry,
  PolylineMaterialAppearance,
  ArcType,
  Material,
  Color,
  Cartesian3,
  BoundingSphere,
  HeadingPitchRange,
  PointPrimitiveCollection,
  type CesiumWidget,
} from 'cesium';
import { routePaintRuns } from './route-paint-runs';
import type { StationRouteView, WalkingRoute } from '@hk/contracts';

/** Split at unknown heights; never bridge a gap with an invented elevation. */
export function routeDisplayPaths(route: WalkingRoute, sourceHeights: boolean) {
  const paths: number[][][] = [];
  for (const path of route.paths) {
    let run: number[][] = [];
    const flush = () => {
      if (run.length > 1) paths.push(run);
      run = [];
    };
    for (const [lng, lat, z] of path) {
      if (sourceHeights && z === null) flush();
      else run.push([lng, lat, sourceHeights ? z! : 3]);
    }
    flush();
  }
  return paths;
}

export class WalkingRouteLayer {
  private lines: PrimitiveCollection;
  private points: PointPrimitiveCollection;
  private previousRoute: WalkingRoute | null = null;
  private previous3d = false;
  private previousCompletedM = 0;
  private previousHidden = false;
  private previousView?: StationRouteView;
  private sphere?: BoundingSphere;
  constructor(
    private widget: CesiumWidget,
    private frameTarget?: (
      centre: Cartesian3,
      pitch: number,
      range: number,
      duration: number,
      heading: number,
    ) => boolean,
  ) {
    this.lines = widget.scene.primitives.add(new PrimitiveCollection());
    this.points = widget.scene.primitives.add(new PointPrimitiveCollection());
  }
  set(
    route: WalkingRoute | null,
    sourceHeights = false,
    showHidden = false,
    frameOnChange = true,
    stationView?: StationRouteView,
    completedM = 0,
  ) {
    if (
      route === this.previousRoute &&
      sourceHeights === this.previous3d &&
      showHidden === this.previousHidden &&
      stationView === this.previousView &&
      // GPS jitter should not rebuild every Cesium primitive. This tolerance
      // applies only to paint, never to step selection or route matching.
      (completedM === this.previousCompletedM ||
        (completedM > this.previousCompletedM && completedM - this.previousCompletedM < 2))
    )
      return;
    const reframe = route !== this.previousRoute || sourceHeights !== this.previous3d;
    this.previousRoute = route;
    this.previous3d = sourceHeights;
    this.previousHidden = showHidden;
    this.previousView = stationView;
    this.previousCompletedM = completedM;
    this.lines.removeAll();
    this.points.removeAll();
    if (!route) this.sphere = undefined;
    if (route) {
      const all: Cartesian3[] = [];
      for (const { path, station, completed } of routePaintRuns(
        route,
        sourceHeights,
        stationView,
        completedM,
      )) {
        const positions = path.map(([lng, lat, z]) => Cartesian3.fromDegrees(lng, lat, z));
        all.push(...positions);
        this.lines.add(
          new Primitive({
            geometryInstances: new GeometryInstance({
              geometry: new PolylineGeometry({
                positions,
                width: station ? 6 : sourceHeights ? 9 : 7,
                arcType: ArcType.NONE,
                vertexFormat: PolylineMaterialAppearance.VERTEX_FORMAT,
              }),
            }),
            appearance: new PolylineMaterialAppearance({
              material: completed
                ? Material.fromType('PolylineDash', {
                    color: Color.fromCssColorString('#7caaa0'),
                    gapColor: Color.TRANSPARENT,
                    dashLength: 12,
                    dashPattern: 255,
                  })
                : Material.fromType('PolylineOutline', {
                    color: Color.fromCssColorString(station ? '#5351ad' : '#147d73').withAlpha(
                      station ? 0.94 : 1,
                    ),
                    outlineColor: Color.WHITE.withAlpha(station ? 0.86 : 1),
                    outlineWidth: 2,
                  }),
            }),
            depthFailAppearance:
              sourceHeights && showHidden
                ? // Preserve route contrast through dense buildings without changing its heights.
                  new PolylineMaterialAppearance({
                    material: completed
                      ? Material.fromType('PolylineDash', {
                          color: Color.fromCssColorString('#7caaa0'),
                          gapColor: Color.TRANSPARENT,
                          dashLength: 12,
                          dashPattern: 255,
                        })
                      : Material.fromType('PolylineOutline', {
                          color: Color.fromCssColorString(
                            station ? '#5351ad' : '#008c7b',
                          ).withAlpha(station ? 0.86 : 1),
                          outlineColor: Color.WHITE.withAlpha(station ? 0.75 : 1),
                          outlineWidth: 2,
                        }),
                  })
                : undefined,
            asynchronous: false,
          }),
        );
      }
      // Mark actual route endpoints, not the ends of runs split by unknown heights.
      for (const [i, point] of [route.paths[0][0], route.paths.at(-1)!.at(-1)!].entries()) {
        const [lng, lat, z] = point;
        if (sourceHeights && z === null) continue;
        this.points.add({
          position: Cartesian3.fromDegrees(lng, lat, sourceHeights ? z! : 3),
          pixelSize: 14,
          color: Color.fromCssColorString(i ? '#ee704f' : '#147d73'),
          outlineColor: Color.WHITE,
          outlineWidth: 2,
          disableDepthTestDistance: !sourceHeights || showHidden ? Infinity : 0,
        });
      }
      this.sphere = all.length ? BoundingSphere.fromPoints(all) : undefined;
      if (reframe && frameOnChange) this.frame(true);
    }
    this.widget.scene.requestRender();
  }
  frame(animate = false) {
    const sphere = this.sphere;
    if (!sphere || !this.previousRoute) return;
    const pitch = this.previous3d ? -Math.PI / 3 : -Math.PI / 2;
    const aspect = Math.max(
      1,
      (this.widget.canvas?.clientHeight ?? 1) / Math.max(1, this.widget.canvas?.clientWidth ?? 1),
    );
    // Portrait views have a narrower horizontal FOV; a vertical-only fit clips route ends.
    const range = Math.max(350, sphere.radius * 4 * aspect);
    const start = this.previousRoute.paths[0][0];
    const end = this.previousRoute.paths.at(-1)!.at(-1)!;
    const heading = Math.atan2(
      (end[0] - start[0]) * Math.cos((start[1] * Math.PI) / 180),
      end[1] - start[1],
    );
    const reduceMotion =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = animate && !reduceMotion ? 0.7 : 0;
    if (this.frameTarget?.(sphere.center, pitch, range, duration, heading)) return;
    this.widget.camera.flyToBoundingSphere(sphere, {
      duration,
      offset: new HeadingPitchRange(heading, pitch, range),
    });
  }
  dispose() {
    this.widget.scene.primitives.remove(this.lines);
    this.widget.scene.primitives.remove(this.points);
  }
}
