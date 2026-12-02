import { lazy, startTransition, Suspense, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
import type { Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { alturaDoPredio, FONTE_PONTO, TIPOS_ORDEM, type Theme } from './constants';
import {
  clearDataCaches,
  getBuildingDetail,
  peekBuildingDetail,
  prefetchBaseStats,
  prefetchReportChunk,
  scheduleIdle,
  type GeoJsonFeature,
} from './dataCache';
import {
  addDataLayers,
  addSelectionLayers,
  applyDataFilters,
  basemapUrl,
  CLICKABLE_LAYERS,
  EXTRUSION_LAYER,
  FILL_LAYER,
  OVERVIEW_LAYERS,
  overviewId,
  removeDataLayers,
  setAllBuildings3d,
  styleBasemap,
  TERRAIN_SOURCE,
} from './mapLayers';
import { countFootprints, countOverviewCells, FOOTPRINT_MIN_ZOOM, legendSource, OVERVIEW_LEVELS, type MapMeta } from './mapTiles';
import { BuildingCard, type BuildingProps } from './components/BuildingCard';
import { AuthBox, AuthScreen, type AuthUser } from './components/AuthBox';
import { authHeaders, guardarSessao, lerSessao, limparSessao } from './session';
import { Icon } from './components/Icon';
import { LayersPanel } from './components/LayersPanel';
import { MapControls } from './components/MapControls';
import { SearchBox, type SearchPick } from './components/SearchBox';
import { useGlassGlow } from './hooks/useGlassGlow';
import type { RectSnapshot } from './Report';
const Report = lazy(() => import('./Report'));

type Toast = { id: number; text: string; tone: 'info' | 'error'; closing?: boolean };

const API_URL = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000';
const CENTRO = [-38.223898, -9.402317] as [number, number];
const ZOOM_INICIAL = 16.5;
// Acima de 60° o horizonte entra na tela e puxa a cidade inteira para um
// canto da imagem; o 3D do prédio selecionado já se lê bem nessa faixa.
const PITCH_3D = 45;
const PITCH_MAXIMO = 60;
const LEGEND_THROTTLE_MS = 150;
// Um clique na grade aproxima dois níveis: o bastante para ver o trecho
// no nível seguinte, sem pular direto para os prédios.
const CLICK_ZOOM_STEP = 2;
const ZOOM_PREDIO = 17.5;
const ZOOM_BAIRRO = 14.5;
const TOAST_MS = 3500;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

function sameCounts(a: Record<string, number>, b: Record<string, number>) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

// shortcut: 503/502/504 só tenta de novo, sem checar se é cold start do
// Render de fato; se a API cair por outro motivo, essas respostas também
// entram no retry. Upgrade: inspecionar Retry-After quando o backend mandar.
const RETRYABLE_STATUS = new Set([502, 503, 504]);

async function fetchJson(url: string, signal?: AbortSignal): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, { signal, headers: { ...authHeaders() } });
    if (response.ok) return response.json();
    if (!RETRYABLE_STATUS.has(response.status) || attempt >= 4) {
      throw new Error(`HTTP ${response.status}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
  }
}

/** Centro da caixa envolvente de uma geometria GeoJSON. */
function geometryCenter(geometry: { coordinates: any } | undefined): [number, number] | null {
  if (!geometry) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = (c: any) => {
    if (typeof c[0] === 'number') {
      minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]);
      minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]);
    } else c.forEach(walk);
  };
  walk(geometry.coordinates);
  return Number.isFinite(minX) ? [(minX + maxX) / 2, (minY + maxY) / 2] : null;
}

/** Espaço que o painel ocupa sobre o mapa, para centralizar no que sobra. */
function panelPadding(extra = 0, collapsed = false) {
  const pad = { top: extra, right: extra, bottom: extra, left: extra };
  if (window.innerWidth > 720) pad.left += collapsed ? 24 : 396;
  else pad.bottom += Math.round(window.innerHeight * 0.44) + 8;
  return pad;
}

const PREF_3D = 'atlas:predios3d';
const PREF_THEME = 'atlas:theme';

function readTheme(): Theme {
  const param = new URLSearchParams(window.location.search).get('tema');
  if (param === 'claro' || param === 'bright' || param === 'light') return 'light';
  if (param === 'escuro' || param === 'dark') return 'dark';
  try {
    const saved = window.localStorage.getItem(PREF_THEME);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Modo privado ou armazenamento bloqueado.
  }
  return 'light'; // Padrão no tema claro líquido!
}

function saveTheme(theme: Theme) {
  try {
    window.localStorage.setItem(PREF_THEME, theme);
  } catch {
    // ignora
  }
}

// Preferência só deste navegador; sem armazenamento disponível, vale o padrão.
function readAll3d() {
  try {
    return window.localStorage.getItem(PREF_3D) !== 'selecionado';
  } catch {
    return true;
  }
}

function saveAll3d(all: boolean) {
  try {
    window.localStorage.setItem(PREF_3D, all ? 'todos' : 'selecionado');
  } catch {
    // Modo privado ou armazenamento bloqueado: só não lembra a escolha.
  }
}

function selectedFromUrl() {
  return new URLSearchParams(window.location.search).get('predio');
}

export default function App() {
  const appRef = useRef<HTMLDivElement>(null);
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const labelLayerRef = useRef<string | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  // Um link com ?predio= e sem câmera na URL precisa levar o mapa até ele.
  const flyToSelectionRef = useRef(Boolean(selectedFromUrl()) && !window.location.hash.includes('mapa='));

  const [theme, setTheme] = useState<Theme>(readTheme);
  const themeRef = useRef(theme);
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);
  const [styleRevision, setStyleRevision] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(selectedFromUrl);
  const [selectedDetail, setSelectedDetail] = useState<{ id: string; feature: GeoJsonFeature } | null>(null);
  const [selectedPreview, setSelectedPreview] = useState<{ id: string; feature: GeoJsonFeature } | null>(null);
  const [showPontos, setShowPontos] = useState(true);
  const [soDoSelecionado, setSoDoSelecionado] = useState(false);
  const [hiddenTipos, setHiddenTipos] = useState<ReadonlySet<string>>(new Set());
  const [showReport, setShowReport] = useState(false);
  const [closingReport, setClosingReport] = useState(false);
  const [reportOrigin, setReportOrigin] = useState<RectSnapshot | null>(null);
  const reportBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeReportTimerRef = useRef<number | null>(null);
  const sidebarGlow = useGlassGlow<HTMLElement>();
  // O mapa cujo estilo terminou de carregar / que já tem as camadas de dados.
  // Guardar a instância, e não um booleano, evita usar um mapa novo (recriado
  // no hot reload) antes de o estilo dele carregar.
  const [readyMap, setReadyMap] = useState<MapLibreMap | null>(null);
  const [meta, setMeta] = useState<MapMeta | null>(null);
  const prevMetaVersionRef = useRef<string | null>(null);
  const buildingsLoadedRef = useRef(false);
  const [dataMap, setDataMap] = useState<MapLibreMap | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [gridLabel, setGridLabel] = useState<string | null>(null);
  const [rotated, setRotated] = useState(false);
  const rotatedRef = useRef(false);
  const [zoom, setZoom] = useState(ZOOM_INICIAL);
  const [is3d, setIs3d] = useState(readAll3d);
  const is3dRef = useRef(is3d);
  useEffect(() => {
    is3dRef.current = is3d;
  }, [is3d]);
  const [loading, setLoading] = useState(true);
  const [locating, setLocating] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const sidebarCollapsedRef = useRef(false);
  useEffect(() => {
    sidebarCollapsedRef.current = sidebarCollapsed;
  }, [sidebarCollapsed]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  // Conta com JWT: sem token válido o app nem monta o mapa.
  const [user, setUser] = useState<AuthUser | null>(() => lerSessao()?.user ?? null);
  const [sessaoPronta, setSessaoPronta] = useState(() => !lerSessao());
  const [showAuth, setShowAuth] = useState(false);

  // Revalida o token guardado no servidor a cada abertura.
  useEffect(() => {
    const sessao = lerSessao();
    if (!sessao) return;
    const controller = new AbortController();
    fetch(`${API_URL}/api/auth/eu`, {
      headers: { Authorization: `Bearer ${sessao.token}` },
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((u) => setUser(u))
      .catch(() => {
        if (controller.signal.aborted) return;
        limparSessao();
        setUser(null);
      })
      .finally(() => setSessaoPronta(true));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    return () => {
      if (closeReportTimerRef.current !== null) window.clearTimeout(closeReportTimerRef.current);
    };
  }, []);

  const openReport = useCallback((rect?: DOMRect) => {
    if (closeReportTimerRef.current !== null) {
      window.clearTimeout(closeReportTimerRef.current);
      closeReportTimerRef.current = null;
    }
    const source = rect ?? reportBtnRef.current?.getBoundingClientRect();
    setReportOrigin(
      source
        ? { left: source.left, top: source.top, width: source.width, height: source.height }
        : null,
    );
    setClosingReport(false);
    setShowReport(true);
  }, []);

  const closeReport = useCallback(() => {
    if (!showReport || closingReport) return;
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setShowReport(false);
      setClosingReport(false);
      return;
    }
    setClosingReport(true);
    closeReportTimerRef.current = window.setTimeout(() => {
      closeReportTimerRef.current = null;
      setShowReport(false);
      setClosingReport(false);
    }, 780);
  }, [showReport, closingReport]);

  const tipos = useMemo(() => TIPOS_ORDEM.filter((tipo) => !hiddenTipos.has(tipo)), [hiddenTipos]);

  const toggleTheme = useCallback((event?: MouseEvent<HTMLElement>) => {
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const docWithVt = document as Document & {
      startViewTransition?: (cb: () => void) => unknown;
    };
    if (reduced || typeof docWithVt.startViewTransition !== 'function') {
      setTheme((t) => (t === 'light' ? 'dark' : 'light'));
      return;
    }
    const rect = event?.currentTarget?.getBoundingClientRect();
    const x = rect ? `${Math.round(rect.left + rect.width / 2)}px` : '94%';
    const y = rect ? `${Math.round(rect.top + rect.height / 2)}px` : '6%';
    document.documentElement.style.setProperty('--vt-x', x);
    document.documentElement.style.setProperty('--vt-y', y);
    docWithVt.startViewTransition(() => {
      flushSync(() => {
        setTheme((t) => (t === 'light' ? 'dark' : 'light'));
      });
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', theme === 'light' ? '#d6e0ec' : '#090d16');
    saveTheme(theme);
  }, [theme]);

  const notify = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    const duration = tone === 'error' ? TOAST_MS * 2 : TOAST_MS;
    setToasts((list) => [...list.filter((t) => t.text !== text), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((list) => list.map((t) => (t.id === id ? { ...t, closing: true } : t)));
    }, Math.max(0, duration - 400));
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), duration);
  }, []);

  const select = useCallback((id: string | null, preview: GeoJsonFeature | null = null) => {
    setSelectedPreview(id && preview ? { id, feature: preview } : null);
    setSelectedId(id);
    if (id) {
      setSheetOpen(true);
      setSidebarCollapsed(false);
    }
  }, []);

  // --- Mapa --------------------------------------------------------------

  useEffect(() => {
    // O div do mapa só existe na vista logada; sem `user` nas
    // dependências o efeito rodava uma vez na tela de login e nunca
    // mais (foi assim que o mapa parou de montar após o login).
    if (!user || !mapContainer.current) return;
    const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const shouldIntro = !window.location.hash.includes('mapa=') && !selectedFromUrl() && !reduced;
    let playedIntro = false;

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: basemapUrl(themeRef.current),
      center: CENTRO,
      zoom: shouldIntro ? ZOOM_INICIAL - 0.55 : ZOOM_INICIAL,
      pitch: shouldIntro && is3dRef.current ? 24 : is3dRef.current ? PITCH_3D : 0,
      maxPitch: PITCH_MAXIMO,
      minZoom: 9.5,
      renderWorldCopies: false,
      // Câmera no endereço (#mapa=zoom/lat/lng/rumo/inclinação): links compartilháveis.
      hash: 'mapa',
      attributionControl: { compact: true },
      // Tiles e grades da nossa API exigem o Bearer do login.
      transformRequest: (url) =>
        url.startsWith(API_URL) ? { url, headers: { ...authHeaders() } } : { url },
    });
    mapRef.current = map;
    // Só em desenvolvimento: inspecionar o mapa pelo console do navegador.
    if (import.meta.env.DEV) (window as unknown as { __atlasMap: MapLibreMap }).__atlasMap = map;
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 96 }), 'bottom-right');

    const syncAtmosphere = () => {
      const el = appRef.current;
      const currentBearing = map.getBearing();
      if (el) {
        const pitchRatio = Math.min(1, Math.max(0, map.getPitch() / PITCH_MAXIMO));
        const bearingRad = (currentBearing * Math.PI) / 180;
        const sunX = (50 + Math.sin(bearingRad) * 26).toFixed(1);
        el.style.setProperty('--map-pitch', pitchRatio.toFixed(3));
        el.style.setProperty('--map-sun-x', `${sunX}%`);
        el.style.setProperty('--map-bearing', `${(-currentBearing).toFixed(2)}deg`);
      }
      const nextRotated = Math.abs(currentBearing) > 0.5;
      if (nextRotated !== rotatedRef.current) {
        rotatedRef.current = nextRotated;
        setRotated(nextRotated);
      }
    };
    syncAtmosphere();

    const onClick = (event: MapLayerMouseEvent) => {
      if (typeof legendSource(map.getZoom()) === 'number') {
        const cell = map.queryRenderedFeatures(event.point, { layers: OVERVIEW_LAYERS.filter((l) => map.getLayer(l)) })[0];
        if (cell) {
          map.easeTo({
            center: event.lngLat,
            zoom: map.getZoom() + CLICK_ZOOM_STEP,
            duration: 820,
            easing: easeOutCubic,
          });
          return;
        }
      }
      const features = map.queryRenderedFeatures(event.point, { layers: CLICKABLE_LAYERS.filter((l) => map.getLayer(l)) });
      const clicked = features.find((feature) =>
        (feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon')
          && feature.properties?.fonte !== FONTE_PONTO)
        ?? features[0];
      const id = clicked?.properties?.id;
      select(id == null ? null : String(id), clicked
        ? { type: 'Feature', geometry: clicked.geometry as any, properties: clicked.properties ?? {} }
        : null);
    };
    const onStyleLoad = () => {
      labelLayerRef.current = styleBasemap(map, themeRef.current);
      addSelectionLayers(map, themeRef.current);
      syncAtmosphere();
      setReadyMap(map);
      setStyleRevision((rev) => rev + 1);
      if (shouldIntro && !playedIntro) {
        playedIntro = true;
        map.easeTo({
          zoom: ZOOM_INICIAL,
          pitch: is3dRef.current ? PITCH_3D : 0,
          duration: 1600,
          easing: easeOutCubic,
        });
      }
    };
    const onError = (event: maplibregl.ErrorEvent) => {
      // Tiles cancelados ao mover o mapa ou falha no relevo opcional não são erro.
      if (/abort/i.test(event.error?.message ?? '')) return;
      const sourceId = (event as maplibregl.ErrorEvent & { sourceId?: string }).sourceId;
      if (sourceId === TERRAIN_SOURCE) return;
      notify(sourceId?.startsWith('overview') || sourceId === 'buildings'
        ? 'Não foi possível carregar parte dos prédios. Verifique o servidor.'
        : 'Falha ao carregar o mapa.', 'error');
    };
    const onRotate = () => syncAtmosphere();
    const onZoom = () => startTransition(() => setZoom(Math.round(map.getZoom() * 10) / 10));
    const onPitchEnd = () => setIs3d(map.getPitch() > 5);
    const onDataLoading = (event: maplibregl.MapSourceDataEvent) => {
      if (
        !buildingsLoadedRef.current
        && (event.sourceId === 'buildings' || event.sourceId?.startsWith('overview'))
      ) {
        setLoading(true);
      }
    };
    const onMapSourceData = (event: maplibregl.MapSourceDataEvent) => {
      if (event.sourceId === 'buildings' && event.isSourceLoaded) {
        buildingsLoadedRef.current = true;
        setLoading(false);
      }
    };
    const onIdle = () => setLoading(false);

    map.on('click', onClick);
    // `load` espera todos os tiles visíveis; o estilo já está pronto antes.
    map.on('style.load', onStyleLoad);
    map.on('error', onError);
    map.on('rotate', onRotate);
    map.on('pitch', syncAtmosphere);
    map.on('zoomend', onZoom);
    map.on('pitchend', onPitchEnd);
    map.on('dataloading', onDataLoading as any);
    map.on('sourcedata', onMapSourceData);
    map.on('idle', onIdle);

    return () => {
      buildingsLoadedRef.current = false;
      setReadyMap(null);
      map.remove();
      mapRef.current = null;
    };
  }, [notify, select, user]);

  // Troca de tema no mapa existente
  const prevThemeRef = useRef(theme);
  useEffect(() => {
    if (prevThemeRef.current === theme) return;
    prevThemeRef.current = theme;
    const map = mapRef.current;
    if (!map) return;
    setDataMap(null);
    map.setStyle(basemapUrl(theme));
  }, [theme]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    fetchJson(`${API_URL}/api/map/meta`, controller.signal)
      .then((data: MapMeta) => {
        if (prevMetaVersionRef.current !== null && prevMetaVersionRef.current !== data.version) {
          clearDataCaches();
        }
        prevMetaVersionRef.current = data.version;
        setMeta(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) notify(`Servidor de dados fora do ar (${API_URL}).`, 'error');
      });
    return () => controller.abort();
  }, [notify, user]);

  const selectedFeature = selectedDetail?.id === selectedId ? selectedDetail.feature : null;
  const selectedProps = selectedFeature?.properties as BuildingProps | undefined;
  const selected3dFeature = selectedFeature ?? (selectedPreview?.id === selectedId ? selectedPreview.feature : null);
  const selectedGeometryKey: string = selected3dFeature?.properties?.geometry_key ?? '';
  const selectedGeomKeyRef = useRef(selectedGeometryKey);
  useEffect(() => {
    selectedGeomKeyRef.current = selectedGeometryKey;
  }, [selectedGeometryKey]);
  const selectedCenter = useMemo(() => geometryCenter(selected3dFeature?.geometry), [selected3dFeature]);
  const { metros: height, estimada: heightEstimated } = alturaDoPredio(
    selected3dFeature?.properties?.tipo, selected3dFeature?.properties?.num_pavimentos);

  useEffect(() => {
    const map = readyMap;
    if (!map || map !== mapRef.current || !meta) return;
    buildingsLoadedRef.current = false;
    addDataLayers(map, meta, API_URL, labelLayerRef.current, theme);
    setDataMap(map);
    // Cursor de mão sobre o que dá para clicar.
    const pointer = () => { map.getCanvas().style.cursor = 'pointer'; };
    const reset = () => { map.getCanvas().style.cursor = ''; };
    for (const layer of [EXTRUSION_LAYER, FILL_LAYER, ...OVERVIEW_LAYERS]) {
      map.on('mouseenter', layer, pointer);
      map.on('mouseleave', layer, reset);
    }

    let hoverRaf: number | null = null;
    let lastHoverKey = '';
    const clearHover = () => {
      if (!lastHoverKey) return;
      lastHoverKey = '';
      const hoveredSrc = map.getSource('hovered') as maplibregl.GeoJSONSource | undefined;
      hoveredSrc?.setData({ type: 'FeatureCollection', features: [] });
    };
    const onMouseMove = (event: MapLayerMouseEvent) => {
      const point = event.point;
      if (hoverRaf !== null) cancelAnimationFrame(hoverRaf);
      hoverRaf = requestAnimationFrame(() => {
        hoverRaf = null;
        if (mapRef.current !== map || typeof legendSource(map.getZoom()) === 'number') {
          clearHover();
          return;
        }
        const layers = [EXTRUSION_LAYER, FILL_LAYER].filter((l) => map.getLayer(l));
        if (!layers.length) {
          clearHover();
          return;
        }
        const features = map.queryRenderedFeatures(point, { layers });
        const hit = features.find((feature) =>
          (feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon')
          && feature.properties?.fonte !== FONTE_PONTO);
        const key = hit?.properties?.geometry_key ? String(hit.properties.geometry_key) : '';
        if (!key || key === selectedGeomKeyRef.current) {
          clearHover();
          return;
        }
        const hoverId = `${key}:${is3dRef.current ? 1 : 0}`;
        if (hoverId === lastHoverKey) return;
        lastHoverKey = hoverId;
        const hoverHeight = is3dRef.current
          ? alturaDoPredio(hit?.properties?.tipo, hit?.properties?.num_pavimentos).metros
          : 0;
        const hoveredSrc = map.getSource('hovered') as maplibregl.GeoJSONSource | undefined;
        hoveredSrc?.setData({
          type: 'FeatureCollection',
          features: [{ type: 'Feature', geometry: hit!.geometry as any, properties: { altura_3d_m: hoverHeight } }],
        });
      });
    };
    const canvas = map.getCanvas();
    map.on('mousemove', onMouseMove);
    canvas.addEventListener('mouseleave', clearHover);

    return () => {
      if (hoverRaf !== null) cancelAnimationFrame(hoverRaf);
      clearHover();
      map.off('mousemove', onMouseMove);
      canvas.removeEventListener('mouseleave', clearHover);
      setDataMap(null);
      for (const layer of [EXTRUSION_LAYER, FILL_LAYER, ...OVERVIEW_LAYERS]) {
        map.off('mouseenter', layer, pointer);
        map.off('mouseleave', layer, reset);
      }
      if (mapRef.current === map) removeDataLayers(map);
    };
  }, [readyMap, meta, styleRevision, theme]);

  // --- Seleção -----------------------------------------------------------

  useEffect(() => {
    if (!selectedId || !user) return;
    const cached = peekBuildingDetail(API_URL, selectedId);
    if (cached) {
      startTransition(() => setSelectedDetail({ id: selectedId, feature: cached }));
      return;
    }
    const controller = new AbortController();
    getBuildingDetail(API_URL, selectedId, controller.signal)
      .then((feature: GeoJsonFeature) => {
        startTransition(() => setSelectedDetail({ id: selectedId, feature }));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        notify('Não foi possível carregar esta edificação.', 'error');
        setSelectedId(null);
      });
    return () => controller.abort();
  }, [selectedId, notify, user]);

  // O prédio selecionado fica no endereço (?predio=), para compartilhar.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedId) url.searchParams.set('predio', selectedId);
    else url.searchParams.delete('predio');
    window.history.replaceState(window.history.state, '', url);
  }, [selectedId]);

  useEffect(() => {
    const map = readyMap;
    if (!map || map !== mapRef.current) return;
    const source = map.getSource('selected') as maplibregl.GeoJSONSource | undefined;
    const isBuilding = selected3dFeature
      && ['Polygon', 'MultiPolygon'].includes(selected3dFeature.geometry.type)
      && selected3dFeature.properties?.fonte !== FONTE_PONTO;
    source?.setData({
      type: 'FeatureCollection',
      features: isBuilding
        ? [{ ...selected3dFeature, properties: { ...selected3dFeature.properties, altura_3d_m: is3d ? height + 1.4 : 0 } } as any]
        : [],
    });
    if (isBuilding) {
      const hoveredSrc = map.getSource('hovered') as maplibregl.GeoJSONSource | undefined;
      hoveredSrc?.setData({ type: 'FeatureCollection', features: [] });
    }
  }, [readyMap, selected3dFeature, height, is3d, styleRevision]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedFeature || !flyToSelectionRef.current) return;
    flyToSelectionRef.current = false;
    const center = geometryCenter(selectedFeature.geometry);
    if (center) map.jumpTo({ center, zoom: ZOOM_PREDIO, padding: panelPadding(0, sidebarCollapsedRef.current) });
  }, [selectedFeature]);

  // --- Filtros e legenda -------------------------------------------------

  useEffect(() => {
    const map = dataMap;
    if (!map || map !== mapRef.current) return;
    applyDataFilters(map, { showPontos, soDoSelecionado, selectedGeometryKey, tipos }, theme);
  }, [dataMap, showPontos, soDoSelecionado, selectedGeometryKey, tipos, theme, styleRevision]);

  useEffect(() => {
    const map = dataMap;
    if (!map || map !== mapRef.current) return;
    setAllBuildings3d(map, is3d, theme, Boolean(selectedId));
    saveAll3d(is3d);
  }, [dataMap, is3d, theme, selectedId, styleRevision]);

  useEffect(() => {
    const map = dataMap;
    if (!map || map !== mapRef.current) return;
    let cancelIdle: (() => void) | null = null;
    let cancelPrefetch: (() => void) | null = null;
    const queuePrefetch = () => {
      if (cancelPrefetch) return;
      cancelPrefetch = scheduleIdle(() => {
        prefetchReportChunk();
        prefetchBaseStats(API_URL);
      }, 600);
    };
    const updateVisibleCounts = () => {
      if (map.isMoving() || map.isZooming() || map.isRotating()) return;
      const source = legendSource(map.getZoom());
      const next = typeof source === 'number'
        ? countOverviewCells(map.queryRenderedFeatures({ layers: [overviewId(source)] }), showPontos, tipos)
        : countFootprints(map.queryRenderedFeatures({ layers: [FILL_LAYER] }));
      startTransition(() => {
        setGridLabel(typeof source === 'number' ? OVERVIEW_LEVELS[source].label : null);
        setTotal(next.total);
        setCounts((previous) => (sameCounts(previous, next.counts) ? previous : next.counts));
      });
    };
    // Contar varre todas as feições desenhadas; agenda no tempo ocioso da main thread
    // após a câmera parar para nunca disputar quadro com animações.
    let timer: number | undefined;
    const scheduleCount = () => {
      if (timer === undefined) {
        timer = window.setTimeout(() => {
          timer = undefined;
          cancelIdle?.();
          cancelIdle = scheduleIdle(updateVisibleCounts, 400);
        }, LEGEND_THROTTLE_MS);
      }
    };
    const onSourceData = (event: maplibregl.MapSourceDataEvent) => {
      if (event.sourceId === 'buildings' && event.isSourceLoaded) {
        queuePrefetch();
        scheduleCount();
      } else if (event.sourceId.startsWith('overview-') && event.isSourceLoaded) {
        scheduleCount();
      }
    };
    if (buildingsLoadedRef.current) queuePrefetch();
    map.on('idle', scheduleCount);
    map.on('moveend', scheduleCount);
    map.on('sourcedata', onSourceData);
    scheduleCount();
    return () => {
      window.clearTimeout(timer);
      cancelIdle?.();
      cancelPrefetch?.();
      map.off('idle', scheduleCount);
      map.off('moveend', scheduleCount);
      map.off('sourcedata', onSourceData);
    };
  }, [dataMap, showPontos, soDoSelecionado, selectedGeometryKey, tipos]);

  // --- Ações -------------------------------------------------------------

  const closeSelection = useCallback(() => select(null), [select]);

  const onSearchPick = useCallback((choice: SearchPick) => {
    const map = mapRef.current;
    const { lng, lat } = choice.item;
    if (choice.kind === 'building') {
      select(choice.item.id);
      map?.flyTo({
        center: [lng, lat],
        zoom: Math.max(map.getZoom(), ZOOM_PREDIO),
        padding: panelPadding(0, sidebarCollapsedRef.current),
        duration: 1350,
        curve: 1.35,
        easing: easeOutCubic,
        essential: true,
      });
    } else {
      map?.flyTo({
        center: [lng, lat],
        zoom: ZOOM_BAIRRO,
        padding: panelPadding(0, sidebarCollapsedRef.current),
        duration: 1280,
        curve: 1.35,
        easing: easeOutCubic,
        essential: true,
      });
    }
    searchRef.current?.blur();
  }, [select]);

  const recenter = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (meta?.bounds) {
      const [w, s, e, n] = meta.bounds;
      map.fitBounds([[w, s], [e, n]], {
        padding: panelPadding(48, sidebarCollapsedRef.current),
        pitch: 0,
        bearing: 0,
        duration: 1350,
        easing: easeOutCubic,
      });
    } else map.flyTo({ center: CENTRO, zoom: 12, duration: 1350, easing: easeOutCubic });
  }, [meta]);

  const locate = useCallback(() => {
    const map = mapRef.current;
    if (!map || !navigator.geolocation) {
      notify('Localização indisponível neste navegador.', 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        const here: [number, number] = [coords.longitude, coords.latitude];
        if (!userMarkerRef.current) {
          const dot = document.createElement('div');
          dot.className = 'user-dot';
          userMarkerRef.current = new maplibregl.Marker({ element: dot });
        }
        userMarkerRef.current.setLngLat(here).addTo(map);
        const [w, s, e, n] = meta?.bounds ?? [-180, -90, 180, 90];
        if (here[0] < w || here[0] > e || here[1] < s || here[1] > n) {
          notify('Você está fora da área do Atlas (Paulo Afonso).');
          return;
        }
        map.flyTo({
          center: here,
          zoom: 17,
          padding: panelPadding(0, sidebarCollapsedRef.current),
          duration: 1350,
          curve: 1.35,
          easing: easeOutCubic,
          essential: true,
        });
      },
      () => {
        setLocating(false);
        notify('Não foi possível obter sua localização.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }, [meta, notify]);

  const copy = useCallback((text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(() => notify(label), () => notify('Não foi possível copiar.', 'error'));
  }, [notify]);

  const toggleTipo = useCallback((tipo: string) => {
    setHiddenTipos((hidden) => {
      const next = new Set(hidden);
      if (next.has(tipo)) next.delete(tipo);
      else next.add(tipo);
      // Esconder tudo deixaria o mapa vazio sem explicação; volta a mostrar todos.
      return next.size === TIPOS_ORDEM.length ? new Set() : next;
    });
  }, []);

  const onlyTipo = useCallback((tipo: string) => {
    setHiddenTipos(new Set(TIPOS_ORDEM.filter((t) => t !== tipo)));
  }, []);

  const toggle3d = useCallback(() => {
    setIs3d((prev) => {
      const next = !prev;
      mapRef.current?.easeTo({
        pitch: next ? PITCH_3D : 0,
        duration: 1020,
        easing: easeOutCubic,
      });
      return next;
    });
  }, []);

  // Atalhos de teclado globais: /, Esc, +, -, 3, R, T e B.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === '/') {
        event.preventDefault();
        setSidebarCollapsed(false);
        setSheetOpen(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      } else if (event.key === 'Escape') {
        if (showReport) closeReport();
        else if (selectedId) closeSelection();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        mapRef.current?.zoomIn({ duration: 480, easing: easeOutCubic });
      } else if (event.key === '-') {
        event.preventDefault();
        mapRef.current?.zoomOut({ duration: 480, easing: easeOutCubic });
      } else if (event.key === '3') {
        toggle3d();
      } else if (event.key === 'r' || event.key === 'R') {
        if (showReport) closeReport();
        else openReport();
      } else if (event.key === 't' || event.key === 'T') {
        toggleTheme();
      } else if ((event.key === 'b' || event.key === 'B') && window.innerWidth > 720) {
        setSidebarCollapsed((c) => {
          const next = !c;
          if (next) setShowAuth(false);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showReport, openReport, closeReport, selectedId, closeSelection, toggle3d, toggleTheme]);

  // Sem JWT válido, nem o mapa monta: a tela de login não tem saída.
  if (!sessaoPronta) {
    return (
      <div className="auth-screen">
        <div className="auth-bg" aria-hidden="true">
          <span className="auth-orb auth-orb-1" />
          <span className="auth-orb auth-orb-2" />
          <span className="auth-orb auth-orb-3" />
          <span className="auth-grid" />
          <span className="auth-noise" />
        </div>
        <div className="auth-card glass glass-elevated">
          <header className="brand">
            <span className="brand-mark"><Icon name="building" size={22} /></span>
            <div className="brand-title-wrap">
              <h1>Atlas Urbano</h1>
              <p>Paulo Afonso · BA</p>
            </div>
          </header>
          <div className="auth-checking" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span className="muted">Verificando sessão…</span>
          </div>
        </div>
      </div>
    );
  }
  if (!user) {
    return (
      <AuthScreen
        apiUrl={API_URL}
        theme={theme}
        onToggleTheme={toggleTheme}
        onAuth={(token, u) => {
          guardarSessao({ token, user: u });
          if (!lerSessao()) {
            notify('Este navegador bloqueou o armazenamento: a sessão não pode ser mantida.', 'error');
            return;
          }
          setUser(u);
        }}
      />
    );
  }

  const hudMode = gridLabel
    ? { label: `Grade ${gridLabel}`, dot: 'grid' }
    : zoom < FOOTPRINT_MIN_ZOOM
      ? { label: 'Planta 2D', dot: 'mode2d' }
      : is3d
        ? { label: 'Edificações 3D', dot: 'mode3d' }
        : { label: 'Planta 2D', dot: 'mode2d' };

  const islandActive = loading || hiddenTipos.size > 0;
  const visibleTiposCount = TIPOS_ORDEM.length - hiddenTipos.size;

  return (
    <div ref={appRef} className={`app${is3d ? ' mode-3d' : ''}`}>
      <div ref={mapContainer} className="map" />

      <aside
        className={`sidebar glass${sheetOpen ? ' open' : ''}${sidebarCollapsed ? ' collapsed' : ''}`}
        aria-label="Painel do mapa"
        {...sidebarGlow}
      >
        <button
          type="button"
          className="sheet-handle"
          aria-label={sheetOpen ? 'Recolher painel' : 'Expandir painel'}
          aria-expanded={sheetOpen}
          onClick={() => setSheetOpen((open) => !open)}
        >
          <span />
        </button>
        <header className="brand">
          <span className="brand-mark"><Icon name="building" size={18} /></span>
          <div className="brand-title-wrap">
            <h1>Atlas Urbano</h1>
            <p>Paulo Afonso · BA</p>
          </div>
          <button
            type="button"
            className="icon-button sidebar-quick-search"
            aria-label="Buscar no mapa"
            aria-hidden={!sidebarCollapsed}
            tabIndex={sidebarCollapsed ? 0 : -1}
            title="Buscar (/)"
            onClick={() => {
              setSidebarCollapsed(false);
              requestAnimationFrame(() => searchRef.current?.focus());
            }}
          >
            <Icon name="search" size={15} />
          </button>
          <button
            type="button"
            className={`icon-button${showAuth ? ' active' : ''}`}
            aria-expanded={showAuth}
            aria-label={user ? `Conta de ${user.nome}` : 'Entrar ou criar conta'}
            title={user ? `Entrou como ${user.nome}` : 'Entrar ou criar conta'}
            onClick={() => {
              setSidebarCollapsed(false);
              setShowAuth((open) => !open);
            }}
          >
            <Icon name="user" size={16} />
          </button>
          <button
            type="button"
            className={`icon-button sidebar-collapse-btn${sidebarCollapsed ? ' active' : ''}`}
            aria-label={sidebarCollapsed ? 'Expandir painel' : 'Recolher painel'}
            aria-expanded={!sidebarCollapsed}
            title={sidebarCollapsed ? 'Expandir painel (B)' : 'Recolher painel (B)'}
            onClick={() => {
              setSidebarCollapsed((c) => {
                const next = !c;
                if (next) setShowAuth(false);
                return next;
              });
            }}
          >
            <Icon name="sidebar" size={16} />
          </button>
        </header>
        <div className="sidebar-collapse-body" aria-hidden={sidebarCollapsed}>
          <div className="sidebar-collapse-inner">
            <div className={`auth-drawer${showAuth ? ' open' : ''}`} aria-hidden={!showAuth}>
              <div className="auth-drawer-inner">
                <AuthBox
                  apiUrl={API_URL}
                  user={user}
                  onAuth={(token, u) => {
                    guardarSessao({ token, user: u });
                    if (!lerSessao()) {
                      notify('Este navegador bloqueou o armazenamento: a sessão não pode ser mantida.', 'error');
                      return;
                    }
                    setUser(u);
                    setShowAuth(false);
                  }}
                  onLogout={() => {
                    limparSessao();
                    clearDataCaches();
                    setUser(null);
                    setShowAuth(false);
                  }}
                />
              </div>
            </div>
            <SearchBox ref={searchRef} apiUrl={API_URL} theme={theme} onPick={onSearchPick} onFocusChange={(focused) => focused && setSheetOpen(true)} />
            <div className="sidebar-body">
              <div key={selectedId ? 'building' : 'layers'} className={`sidebar-view ${selectedId ? 'is-building' : 'is-layers'}`}>
                {selectedId ? (
                  <BuildingCard
                    building={selectedProps ?? null}
                    previewTipo={selected3dFeature?.properties?.tipo}
                    center={selectedCenter}
                    heightM={height}
                    heightEstimated={heightEstimated}
                    theme={theme}
                    onClose={closeSelection}
                    onCenter={() => selectedCenter && mapRef.current?.flyTo({
                      center: selectedCenter,
                      zoom: Math.max(mapRef.current.getZoom(), ZOOM_PREDIO),
                      padding: panelPadding(0, sidebarCollapsedRef.current),
                      duration: 1240,
                      curve: 1.3,
                      easing: easeOutCubic,
                      essential: true,
                    })}
                    onSelectAddress={(id) => select(id, selected3dFeature)}
                    onCopy={copy}
                  />
                ) : (
                  <LayersPanel
                    counts={counts}
                    total={total}
                    gridLabel={gridLabel}
                    hiddenTipos={hiddenTipos}
                    theme={theme}
                    onToggleTipo={toggleTipo}
                    onOnlyTipo={onlyTipo}
                    onShowAllTipos={() => setHiddenTipos(new Set())}
                    showPontos={showPontos}
                    onShowPontos={setShowPontos}
                    soDoSelecionado={soDoSelecionado}
                    onSoDoSelecionado={setSoDoSelecionado}
                    hasSelection={Boolean(selectedId)}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </aside>

      <MapControls
        rotated={rotated}
        is3d={is3d}
        theme={theme}
        reportBtnRef={reportBtnRef}
        locating={locating}
        onZoomIn={() => mapRef.current?.zoomIn({ duration: 480, easing: easeOutCubic })}
        onZoomOut={() => mapRef.current?.zoomOut({ duration: 480, easing: easeOutCubic })}
        onResetNorth={() => mapRef.current?.easeTo({ bearing: 0, duration: 780, easing: easeOutCubic })}
        onToggle3d={toggle3d}
        onRecenter={recenter}
        onLocate={locate}
        onReport={openReport}
        onToggleTheme={toggleTheme}
      />

      <div className="spatial-hud glass glass-pill" aria-label="Modo de visualização do mapa">
        <span className={`spatial-dot ${hudMode.dot}`} aria-hidden="true" />
        <span className="spatial-mode">{hudMode.label}</span>
        <span className="spatial-zoom">z{zoom.toFixed(1)}</span>
      </div>

      <div
        className={`dynamic-island glass glass-pill${islandActive ? ' show' : ''}${hiddenTipos.size > 0 && !loading ? ' has-action' : ''}`}
        role="status"
        aria-live="polite"
      >
        {loading ? (
          <>
            <span className="spinner" aria-hidden="true" />
            <span>Carregando prédios…</span>
          </>
        ) : hiddenTipos.size > 0 ? (
          <>
            <span className="island-dot" aria-hidden="true" />
            <span>{visibleTiposCount} de {TIPOS_ORDEM.length} usos</span>
            <button
              type="button"
              className="island-reset"
              onClick={() => setHiddenTipos(new Set())}
            >
              Mostrar todos
            </button>
          </>
        ) : null}
      </div>

      <div className="toasts" aria-live="assertive">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast glass glass-pill ${toast.tone}${toast.closing ? ' closing' : ''}`}
            role={toast.tone === 'error' ? 'alert' : 'status'}
          >
            <Icon name={toast.tone === 'error' ? 'alert' : 'check'} size={15} />
            <span>{toast.text}</span>
          </div>
        ))}
      </div>

      {showReport && (
        <Suspense
          fallback={
            <div className="report-backdrop">
              <div
                className="report-bubble-fallback glass glass-elevated"
                style={
                  reportOrigin
                    ? {
                        left: `${reportOrigin.left}px`,
                        top: `${reportOrigin.top}px`,
                        width: `${reportOrigin.width}px`,
                        height: `${reportOrigin.height}px`,
                      }
                    : undefined
                }
              >
                <span className="spinner" aria-hidden="true" />
              </div>
            </div>
          }
        >
          <Report
            apiUrl={API_URL}
            theme={theme}
            closing={closingReport}
            originRect={reportOrigin}
            onClose={closeReport}
          />
        </Suspense>
      )}
    </div>
  );
}
