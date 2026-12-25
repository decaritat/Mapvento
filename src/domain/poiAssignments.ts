import type { MapPoint, ProjectFile } from './routeModel'

export function setPoiRouteAssignment(
  project: ProjectFile,
  pointId: string,
  routeId: string,
  assigned: boolean,
): ProjectFile {
  if (!project.routes.some((route) => route.id === routeId)) return project
  const point = project.points.find((item) => item.id === pointId)
  if (!point) return project
  const isAssigned = point.routeIds.includes(routeId)
  if (isAssigned === assigned) return project

  const routeIds = assigned
    ? [...point.routeIds, routeId]
    : point.routeIds.filter((id) => id !== routeId)
  return {
    ...project,
    points: project.points.map((item) => item === point ? { ...item, routeIds } : item),
  }
}

export function removePoiRouteAssignments(project: ProjectFile, routeId: string): ProjectFile {
  let changed = false
  const points: MapPoint[] = project.points.map((point) => {
    if (!point.routeIds.includes(routeId)) return point
    changed = true
    return { ...point, routeIds: point.routeIds.filter((id) => id !== routeId) }
  })
  return changed ? { ...project, points } : project
}
