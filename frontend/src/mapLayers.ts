import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl';
import {
  ALTURA_PADRAO_POR_TIPO,
  ALTURA_PAVIMENTO_M,
  coresPorTema,
  FONTE_PONTO,
  TIPOS_ORDEM,
  type Theme,
} from './constants';
import {
  allBuildingsUrl,
  DOT_MIN_ZOOM,
  fadeRamp,
  FOOTPRINT_MAX_ZOOM,
  FOOTPRINT_MIN_ZOOM,
  navigableBounds,
  overviewColorExpression,
  overviewCountExpression,
  OVERVIEW_LEVELS,
  overviewUrl,
  type MapMeta,
} from './mapTiles';

// Mapa base vetorial, gratuito e sem chave (openfreemap.org).
// Positron para o tema claro e Dark Matter para o escuro.
export const BASEMAP_URL_DARK = 'https://tiles.openfreemap.org/styles/dark';
export const BASEMAP_URL_BRIGHT = 'https://tiles.openfreemap.org/styles/positron';
export const BASEMAP_URL = BASEMAP_URL_DARK;

export function basemapUrl(theme: Theme = 'dark'): string {
  return theme === 'light' ? BASEMAP_URL_BRIGHT : BASEMAP_URL_DARK;
}

export const SELECTED_AURA = 'selected-aura';
export const SELECTED_GLOW = 'selected-glow';
export const SELECTED_LAYER = 'selected-building-3d';
export const SELECTED_OUTLINE = 'selected-outline';
export const HOVER_GLOW = 'hover-glow';
export const HOVER_FILL = 'hover-fill';
export const HOVER_LAYER = 'hover-outline';
export const HOVER_EXTRUSION = 'hover-building-3d';
export const SHADOW_LAYER = 'buildings-shadow';
export const FILL_LAYER = 'buildings-fill';
export const OUTLINE_LAYER = 'buildings-outline';
export const DOT_LAYER = 'buildings-dots';
export const EXTRUSION_LAYER = 'buildings-3d';
export const ROOF_RIM_LAYER = 'buildings-rim';
export const TERRAIN_SOURCE = 'terrain-dem';
export const BASEMAP_GRID_LAYER = 'basemap-glass-grid';
export const HILLSHADE_LAYER = 'basemap-hillshade';
export const WATER_SHEEN_LAYER = 'basemap-water-sheen';
export const WATER_SHORELINE_GLOW = 'basemap-water-glow';
export const WATER_SHORELINE_RIM = 'basemap-water-rim';
export const WATERWAY_GLOW = 'basemap-waterway-glow';
export const ROAD_GLOW_LAYER = 'basemap-road-glow';
export const FOCUS_MASK_SOURCE = 'focus-mask';
export const FOCUS_MASK_FILL = 'focus-mask-fill';
export const FOCUS_MASK_EDGE = 'focus-mask-edge';
export const overviewId = (level: number) => `overview-${level}`;
export const overviewOutlineId = (level: number) => `overview-outline-${level}`;
export const OVERVIEW_LAYERS = OVERVIEW_LEVELS.map(({ level }) => overviewId(level));
export const OVERVIEW_OUTLINE_LAYERS = OVERVIEW_LEVELS.map(({ level }) => overviewOutlineId(level));
export const CLICKABLE_LAYERS = [SELECTED_LAYER, EXTRUSION_LAYER, FILL_LAYER];

const PATTERN_GRID = 'glass-canvas-grid';
const PATTERN_WATER = 'glass-water-caustic';

export function colorByTipo(tipo: unknown, theme: Theme = 'dark'): ExpressionSpecification {
  const cores = coresPorTema(theme);
  return ['match', tipo, ...TIPOS_ORDEM.flatMap((t) => [t, cores[t]]), cores.desconhecido] as any;
}

/** Mesma regra de alturaDoPredio (constants.ts), como expressão do mapa. */
const heightExpression: any = ['case',
  ['>', ['coalesce', ['get', 'num_pavimentos'], 0], 0],
  ['*', ['get', 'num_pavimentos'], ALTURA_PAVIMENTO_M],
  ['match', ['get', 'tipo'], ...TIPOS_ORDEM.flatMap((t) => [t, ALTURA_PADRAO_POR_TIPO[t]]), ALTURA_PADRAO_POR_TIPO.desconhecido],
];

const zoomGrownHeight: any = [
  'interpolate',
  ['linear'],
  ['zoom'],
  FOOTPRINT_MIN_ZOOM,
  0,
  FOOTPRINT_MIN_ZOOM + 1,
  heightExpression,
];

