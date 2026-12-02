import { memo, type MouseEvent, type ReactNode, type RefObject } from 'react';
import type { Theme } from '../constants';
import { useGlassGlow } from '../hooks/useGlassGlow';
import { Icon } from './Icon';

interface Props {
  rotated: boolean;
  is3d: boolean;
  locating: boolean;
  theme: Theme;
  reportBtnRef?: RefObject<HTMLButtonElement | null>;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetNorth: () => void;
  onToggle3d: () => void;
  onRecenter: () => void;
  onLocate: () => void;
  onReport: (origin?: DOMRect) => void;
  onToggleTheme: (event?: MouseEvent<HTMLElement>) => void;
}

function ControlGroup({ children }: { children: ReactNode }) {
  const glow = useGlassGlow<HTMLDivElement>();
  return (
    <div className="glass glass-chrome control-group" {...glow}>
      {children}
    </div>
  );
}

function ControlTooltip({ label, kbd }: { label: string; kbd?: string }) {
  return (
    <span className="control-tooltip" aria-hidden="true">
      <span>{label}</span>
      {kbd && <kbd>{kbd}</kbd>}
    </span>
  );
}

export const MapControls = memo(function MapControls({
  rotated,
  is3d,
  locating,
  theme,
  reportBtnRef,
  onZoomIn,
  onZoomOut,
  onResetNorth,
  onToggle3d,
  onRecenter,
  onLocate,
  onReport,
  onToggleTheme,
}: Props) {
  return (
    <nav className="controls" aria-label="Controles do mapa">
      <ControlGroup>
        <button type="button" className="control" aria-label="Aproximar" onClick={onZoomIn}>
          <Icon name="plus" />
          <ControlTooltip label="Aproximar" kbd="+" />
        </button>
        <span className="control-sep" />
        <button type="button" className="control" aria-label="Afastar" onClick={onZoomOut}>
          <Icon name="minus" />
          <ControlTooltip label="Afastar" kbd="-" />
        </button>
      </ControlGroup>

      <ControlGroup>
        <button
          type="button"
          className={`control compass${rotated ? ' rotated' : ''}`}
          aria-label="Apontar para o norte"
          onClick={onResetNorth}
        >
          <span style={{ transform: 'rotate(var(--map-bearing, 0deg))' }}>
            <Icon name="compass" />
          </span>
          <ControlTooltip label="Apontar para o norte" />
        </button>
        <span className="control-sep" />
        <button
          type="button"
          className={`control${is3d ? ' on' : ''}`}
          aria-pressed={is3d}
          aria-label={is3d ? 'Desativar vista 3D' : 'Ativar vista 3D'}
          onClick={onToggle3d}
        >
          <span className="control-text">{is3d ? '3D' : '2D'}</span>
          <ControlTooltip label={is3d ? 'Vista 2D plana' : 'Vista 3D e prédios'} kbd="3" />
        </button>
      </ControlGroup>

      <ControlGroup>
        <button type="button" className="control" aria-label="Ver a cidade inteira" onClick={onRecenter}>
          <Icon name="home" />
          <ControlTooltip label="Ver a cidade inteira" />
        </button>
        <span className="control-sep" />
        <button
          type="button"
          className={`control${locating ? ' busy' : ''}`}
          aria-label="Minha localização"
          onClick={onLocate}
        >
          <Icon name="locate" />
          <ControlTooltip label="Minha localização" />
        </button>
      </ControlGroup>

      <ControlGroup>
        <button
          ref={reportBtnRef}
          type="button"
          className="control"
          aria-label="Relatório"
          onClick={(event) => onReport(event.currentTarget.getBoundingClientRect())}
        >
          <Icon name="chart" />
          <ControlTooltip label="Relatório" kbd="R" />
        </button>
        <span className="control-sep" />
        <button
          type="button"
          className="control"
          aria-label={theme === 'light' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
          onClick={(event) => onToggleTheme(event)}
        >
          <Icon name={theme === 'light' ? 'moon' : 'sun'} />
          <ControlTooltip label={theme === 'light' ? 'Tema escuro' : 'Tema claro'} kbd="T" />
        </button>
      </ControlGroup>
    </nav>
  );
});
