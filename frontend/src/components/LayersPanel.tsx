import { memo } from 'react';
import { corDoTipo, rotuloDoTipo, TIPOS_ORDEM, type Theme } from '../constants';
import { formatNumber } from '../format';
import { useAnimatedNumber } from '../hooks/useAnimatedNumber';
import { Icon } from './Icon';
import { SegmentedControl } from './SegmentedControl';

interface Props {
  counts: Record<string, number>;
  total: number;
  gridLabel: string | null;
  hiddenTipos: ReadonlySet<string>;
  theme?: Theme;
  onToggleTipo: (tipo: string) => void;
  onOnlyTipo: (tipo: string) => void;
  onShowAllTipos: () => void;
  showPontos: boolean;
  onShowPontos: (value: boolean) => void;
  soDoSelecionado: boolean;
  onSoDoSelecionado: (value: boolean) => void;
  hasSelection: boolean;
}

const ENDERECO_OPTIONS = [
  { value: 'all', label: 'Todos' },
  { value: 'selected', label: 'Só do selecionado' },
] as const;

export const LayersPanel = memo(function LayersPanel(props: Props) {
  const { counts, total, gridLabel, hiddenTipos, theme = 'dark' } = props;
  const animatedTotal = useAnimatedNumber(total);
  const max = Math.max(1, ...TIPOS_ORDEM.map((tipo) => counts[tipo] ?? 0));
  const visibleTotal = TIPOS_ORDEM.reduce((sum, tipo) => (!hiddenTipos.has(tipo) ? sum + (counts[tipo] ?? 0) : sum), 0);
  const segments = visibleTotal > 0
    ? TIPOS_ORDEM
        .filter((tipo) => !hiddenTipos.has(tipo) && (counts[tipo] ?? 0) > 0)
        .map((tipo) => {
          const n = counts[tipo] ?? 0;
          const pct = (n / visibleTotal) * 100;
          return { tipo, n, pct, cor: corDoTipo(tipo, theme) };
        })
    : [];

  return (
    <div className="layers">
      <div className="stat-hero">
        <span className="stat-value">{formatNumber(animatedTotal)}</span>
        <span className="stat-caption">
          <span className="stat-live-dot" aria-hidden="true" />
          {gridLabel ? 'edificações na área visível' : 'edificações na tela'}
        </span>
      </div>

      {segments.length > 0 && (
        <div className="composition-bar" role="group" aria-label="Distribuição por uso">
          {segments.map((seg) => (
            <button
              key={seg.tipo}
              type="button"
              className="composition-seg"
              style={{ flexGrow: seg.n, background: seg.cor }}
              title={`${rotuloDoTipo(seg.tipo)} · ${seg.pct >= 1 ? Math.round(seg.pct) : seg.pct.toFixed(1)}% (${formatNumber(seg.n)}) — clique para isolar`}
              aria-label={`Ver apenas ${rotuloDoTipo(seg.tipo)}: ${Math.round(seg.pct)}%`}
              onClick={() => props.onOnlyTipo(seg.tipo)}
            />
          ))}
        </div>
      )}

      <div className="section-head">
        <h2 className="section-label">Uso da edificação</h2>
        {hiddenTipos.size > 0 && (
          <button type="button" className="link-button" onClick={props.onShowAllTipos}>Mostrar todos</button>
        )}
      </div>
      <ul className="tipo-list" aria-label="Filtrar por uso">
        {TIPOS_ORDEM.map((tipo) => {
          const visible = !hiddenTipos.has(tipo);
          const n = counts[tipo] ?? 0;
          const cor = corDoTipo(tipo, theme);
          const pct = visible && visibleTotal > 0 && n > 0 ? (n / visibleTotal) * 100 : null;
          const pctText = pct === null ? null : pct >= 1 ? `${Math.round(pct)}%` : '<1%';
          return (
            <li key={tipo}>
              <button
                type="button"
                className={`tipo-row${visible ? '' : ' off'}`}
                style={{ ['--tipo' as string]: cor }}
                aria-pressed={visible}
                title="Clique para mostrar ou esconder. Clique duplo para ver só este uso."
                onClick={() => props.onToggleTipo(tipo)}
                onDoubleClick={() => props.onOnlyTipo(tipo)}
              >
                <span className="swatch" style={{ background: cor }} />
                <span className="tipo-name">{rotuloDoTipo(tipo)}</span>
                {visible ? (
                  <span className="tipo-count">
                    {formatNumber(n)}
                    {pctText && <span className="tipo-pct"> · {pctText}</span>}
                  </span>
                ) : (
                  <span className="tipo-hidden-badge">oculto</span>
                )}
                <span className="tipo-bar" aria-hidden="true">
                  <span style={{ width: visible ? `${(n / max) * 100}%` : 0, background: cor }} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <h2 className="section-label">Endereços sem prédio</h2>
      <div className="option-card">
        <label className="switch-row">
          <span>
            <strong>Mostrar endereços</strong>
            <span className="muted">Pontos do CNEFE sem footprint mapeado</span>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={props.showPontos} onChange={(e) => props.onShowPontos(e.target.checked)} />
        </label>
        <div className={`collapsible${props.showPontos ? ' open' : ''}`} aria-hidden={!props.showPontos}>
          <div className="collapsible-inner">
            <div className="option-card-extra">
              <SegmentedControl
                ariaLabel="Quais endereços mostrar"
                value={props.soDoSelecionado ? 'selected' : 'all'}
                onChange={(val) => props.onSoDoSelecionado(val === 'selected')}
                options={ENDERECO_OPTIONS}
              />
              {props.soDoSelecionado && !props.hasSelection && (
                <p className="muted small">Selecione um prédio no mapa para ver os endereços dele.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <p className="hint">
        <Icon name="info" size={14} />
        <span>
          {gridLabel
            ? `Visão afastada: cada quadrado resume ${gridLabel}, na cor do uso predominante. Aproxime ou toque num quadrado para ver os prédios.`
            : 'Toque num prédio para ver os dados e vê-lo em 3D. Afastando o mapa, os prédios viram pontos e depois uma grade de densidade.'}
        </span>
      </p>
    </div>
  );
});