// Paleta do mapa base escuro: obsidiana-safira profunda para realçar o brilho
// translúcido da água, do relevo do cânion e da interface Liquid Glass.
const BASEMAP_DARK = {
  background: '#090d16',
  land: '#0d131f',
  landResidential: '#101725',
  wood: '#0c1d1a',
  park: '#0f241f',
  parkOutline: 'rgba(52, 211, 153, 0.16)',
  aeroway: '#151d2e',
  aerowayRunway: '#26334a',
  water: '#0a243d',
  waterOutline: '#1a4569',
  waterway: '#12334f',
  roadMinor: '#182030',
  roadMajor: '#242f44',
  roadMotorway: '#33415c',
  roadCasing: '#0e1420',
  boundary: 'rgba(148, 178, 224, 0.22)',
  placeLabel: '#cbd5e1',
  roadLabel: '#7f91ac',
  labelHalo: 'rgba(9, 13, 22, 0.94)',
  waterLabel: '#7cc4f5',
  waterLabelHalo: 'rgba(10, 36, 61, 0.9)',
};

// Paleta do mapa base claro: cinza-pérola cristalino e arejado, com vegetação
// delicada, relevo sutil e bacias translúcidas sob o vidro líquido.
const BASEMAP_LIGHT = {
  background: '#d6e0ec',
  land: '#dde6f0',
  landResidential: '#e5ecf4',
  wood: '#add8bc',
  park: '#bce2c9',
  parkOutline: 'rgba(15, 118, 110, 0.34)',
  aeroway: '#c8d5e5',
  aerowayRunway: '#94a7bf',
  water: '#8ec6f2',
  waterOutline: '#5ea8e2',
  waterway: '#68b0ea',
  roadMinor: '#b0c0d4',
  roadMajor: '#ffffff',
  roadMotorway: '#88a3c4',
  roadCasing: '#5f7591',
  boundary: 'rgba(51, 65, 85, 0.34)',
  placeLabel: '#0f172a',
  roadLabel: '#334155',
  labelHalo: 'rgba(232, 239, 247, 0.94)',
  waterLabel: '#075985',
  waterLabelHalo: 'rgba(186, 224, 250, 0.92)',
};

function paint(map: MapLibreMap, layer: string, property: string, value: unknown) {
  try {
    map.setPaintProperty(layer, property as any, value);
  } catch {
    // Uma camada do estilo externo pode não ter essa propriedade.
  }
}

function layout(map: MapLibreMap, layer: string, property: string, value: unknown) {
  try {
    map.setLayoutProperty(layer, property as any, value);
  } catch {
    // Uma camada do estilo externo pode não ter essa propriedade de layout.
  }
}

function putCanvasPattern(
  map: MapLibreMap,
  id: string,
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  draw(ctx, size);
  const imageData = ctx.getImageData(0, 0, size, size);
  try {
    if (map.hasImage(id)) map.removeImage(id);
    map.addImage(id, imageData, { pixelRatio: 2 });
  } catch {
    // Ambientes WebGL sem suporte a sprite em runtime ignoram texturas procedurais.
  }
}

function registerBasemapPatterns(map: MapLibreMap, theme: Theme) {
  if (typeof document === 'undefined') return;
  const light = theme === 'light';

  putCanvasPattern(map, PATTERN_GRID, 64, (ctx, size) => {
    ctx.strokeStyle = light ? 'rgba(15, 23, 42, 0.065)' : 'rgba(148, 178, 224, 0.065)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 0.5);
    ctx.lineTo(size, 0.5);
    ctx.moveTo(0.5, 0);
    ctx.lineTo(0.5, size);
    ctx.stroke();

    ctx.fillStyle = light ? 'rgba(15, 23, 42, 0.13)' : 'rgba(191, 219, 254, 0.14)';
    ctx.fillRect(0, 0, 2, 2);
  });

  putCanvasPattern(map, PATTERN_WATER, 96, (ctx, size) => {
    const drawWave = (yCenter: number, amplitude: number, phase: number, stroke: string, width: number) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 4) {
        const angle = (x / size) * Math.PI * 2 + phase;
        const y = yCenter + Math.sin(angle) * amplitude + Math.cos(angle * 2) * (amplitude * 0.35);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    drawWave(
      size * 0.3,
      5.5,
      0,
      light ? 'rgba(255, 255, 255, 0.42)' : 'rgba(147, 210, 255, 0.11)',
      1.6,
    );
    drawWave(
      size * 0.72,
      4.5,
      Math.PI * 0.85,
      light ? 'rgba(2, 132, 199, 0.14)' : 'rgba(224, 244, 255, 0.06)',
      1.3,
    );
  });
}

interface BasemapAnchors {
  afterBackground?: string;
  water?: string;
  afterWater?: string;
  waterway?: string;
  firstRoad?: string;
  firstLabel?: string;
}

function addBasemapLayer(map: MapLibreMap, spec: Record<string, unknown>, beforeId?: string) {
  const id = String(spec.id);
  if (map.getLayer(id)) return;
  try {
    map.addLayer(spec as any, beforeId);
  } catch {
    // Estilo externo diferente do esperado ignora camadas auxiliares com segurança.
  }
}

