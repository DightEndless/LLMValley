/** Standing silhouette height, including hair and ears. Preserve custom stature. */
export function sceneHeight(map: string | undefined, stature = 1.85): number | undefined {
  const standard = map === "town" ? 1.22 : map === "house" || map?.startsWith("in_") ? 2.00 : undefined;
  return standard === undefined ? undefined : standard * (stature / 1.85);
}
