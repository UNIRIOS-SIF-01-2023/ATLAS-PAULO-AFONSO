import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MapLibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Theme } from '../constants';
import { basemapUrl, styleBasemap } from '../mapLayers';

const ORBIT_CENTER: [number, number] = [-38.223898, -9.402317];
const ORBIT_RADIUS_LNG = 0.011;
const ORBIT_RADIUS_LAT = 0.0085;
const ORBIT_ZOOM = 13.8;
const ORBIT_PITCH = 50;
// Volta completa de 360° em 115 segundos para manter movimento quase imperceptível.
const ORBIT_SPEED_RAD = (Math.PI * 2) / 115;

/**
 * Fundo da tela de login: renderiza apenas o mapa base em órbita lenta e
 * desfocada, sem carregar feições, quadras ou endpoints autenticados.
 */
export function AuthMapBackdrop({ theme }: { theme: Theme }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const themeRef = useRef(theme);
  const prevThemeRef = useRef(theme);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let map: MapLibreMap;
    try {
      map = new maplibregl.Map({
        container,
        style: basemapUrl(themeRef.current),
        center: [ORBIT_CENTER[0] + ORBIT_RADIUS_LNG, ORBIT_CENTER[1]],
        zoom: ORBIT_ZOOM,
        pitch: ORBIT_PITCH,
        bearing: -18,
        interactive: false,
        attributionControl: false,
        hash: false,
        renderWorldCopies: false,
        trackResize: true,
        fadeDuration: 520,
      });
    } catch {
      return;
    }

    mapRef.current = map;
    map.on('style.load', () => {
      styleBasemap(map, themeRef.current, { hideLabels: true });
      setReady(true);
    });
    map.on('error', () => {
      // Falha de rede ou WebGL no fundo degrada silenciosamente para --bg.
    });

    const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    let rafId: number | null = null;
    if (!reduced) {
      let angle = 0;
      let lastTime = performance.now();
      const tick = (now: number) => {
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;
        if (!document.hidden) {
          angle = (angle + dt * ORBIT_SPEED_RAD) % (Math.PI * 2);
          const lng = ORBIT_CENTER[0] + Math.cos(angle) * ORBIT_RADIUS_LNG;
          const lat = ORBIT_CENTER[1] + Math.sin(angle) * ORBIT_RADIUS_LAT;
          const bearing = ((angle * 180) / Math.PI - 18) % 360;
          map.jumpTo({ center: [lng, lat], bearing });
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (prevThemeRef.current === theme) return;
    prevThemeRef.current = theme;
    mapRef.current?.setStyle(basemapUrl(theme));
  }, [theme]);

  return (
    <div className="auth-bg" aria-hidden="true">
      <div className={`auth-map-wrap${ready ? ' ready' : ''}`}>
        <div ref={containerRef} className="auth-map-canvas" />
      </div>
      <span className="auth-map-veil" />
      <span className="auth-noise" />
    </div>
  );
}