function ensureBasemapGlassLayers(map: MapLibreMap, theme: Theme, anchors: BasemapAnchors) {
  const light = theme === 'light';

  if (anchors.afterBackground) {
    addBasemapLayer(
      map,
      {
        id: BASEMAP_GRID_LAYER,
        type: 'background',
        paint: {
          'background-pattern': PATTERN_GRID,
          'background-opacity': ['interpolate', ['linear'], ['zoom'], 9.5, 0.9, 13.5, 0.5, 16, 0.1],
        },
      },
      anchors.afterBackground,
    );
  }

  if (anchors.water) {
    if (!map.getSource(TERRAIN_SOURCE)) {
      try {
        map.addSource(TERRAIN_SOURCE, {
          type: 'raster-dem',
          tiles: ['https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'],
          encoding: 'terrarium',
          tileSize: 256,
          maxzoom: 14,
        });
      } catch {
        // Fonte de relevo é opcional e falha sem bloquear o mapa.
      }
    }
    if (map.getSource(TERRAIN_SOURCE)) {
      addBasemapLayer(
        map,
        {
          id: HILLSHADE_LAYER,
          type: 'hillshade',
          source: TERRAIN_SOURCE,
          paint: light
            ? {
                'hillshade-exaggeration': 0.58,
                'hillshade-shadow-color': '#4d6788',
                'hillshade-highlight-color': '#f5f9ff',
                'hillshade-accent-color': '#859eb9',
                'hillshade-illumination-direction': 315,
                'hillshade-illumination-anchor': 'viewport',
              }
            : {
                'hillshade-exaggeration': 0.62,
                'hillshade-shadow-color': '#010308',
                'hillshade-highlight-color': '#4973ad',
                'hillshade-accent-color': '#182c4b',
                'hillshade-illumination-direction': 315,
                'hillshade-illumination-anchor': 'viewport',
              },
        },
        anchors.water,
      );
    }
  }

  if (!map.getSource('openmaptiles')) return;

  if (anchors.afterWater) {
    addBasemapLayer(
      map,
      {
        id: WATER_SHEEN_LAYER,
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        paint: {
          'fill-pattern': PATTERN_WATER,
          'fill-opacity': light ? 0.78 : 0.65,
        },
      },
      anchors.afterWater,
    );
    addBasemapLayer(
      map,
      {
        id: WATER_SHORELINE_GLOW,
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'water',
        paint: {
          'line-color': light ? 'rgba(14, 165, 233, 0.48)' : 'rgba(56, 189, 248, 0.34)',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 4, 15, 10],
          'line-blur': 5,
          'line-opacity': light ? 0.72 : 0.75,
        },
      },
      anchors.afterWater,
    );
    addBasemapLayer(
      map,
      {
        id: WATER_SHORELINE_RIM,
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'water',
        paint: {
          'line-color': light ? 'rgba(255, 255, 255, 0.88)' : 'rgba(125, 211, 252, 0.44)',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 15, 1.3],
          'line-opacity': 0.85,
        },
      },
      anchors.afterWater,
    );
  }

  if (anchors.waterway) {
    addBasemapLayer(
      map,
      {
        id: WATERWAY_GLOW,
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        paint: {
          'line-color': light ? 'rgba(14, 165, 233, 0.34)' : 'rgba(56, 189, 248, 0.25)',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 15, 7],
          'line-blur': 4,
        },
      },
      anchors.waterway,
    );
  }

  if (anchors.firstRoad) {
    addBasemapLayer(
      map,
      {
        id: ROAD_GLOW_LAYER,
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
        paint: {
          'line-color': light ? 'rgba(51, 65, 85, 0.36)' : 'rgba(125, 184, 255, 0.16)',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.5, 15, 10.5],
          'line-blur': light ? 3.5 : 4.5,
        },
      },
      anchors.firstRoad,
    );
  }
}

/**
 * Recolore o estilo do OpenFreeMap e esconde os prédios dele (os
 * nossos vêm do backend). Devolve a primeira camada de rótulos, abaixo da
 * qual entram os dados.
 */
function glassPaintState(enabled: boolean, theme: Theme, dimmed: boolean) {
  const light = theme === 'light';
  return {
    extrusionOpacity: enabled ? (dimmed ? (light ? 0.56 : 0.52) : (light ? 0.82 : 0.78)) : 0,
    fillOpacity: dimmed ? (light ? 0.46 : 0.48) : (light ? 0.72 : 0.76),
    shadowMaxOpacity: enabled
      ? dimmed ? (light ? 0.11 : 0.2) : (light ? 0.18 : 0.34)
      : dimmed ? (light ? 0.07 : 0.14) : (light ? 0.12 : 0.22),
    shadowTranslate: (enabled ? (light ? [3.2, 4.2] : [3.8, 4.8]) : [1.4, 2.0]) as [number, number],
    outlineOpacity: enabled ? (dimmed ? 0.12 : 0.24) : (dimmed ? 0.5 : 0.9),
    rimOpacity: enabled ? (dimmed ? 0.28 : 0.62) : (dimmed ? 0.35 : 0.75),
  };
}

