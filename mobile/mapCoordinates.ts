import type {Point} from './shopLocations';

const maximumLatitude = 85.05112878;

export function pointToWorld(point: Point, worldSize: number) {
  const latitude = Math.max(-maximumLatitude, Math.min(maximumLatitude, point.latitude));
  const radians = latitude * Math.PI / 180;
  return {
    x: (point.longitude + 180) / 360 * worldSize,
    y: (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 * worldSize,
  };
}

export function worldToPoint(x: number, y: number, worldSize: number): Point {
  const wrappedX = ((x % worldSize) + worldSize) % worldSize;
  const boundedY = Math.max(0, Math.min(worldSize, y));
  const latitude = Math.atan(Math.sinh(Math.PI * (1 - 2 * boundedY / worldSize))) * 180 / Math.PI;
  return {latitude, longitude: wrappedX / worldSize * 360 - 180};
}
