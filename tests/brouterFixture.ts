export function brouterFixture(coordinates: unknown, type = 'LineString') {
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', geometry: { type, coordinates } }],
  }
}