function shadowOpacityRamp(maxOpacity: number): any {
  return ['interpolate', ['linear'], ['zoom'], FOOTPRINT_MIN_ZOOM - 0.5, 0, FOOTPRINT_MIN_ZOOM + 0.8, maxOpacity];
}

function outlineOpacityRamp(maxOpacity: number): any {
  return ['interpolate', ['linear'], ['zoom'], FOOTPRINT_MIN_ZOOM + 0.5, 0, FOOTPRINT_MIN_ZOOM + 1.5, maxOpacity];
}

function rimOpacityRamp(maxOpacity: number): any {
  return ['interpolate', ['linear'], ['zoom'], FOOTPRINT_MIN_ZOOM + 0.3, 0, FOOTPRINT_MIN_ZOOM + 1.3, maxOpacity];
}

export function styleBasemap(
  map: MapLibreMap,
  theme: Theme = 'dark',
  options?: { hideLabels?: boolean },
): string | undefined {
  registerBasemapPatterns(map, theme);
  const palette = theme === 'light' ? BASEMAP_LIGHT : BASEMAP_DARK;
  const layers = map.getStyle().layers ?? [];
  const anchors: BasemapAnchors = {
    afterBackground: layers[1]?.id,
  };

  for (let i = 0; i < layers.length; i += 1) {
    const layer = layers[i];
    const id = layer.id;
    const sourceLayer = 'source-layer' in layer ? layer['source-layer'] : undefined;

    if (layer.type === 'background') {
      paint(map, id, 'background-color', palette.background);
    } else if (layer.type === 'fill') {
      if (sourceLayer === 'building') {
        map.setLayoutProperty(id, 'visibility', 'none');
      } else if (sourceLayer === 'water') {
        if (!anchors.water) {
          anchors.water = id;
          anchors.afterWater = layers[i + 1]?.id;
        }
        paint(map, id, 'fill-color', palette.water);
        paint(map, id, 'fill-outline-color', palette.waterOutline);
      } else if (id === 'landcover_wood') {
        paint(map, id, 'fill-color', palette.wood);
      } else if (/park|grass/.test(id) || sourceLayer === 'park') {
        paint(map, id, 'fill-color', palette.park);
        paint(map, id, 'fill-outline-color', palette.parkOutline);
      } else if (id === 'landuse_residential') {
        paint(map, id, 'fill-color', palette.landResidential);
        paint(map, id, 'fill-opacity', theme === 'light' ? 0.45 : 0.38);
      } else if (sourceLayer === 'aeroway') {
        paint(map, id, 'fill-color', palette.aeroway);
      } else if (sourceLayer === 'landuse' || sourceLayer === 'landcover') {
        paint(map, id, 'fill-color', palette.land);
      }
    } else if (layer.type === 'line') {
      if (sourceLayer === 'transportation' && !anchors.firstRoad) anchors.firstRoad = id;
      if (sourceLayer === 'waterway') {
        if (!anchors.waterway) anchors.waterway = id;
        paint(map, id, 'line-color', palette.waterway);
      } else if (sourceLayer === 'boundary') {
        paint(map, id, 'line-color', palette.boundary);
        paint(map, id, 'line-opacity', 0.75);
      } else if (sourceLayer === 'aeroway') {
        paint(map, id, 'line-color', /casing/.test(id) ? palette.roadCasing : palette.aerowayRunway);
      } else if (/motorway/.test(id) && !/casing/.test(id)) {
        paint(map, id, 'line-color', palette.roadMotorway);
      } else if (/major/.test(id) && !/casing/.test(id)) {
        paint(map, id, 'line-color', palette.roadMajor);
      } else if (/minor|path/.test(id) && !/casing/.test(id)) {
        paint(map, id, 'line-color', palette.roadMinor);
        if (id === 'highway_minor') {
          paint(
            map,
            id,
            'line-opacity',
            theme === 'light'
              ? ['interpolate', ['linear'], ['zoom'], 11, 0.32, 13.5, 0.82, 15, 1]
              : ['interpolate', ['linear'], ['zoom'], 11, 0.16, 13.5, 0.68, 15, 0.95],
          );
        } else if (id === 'highway_path') {
          paint(map, id, 'line-opacity', ['interpolate', ['linear'], ['zoom'], 13, 0, 15, 0.7]);
        }
      } else if (/casing/.test(id)) {
        paint(map, id, 'line-color', palette.roadCasing);
      }
    } else if (layer.type === 'symbol') {
      if (options?.hideLabels) {
        layout(map, id, 'visibility', 'none');
        continue;
      }
      if (sourceLayer === 'water_name' || sourceLayer === 'waterway') {
        paint(map, id, 'text-color', palette.waterLabel);
        paint(map, id, 'text-halo-color', palette.waterLabelHalo);
        paint(map, id, 'text-halo-width', 1.5);
        paint(map, id, 'text-halo-blur', 0.8);
        paint(map, id, 'text-opacity', 0.88);
        layout(map, id, 'text-letter-spacing', 0.08);
      } else if (sourceLayer === 'transportation') {
        paint(map, id, 'icon-opacity', 0.28);
      } else if (sourceLayer === 'transportation_name') {
        paint(map, id, 'text-color', palette.roadLabel);
        paint(map, id, 'text-halo-color', palette.labelHalo);
        paint(map, id, 'text-halo-width', 1.5);
        paint(map, id, 'text-halo-blur', 0.8);
        paint(map, id, 'text-opacity', ['interpolate', ['linear'], ['zoom'], 12.5, 0, 14.2, 0.88]);
      } else {
        paint(map, id, 'text-color', palette.placeLabel);
        paint(map, id, 'text-halo-color', palette.labelHalo);
        paint(map, id, 'text-halo-width', 1.7);
        paint(map, id, 'text-halo-blur', 0.9);
        layout(map, id, 'text-letter-spacing', 0.04);
      }
      // Rótulos de vias e lugares ficam acima dos prédios; os da água e setas de mão, não.
      if (
        !anchors.firstLabel
        && sourceLayer !== 'water_name'
        && sourceLayer !== 'waterway'
        && sourceLayer !== 'transportation'
      ) {
        anchors.firstLabel = id;
      }
    }
  }

  ensureBasemapGlassLayers(map, theme, anchors);

  // Iluminação direcional para dar relevo e reflexo cristalino às fachadas e telhados 3D.
  try {
    map.setLight(
      theme === 'light'
        ? { anchor: 'viewport', position: [1.4, 200, 34], color: '#fffcf5', intensity: 0.52 }
        : { anchor: 'viewport', position: [1.4, 212, 38], color: '#bcd9ff', intensity: 0.6 },
    );
  } catch {
    // Estilo pode não aceitar alteração de luz.
  }
  // Névoa atmosférica no horizonte quando a câmera inclina em 3D.
  try {
    map.setSky(
      theme === 'light'
        ? {
            'sky-color': '#9fc7ee',
            'horizon-color': '#d8e6f5',
            'fog-color': '#d6e0ec',
            'sky-horizon-blend': 0.65,
            'horizon-fog-blend': 0.82,
            'fog-ground-blend': 0.52,
          }
        : {
            'sky-color': '#050914',
            'horizon-color': '#122038',
            'fog-color': '#090d16',
            'sky-horizon-blend': 0.68,
            'horizon-fog-blend': 0.82,
            'fog-ground-blend': 0.52,
          },
    );
  } catch {
    // Ambientes WebGL sem suporte ao céu degradam sem erro.
  }
  return anchors.firstLabel;
}

