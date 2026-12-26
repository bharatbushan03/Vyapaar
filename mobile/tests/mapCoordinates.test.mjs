import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pointToWorld, worldToPoint} from '../mapCoordinates.ts';

test('map coordinates round-trip at city scale and wrap across the date line', () => {
  const world = 256 * 2 ** 16;
  const location = {latitude: 32.7, longitude: 74.85};
  const projected = pointToWorld(location, world);
  const result = worldToPoint(projected.x, projected.y, world);
  assert.ok(Math.abs(result.latitude - location.latitude) < 1e-8);
  assert.ok(Math.abs(result.longitude - location.longitude) < 1e-8);
  assert.ok(Math.abs(worldToPoint(world + 10, 0, world).longitude - (-180 + 10 / world * 360)) < 1e-9);
});
