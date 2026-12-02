const svgNamespace = 'http://www.w3.org/2000/svg'

export function createNorthArrowSvg(): SVGSVGElement {
  const svg = document.createElementNS(svgNamespace, 'svg')
  svg.setAttribute('width', '35')
  svg.setAttribute('height', '35')
  svg.setAttribute('viewBox', '0 0 40 40')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.4')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('class', 'north-arrow-svg')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', 'Norden')
  svg.setAttribute('focusable', 'false')

  const background = document.createElementNS(svgNamespace, 'circle')
  background.setAttribute('cx', '20')
  background.setAttribute('cy', '22')
  background.setAttribute('r', '16')
  background.setAttribute('fill', 'rgba(255, 255, 255, 0.8)')
  background.setAttribute('stroke', 'none')
  svg.append(background)

  const paths = [
    { d: 'M17 7.5V1L23 7.5V1' },
    { d: 'M16 6.5A16 16 0 1 0 24 6.5' },
    { d: 'M4 20.5L1.5 22L4 23.5M36 20.5L38.5 22L36 23.5M18.5 38L20 39L21.5 38', fill: 'currentColor' },
    { d: 'M20 11L10 30L20 26Z' },
    { d: 'M20 11L30 30L20 26Z', fill: 'currentColor' },
  ]
  for (const { d, fill } of paths) {
    const path = document.createElementNS(svgNamespace, 'path')
    path.setAttribute('d', d)
    if (fill) path.setAttribute('fill', fill)
    svg.append(path)
  }

  return svg
}