/** Destaque sob o ponteiro e prédio selecionado em 3D com aura luminosa. */
export function addSelectionLayers(map: MapLibreMap, theme: Theme = 'dark') {
  const light = theme === 'light';
  const hoverHeight: any = ['number', ['get', 'altura_3d_m'], 0];

  map.addSource('hovered', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: HOVER_GLOW, type: 'line', source: 'hovered',
    paint: {
      'line-color': light ? 'rgba(2, 132, 199, 0.38)' : 'rgba(186, 230, 253, 0.42)',
      'line-width': 8,
      'line-blur': 6,
      'line-opacity': 0.85,
      'line-opacity-transition': { duration: 300, delay: 0 },
    },
  });
  map.addLayer({
    id: HOVER_FILL, type: 'fill', source: 'hovered',
    paint: {
      'fill-color': light ? 'rgba(2, 132, 199, 0.14)' : 'rgba(224, 242, 254, 0.14)',
      'fill-opacity': 1,
      'fill-opacity-transition': { duration: 280, delay: 0 },
    },
  });
  map.addLayer({
    id: HOVER_LAYER, type: 'line', source: 'hovered',
    paint: {
      'line-color': light ? 'rgba(15, 23, 42, 0.65)' : 'rgba(255, 255, 255, 0.85)',
      'line-width': 1.6,
      'line-opacity': 0.92,
      'line-opacity-transition': { duration: 280, delay: 0 },
    },
  });
  // Coroa cristalina flutuante acima da cobertura do edifício em 3D sob o cursor.
  map.addLayer({
    id: HOVER_EXTRUSION, type: 'fill-extrusion', source: 'hovered',
    paint: {
      'fill-extrusion-color': light ? '#e0f2fe' : '#f0f9ff',
      'fill-extrusion-base': ['case', ['>', hoverHeight, 0], ['+', hoverHeight, 0.08], 0] as any,
      'fill-extrusion-height': ['case', ['>', hoverHeight, 0], ['+', hoverHeight, 0.95], 0] as any,
      'fill-extrusion-opacity': light ? 0.55 : 0.45,
      'fill-extrusion-opacity-transition': { duration: 280, delay: 0 },
      'fill-extrusion-height-transition': { duration: 340, delay: 0 },
    },
  });

  map.addSource('selected', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: SELECTED_AURA, type: 'line', source: 'selected',
    paint: {
      'line-color': colorByTipo(['get', 'tipo'], theme),
      'line-width': 24,
      'line-blur': 14,
      'line-opacity': light ? 0.24 : 0.36,
      'line-opacity-transition': { duration: 640, delay: 0 },
    },
  });
  map.addLayer({
    id: SELECTED_GLOW, type: 'line', source: 'selected',
    paint: {
      'line-color': colorByTipo(['get', 'tipo'], theme),
      'line-width': 10,
      'line-blur': 6,
      'line-opacity': light ? 0.52 : 0.72,
      'line-opacity-transition': { duration: 480, delay: 0 },
    },
  });
  map.addLayer({
    id: SELECTED_LAYER, type: 'fill-extrusion', source: 'selected',
    paint: {
      'fill-extrusion-color': colorByTipo(['get', 'tipo'], theme),
      'fill-extrusion-height': ['number', ['get', 'altura_3d_m'], ALTURA_PADRAO_POR_TIPO.desconhecido],
      'fill-extrusion-base': 0,
      'fill-extrusion-opacity': 0.94,
      'fill-extrusion-vertical-gradient': true,
      'fill-extrusion-height-transition': { duration: 740, delay: 0 },
      'fill-extrusion-opacity-transition': { duration: 480, delay: 0 },
    },
  });
  map.addLayer({
    id: SELECTED_OUTLINE, type: 'line', source: 'selected',
    paint: {
      'line-color': light ? '#0f172a' : '#f8fafc',
      'line-width': 2.2,
      'line-opacity': 0.95,
      'line-blur': 0.35,
      'line-opacity-transition': { duration: 460, delay: 0 },
    },
  });
}

/** Grades da mais grossa à mais fina, depois pontos, sombras e vidro 2D/3D (ver mapTiles.ts). */
function buildFocusMaskGeoJson([w, s, e, n]: [number, number, number, number]) {
  const padLng = (e - w) * 0.06;
  const padLat = (n - s) * 0.06;
  const pw = w - padLng;
  const ps = s - padLat;
  const pe = e + padLng;
  const pn = n + padLat;
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: { role: 'veil' },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [
            [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]],
            [[pw, ps], [pw, pn], [pe, pn], [pe, ps], [pw, ps]],
          ],
        },
      },
      {
        type: 'Feature' as const,
        properties: { role: 'edge' },
        geometry: {
          type: 'LineString' as const,
          coordinates: [[pw, ps], [pe, ps], [pe, pn], [pw, pn], [pw, ps]],
        },
      },
    ],
  };
}

export function addDataLayers(map: MapLibreMap, meta: MapMeta, apiUrl: string, beforeId?: string, theme: Theme = 'dark') {
  const light = theme === 'light';
  const tipoColor = colorByTipo(['get', 'tipo'], theme);
  const initial = glassPaintState(true, theme, false);

  for (const { level, enter, exit } of OVERVIEW_LEVELS) {
    map.addSource(overviewId(level), { type: 'geojson', data: overviewUrl(apiUrl, meta.version, level) });
    // As mais finas ficam por cima e cobrem a anterior enquanto ela sai.
    map.addLayer({
      id: overviewId(level), type: 'fill', source: overviewId(level),
      minzoom: enter ?? 0, maxzoom: exit + 1,
      paint: {
        'fill-antialias': false,
        'fill-opacity-transition': { duration: 680, delay: 0 },
      },
    }, beforeId);
    map.addLayer({
      id: overviewOutlineId(level), type: 'line', source: overviewId(level),
      minzoom: enter ?? 0, maxzoom: exit + 1,
      paint: {
        'line-color': light ? 'rgba(255, 255, 255, 0.72)' : 'rgba(186, 214, 255, 0.22)',
        'line-width': 0.85,
        'line-opacity-transition': { duration: 680, delay: 0 },
      },
    }, beforeId);
  }
  map.addSource('buildings', {
    type: 'geojson',
    data: allBuildingsUrl(apiUrl, meta.version),
    maxzoom: FOOTPRINT_MAX_ZOOM,
    tolerance: 0.375,
    buffer: 64,
  });
  // Sombra atmosférica de contato alinhada à luz direcional do viewport.
  map.addLayer({
    id: SHADOW_LAYER, type: 'fill', source: 'buildings',
    minzoom: FOOTPRINT_MIN_ZOOM - 0.5,
    paint: {
      'fill-color': light ? '#0f172a' : '#02040a',
      'fill-opacity': shadowOpacityRamp(initial.shadowMaxOpacity),
      'fill-translate': initial.shadowTranslate,
      'fill-translate-anchor': 'viewport',
      'fill-opacity-transition': { duration: 640, delay: 0 },
      'fill-translate-transition': { duration: 640, delay: 0 },
    },
  }, beforeId);
  map.addLayer({
    id: FILL_LAYER, type: 'fill', source: 'buildings',
    minzoom: DOT_MIN_ZOOM,
    paint: {
      'fill-color': tipoColor,
      // Todos os polígonos já pré-carregados aparecem suavemente a partir do zoom 12.
      'fill-opacity': fadeRamp(DOT_MIN_ZOOM, null, initial.fillOpacity),
      'fill-opacity-transition': { duration: 540, delay: 0 },
    },
  }, beforeId);
  map.addLayer({
    id: OUTLINE_LAYER, type: 'line', source: 'buildings',
    minzoom: DOT_MIN_ZOOM,
    paint: {
      'line-color': light ? 'rgba(15, 23, 42, 0.34)' : 'rgba(5, 8, 15, 0.72)',
      'line-width': 0.65,
      'line-opacity': outlineOpacityRamp(initial.outlineOpacity),
      'line-opacity-transition': { duration: 540, delay: 0 },
    },
  }, beforeId);
  // Contorno especular delicado na base de vidro das plantas e extrusões.
  map.addLayer({
    id: ROOF_RIM_LAYER, type: 'line', source: 'buildings',
    minzoom: FOOTPRINT_MIN_ZOOM,
    paint: {
      'line-color': light ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 255, 255, 0.28)',
      'line-width': 0.9,
      'line-blur': 0.2,
      'line-opacity': rimOpacityRamp(initial.rimOpacity),
      'line-opacity-transition': { duration: 540, delay: 0 },
    },
  }, beforeId);
  // Todos os prédios em vidro 3D translúcido. Crescem suavemente do chão ao aproximar.
  map.addLayer({
    id: EXTRUSION_LAYER, type: 'fill-extrusion', source: 'buildings',
    minzoom: FOOTPRINT_MIN_ZOOM,
    paint: {
      'fill-extrusion-color': tipoColor,
      'fill-extrusion-height': zoomGrownHeight,
      'fill-extrusion-base': 0,
      'fill-extrusion-opacity': initial.extrusionOpacity,
      'fill-extrusion-vertical-gradient': true,
      'fill-extrusion-opacity-transition': { duration: 720, delay: 0 },
      'fill-extrusion-height-transition': { duration: 820, delay: 0 },
    },
  }, beforeId);
  if (meta.bounds) {
    // Moldura fosca fora da área coberta pelo Atlas para destacar Paulo Afonso.
    map.addSource(FOCUS_MASK_SOURCE, {
      type: 'geojson',
      data: buildFocusMaskGeoJson(meta.bounds),
    });
    map.addLayer({
      id: FOCUS_MASK_FILL,
      type: 'fill',
      source: FOCUS_MASK_SOURCE,
      filter: ['==', ['get', 'role'], 'veil'],
      paint: {
        'fill-color': light ? '#bccbe0' : '#050811',
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 9.5, light ? 0.42 : 0.44, 14, light ? 0.2 : 0.22],
        'fill-opacity-transition': { duration: 600, delay: 0 },
      },
    }, beforeId);
    map.addLayer({
      id: FOCUS_MASK_EDGE,
      type: 'line',
      source: FOCUS_MASK_SOURCE,
      filter: ['==', ['get', 'role'], 'edge'],
      paint: {
        'line-color': light ? 'rgba(255, 255, 255, 0.72)' : 'rgba(96, 165, 250, 0.26)',
        'line-width': 14,
        'line-blur': 10,
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 9.5, 0.85, 14.5, 0.22],
      },
    }, beforeId);
    map.setMaxBounds(navigableBounds(meta.bounds));
  }
}

export function removeDataLayers(map: MapLibreMap) {
  for (const layer of [
    ...OVERVIEW_LAYERS,
    ...OVERVIEW_OUTLINE_LAYERS,
    DOT_LAYER,
    SHADOW_LAYER,
    FILL_LAYER,
    OUTLINE_LAYER,
    ROOF_RIM_LAYER,
    EXTRUSION_LAYER,
    FOCUS_MASK_FILL,
    FOCUS_MASK_EDGE,
  ]) {
    if (map.getLayer(layer)) map.removeLayer(layer);
  }
  for (const source of [...OVERVIEW_LAYERS, 'buildings', FOCUS_MASK_SOURCE]) {
    if (map.getSource(source)) map.removeSource(source);
  }
}

export interface DataFilters {
  showPontos: boolean;
  soDoSelecionado: boolean;
  selectedGeometryKey: string;
  tipos: readonly string[];
}

/** Filtros da barra lateral aplicados a todas as escalas: grade, pontos e polígonos. */
/**
 * Todos os prédios em 3D ou planta 2D suave. Mantém as camadas visíveis para
 * que o MapLibre interpole altura e opacidade em sintonia com a câmera.
 */
export function setAllBuildings3d(
  map: MapLibreMap,
  enabled: boolean,
  theme: Theme = 'dark',
  dimmed: boolean = false,
) {
  if (!map.getLayer(EXTRUSION_LAYER)) return;
  const state = glassPaintState(enabled, theme, dimmed);
  map.setLayoutProperty(EXTRUSION_LAYER, 'visibility', 'visible');
  map.setLayoutProperty(OUTLINE_LAYER, 'visibility', 'visible');
  map.setLayoutProperty(ROOF_RIM_LAYER, 'visibility', 'visible');
  map.setLayoutProperty(SHADOW_LAYER, 'visibility', 'visible');

  map.setPaintProperty(EXTRUSION_LAYER, 'fill-extrusion-opacity', state.extrusionOpacity);
  map.setPaintProperty(EXTRUSION_LAYER, 'fill-extrusion-height', enabled ? zoomGrownHeight : 0);
  map.setPaintProperty(FILL_LAYER, 'fill-opacity', fadeRamp(DOT_MIN_ZOOM, null, state.fillOpacity));
  map.setPaintProperty(SHADOW_LAYER, 'fill-translate', state.shadowTranslate);
  map.setPaintProperty(SHADOW_LAYER, 'fill-opacity', shadowOpacityRamp(state.shadowMaxOpacity));
  map.setPaintProperty(OUTLINE_LAYER, 'line-opacity', outlineOpacityRamp(state.outlineOpacity));
  map.setPaintProperty(ROOF_RIM_LAYER, 'line-opacity', rimOpacityRamp(state.rimOpacity));
}

export function applyDataFilters(map: MapLibreMap, { showPontos, soDoSelecionado, selectedGeometryKey, tipos }: DataFilters, theme: Theme = 'dark') {
  const clauses: any[] = [];
  if (tipos.length < TIPOS_ORDEM.length) clauses.push(['in', ['get', 'tipo'], ['literal', tipos]]);
  if (!showPontos) clauses.push(['!=', ['get', 'fonte'], FONTE_PONTO]);
  else if (soDoSelecionado) {
    // Esconde os endereços soltos, menos os do prédio selecionado; os
    // prédios da vizinhança continuam no mapa.
    const sameBuilding = selectedGeometryKey ? ['==', ['get', 'geometry_key'], selectedGeometryKey] : false;
    clauses.push(['any', ['!=', ['get', 'fonte'], FONTE_PONTO], sameBuilding]);
  }
  const filter = clauses.length === 0 ? null : clauses.length === 1 ? clauses[0] : ['all', ...clauses];
  for (const layer of [FILL_LAYER, OUTLINE_LAYER, ROOF_RIM_LAYER]) {
    if (map.getLayer(layer)) map.setFilter(layer, filter);
  }
  // Endereços sem prédio não sobem em 3D nem projetam sombra; o selecionado sai daqui
  // porque a camada de seleção já o desenha (as duas no mesmo lugar piscariam).
  const buildingClauses: any[] = [...clauses, ['!=', ['get', 'fonte'], FONTE_PONTO]];
  if (map.getLayer(SHADOW_LAYER)) map.setFilter(SHADOW_LAYER, ['all', ...buildingClauses]);
  const extrusionClauses: any[] = selectedGeometryKey
    ? [...buildingClauses, ['!=', ['get', 'geometry_key'], selectedGeometryKey]]
    : buildingClauses;
  if (map.getLayer(EXTRUSION_LAYER)) map.setFilter(EXTRUSION_LAYER, ['all', ...extrusionClauses]);

  const count = overviewCountExpression(showPontos, tipos);
  // Quanto mais prédios, mais opaca a célula e seu contorno vítreo.
  const density: any = ['interpolate', ['linear'], count, 1, 0.26, 15, 0.52, 60, 0.78];
  const outlineMaxOpacity = theme === 'light' ? 0.58 : 0.44;
  for (const { level, enter, exit } of OVERVIEW_LEVELS) {
    map.setFilter(overviewId(level), ['>', count, 0]);
    map.setPaintProperty(overviewId(level), 'fill-color', overviewColorExpression(showPontos, tipos, coresPorTema(theme)));
    map.setPaintProperty(overviewId(level), 'fill-opacity', fadeRamp(enter, exit, density));
    map.setFilter(overviewOutlineId(level), ['>', count, 0]);
    map.setPaintProperty(overviewOutlineId(level), 'line-opacity', fadeRamp(enter, exit, outlineMaxOpacity));
  }
}
