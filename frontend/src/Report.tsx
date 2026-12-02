import { startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { corDoTipo, rotuloDoTipo, TIPOS_ORDEM, type Theme } from './constants';
import { getStats, peekStats, type Stats } from './dataCache';
import { formatArea, formatNumber, titleCase } from './format';
import { Icon } from './components/Icon';
import { useGlassGlow } from './hooks/useGlassGlow';

export interface RectSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

type UsoRow = { key: string; label: string; n: number; color: string };

function normalizarBairro(nome: string): string {
  return nome.replace(/\s+\d+\s*$/, '').trim() || nome;
}

function BarList({
  rows,
  color,
  total,
  hoveredKey,
  onHoverKey,
  onSelectKey,
}: {
  rows: { key: string; label: string; n: number; color?: string }[];
  color?: string;
  total?: number;
  hoveredKey?: string | null;
  onHoverKey?: (key: string | null) => void;
  onSelectKey?: (key: string) => void;
}) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="bar-list">
      {rows.map((row) => {
        const pct = total && total > 0 ? (row.n / total) * 100 : null;
        const pctLabel = pct === null ? null : pct >= 1 ? `${Math.round(pct)}%` : '<1%';
        const isHighlighted = hoveredKey === row.key;
        return (
          <li
            key={row.key}
            className={`${isHighlighted ? 'highlighted' : ''}${onSelectKey ? ' interactive' : ''}`.trim() || undefined}
            onMouseEnter={onHoverKey ? () => onHoverKey(row.key) : undefined}
            onMouseLeave={onHoverKey ? () => onHoverKey(null) : undefined}
            onClick={onSelectKey ? () => onSelectKey(row.key) : undefined}
          >
            <span className="bar-label">{row.label}</span>
            <span className="bar-value">
              {formatNumber(row.n)}
              {pctLabel && <span className="bar-pct"> ({pctLabel})</span>}
            </span>
            <span className="bar-track" aria-hidden="true">
              <span style={{ width: `${(row.n / max) * 100}%`, background: row.color ?? color }} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function DonutChart({
  slices,
  total,
  activeKey,
  hoveredKey,
  onHoverKey,
  onSelectKey,
}: {
  slices: UsoRow[];
  total: number;
  activeKey: string;
  hoveredKey: string | null;
  onHoverKey: (key: string | null) => void;
  onSelectKey: (key: string) => void;
}) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const focusKey = hoveredKey ?? (activeKey !== 'todos' ? activeKey : null);
  const focusSlice = focusKey ? slices.find((s) => s.key === focusKey) : null;

  let cursor = 0;
  const arcData = total > 0
    ? slices.map((slice) => {
        const length = (slice.n / total) * circumference;
        const start = cursor;
        cursor += length;
        return { ...slice, length, start };
      })
    : [];

  return (
    <div className="donut-wrap">
      <svg className="donut-svg" viewBox="0 0 156 156" role="img" aria-label="Distribuição percentual por uso">
        <circle className="donut-track" cx="78" cy="78" r={radius} fill="none" strokeWidth="15" />
        <g transform="rotate(-90 78 78)">
          {arcData.map((arc) => {
            const isFocused = focusKey === arc.key;
            const dimmed = Boolean(focusKey && !isFocused);
            const gap = arcData.length > 1 && arc.length > 4 ? 2.5 : 0;
            const dash = Math.max(0.8, arc.length - gap);
            return (
              <circle
                key={arc.key}
                cx="78"
                cy="78"
                r={radius}
                fill="none"
                stroke={arc.color}
                strokeWidth={isFocused ? 19 : 15}
                strokeLinecap={gap > 0 ? 'round' : 'butt'}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={-arc.start}
                className={`donut-slice${dimmed ? ' dimmed' : ''}`}
                onMouseEnter={() => onHoverKey(arc.key)}
                onMouseLeave={() => onHoverKey(null)}
                onClick={() => onSelectKey(arc.key)}
              >
                <title>{`${arc.label}: ${formatNumber(arc.n)} (${Math.round((arc.n / total) * 100)}%)`}</title>
              </circle>
            );
          })}
        </g>
      </svg>
      <div className="donut-center">
        {focusSlice && total > 0 ? (
          <>
            <strong>
              {((focusSlice.n / total) * 100) >= 1
                ? `${Math.round((focusSlice.n / total) * 100)}%`
                : '<1%'}
            </strong>
            <span>{focusSlice.label}</span>
          </>
        ) : (
          <>
            <strong>{formatNumber(total)}</strong>
            <span>{total === 1 ? 'edificação' : 'edificações'}</span>
          </>
        )}
      </div>
    </div>
  );
}

const SKELETON_WIDTHS = ['88%', '72%', '56%', '42%', '30%', '22%'];

function SkeletonBars({ count }: { count: number }) {
  return (
    <div className="skeleton-bars" aria-hidden="true">
      {SKELETON_WIDTHS.slice(0, count).map((width, index) => (
        <div key={index} className="skeleton-bar-row">
          <div className="skeleton skeleton-bar-label" style={{ width: index % 2 === 0 ? '36%' : '28%' }} />
          <div className="skeleton skeleton-bar-track" style={{ width }} />
        </div>
      ))}
    </div>
  );
}

export default function Report({
  apiUrl,
  theme = 'dark',
  closing = false,
  originRect = null,
  onClose,
}: {
  apiUrl: string;
  theme?: Theme;
  closing?: boolean;
  originRect?: RectSnapshot | null;
  onClose: () => void;
}) {
  const [filtroTipo, setFiltroTipo] = useState('todos');
  const [filtroBairros, setFiltroBairros] = useState<string[]>([]);
  const [buscaBairro, setBuscaBairro] = useState('');
  const [base, setBase] = useState<Stats | null>(() => peekStats(apiUrl, ''));
  const [stats, setStats] = useState<{ key: string; value: Stats } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hoveredTipo, setHoveredTipo] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const activeAnimRef = useRef<Animation | null>(null);
  const morphMetricsRef = useRef<{
    dx: number;
    dy: number;
    sx: number;
    sy: number;
    pillRadius: string;
    midRadius: string;
    finalRadius: string;
  } | null>(null);
  const reportGlow = useGlassGlow<HTMLElement>();

  useLayoutEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof el.animate !== 'function') return;

    const target = el.getBoundingClientRect();
    const finalRadius = getComputedStyle(el).borderRadius || '32px';
    const pillPx = Math.round(Math.max(target.width, target.height) / 2);
    const fourCorners = finalRadius.includes(' ');
    const pillRadius = fourCorners ? `${pillPx}px ${pillPx}px ${pillPx}px ${pillPx}px` : `${pillPx}px`;
    const midRadius = fourCorners ? '72px 72px 72px 72px' : '72px';

    const dx = originRect
      ? originRect.left + originRect.width / 2 - (target.left + target.width / 2)
      : 0;
    const dy = originRect
      ? originRect.top + originRect.height / 2 - (target.top + target.height / 2)
      : 24;
    const sx = originRect
      ? Math.max(0.02, originRect.width / Math.max(1, target.width))
      : 0.88;
    const sy = originRect
      ? Math.max(0.02, originRect.height / Math.max(1, target.height))
      : 0.88;

    morphMetricsRef.current = { dx, dy, sx, sy, pillRadius, midRadius, finalRadius };

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    activeAnimRef.current?.cancel();
    const anim = el.animate(
      [
        {
          offset: 0,
          transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`,
          borderRadius: pillRadius,
          opacity: 0.72,
        },
        {
          offset: 0.42,
          transform: `translate3d(${(dx * 0.22).toFixed(1)}px, ${(dy * 0.22).toFixed(1)}px, 0) scale(${(sx + (1 - sx) * 0.58).toFixed(4)}, ${(sy + (1 - sy) * 0.58).toFixed(4)})`,
          borderRadius: midRadius,
          opacity: 1,
        },
        {
          offset: 1,
          transform: 'translate3d(0px, 0px, 0) scale(1, 1)',
          borderRadius: finalRadius,
          opacity: 1,
        },
      ],
      {
        duration: 1100,
        easing: 'cubic-bezier(0.22, 1.03, 0.36, 1)',
        fill: 'both',
      },
    );
    activeAnimRef.current = anim;
    anim.onfinish = () => {
      if (activeAnimRef.current === anim) {
        anim.cancel();
        activeAnimRef.current = null;
      }
    };
    return () => {
      if (activeAnimRef.current === anim) {
        anim.cancel();
        activeAnimRef.current = null;
      }
    };
  }, [originRect]);

  useLayoutEffect(() => {
    if (!closing) return;
    const el = sectionRef.current;
    if (!el || typeof el.animate !== 'function') return;

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const m = morphMetricsRef.current ?? {
      dx: 0,
      dy: 24,
      sx: 0.88,
      sy: 0.88,
      pillRadius: '500px',
      midRadius: '72px',
      finalRadius: '32px',
    };

    activeAnimRef.current?.cancel();
    const anim = el.animate(
      [
        {
          offset: 0,
          transform: 'translate3d(0px, 0px, 0) scale(1, 1)',
          borderRadius: m.finalRadius,
          opacity: 1,
        },
        {
          offset: 0.62,
          transform: `translate3d(${(m.dx * 0.65).toFixed(1)}px, ${(m.dy * 0.65).toFixed(1)}px, 0) scale(${(m.sx + (1 - m.sx) * 0.34).toFixed(4)}, ${(m.sy + (1 - m.sy) * 0.34).toFixed(4)})`,
          borderRadius: m.midRadius,
          opacity: 0.9,
        },
        {
          offset: 1,
          transform: `translate3d(${m.dx.toFixed(1)}px, ${m.dy.toFixed(1)}px, 0) scale(${m.sx.toFixed(4)}, ${m.sy.toFixed(4)})`,
          borderRadius: m.pillRadius,
          opacity: 0,
        },
      ],
      {
        duration: 780,
        easing: 'cubic-bezier(0.32, 0, 0.24, 1)',
        fill: 'forwards',
      },
    );
    activeAnimRef.current = anim;
  }, [closing]);

  const bairros = useMemo(() => {
    const counts = new Map<string, number>();
    for (const [raw, count] of Object.entries(base?.by_bairro ?? {})) {
      const label = normalizarBairro(raw);
      counts.set(label, (counts.get(label) ?? 0) + count);
    }
    return [...counts.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [base]);

  const bairrosFiltrados = useMemo(() => {
    const q = buscaBairro.trim().toLocaleLowerCase('pt-BR');
    return q ? bairros.filter((b) => b.toLocaleLowerCase('pt-BR').includes(q)) : bairros;
  }, [bairros, buscaBairro]);

  useEffect(() => {
    const cached = peekStats(apiUrl, '');
    if (cached) {
      startTransition(() => setBase(cached));
      return;
    }
    const controller = new AbortController();
    getStats(apiUrl, '', controller.signal)
      .then((data) => startTransition(() => setBase(data)))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        startTransition(() => setError(err instanceof Error ? err.message : 'Erro ao carregar relatório'));
      });
    return () => controller.abort();
  }, [apiUrl]);

  const isDefault = filtroTipo === 'todos' && filtroBairros.length === 0;
  const statsKey = `${filtroTipo}|${[...filtroBairros].sort().join('|')}`;

  useEffect(() => {
    if (!base || isDefault) return;
    const params = new URLSearchParams();
    if (filtroTipo !== 'todos') params.set('tipo', filtroTipo);
    Object.keys(base.by_bairro)
      .filter((raw) => filtroBairros.includes(normalizarBairro(raw)))
      .forEach((bairro) => params.append('bairro', bairro));
    const query = params.toString();
    const cached = peekStats(apiUrl, query);
    if (cached) {
      startTransition(() => {
        setError(null);
        setStats({ key: statsKey, value: cached });
      });
      return;
    }
    const controller = new AbortController();
    getStats(apiUrl, query, controller.signal)
      .then((result) => {
        startTransition(() => {
          setError(null);
          setStats({ key: statsKey, value: result });
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        startTransition(() => setError(err instanceof Error ? err.message : 'Erro ao carregar relatório'));
      });
    return () => controller.abort();
  }, [apiUrl, base, filtroTipo, filtroBairros, isDefault, statsKey]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const visibleStats = isDefault ? base : stats?.key === statsKey ? stats.value : null;
  const porTipo: UsoRow[] = TIPOS_ORDEM
    .map((tipo) => ({ key: tipo, label: rotuloDoTipo(tipo), n: visibleStats?.by_tipo?.[tipo] ?? 0, color: corDoTipo(tipo, theme) }))
    .filter((row) => row.n > 0);
  const porBairro = [...Object.entries(visibleStats?.by_bairro ?? {})
    .reduce((acc, [raw, n]) => acc.set(normalizarBairro(raw), (acc.get(normalizarBairro(raw)) ?? 0) + n), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1])
    .map(([nome, n]) => ({ key: nome, label: titleCase(nome), n }));
  const resumoFiltros = `Uso: ${filtroTipo === 'todos' ? 'todos' : rotuloDoTipo(filtroTipo)} · Bairros: ${filtroBairros.length === 0 ? 'todos' : filtroBairros.map(titleCase).join(', ')}`;

  const toggleBairro = (bairro: string) =>
    setFiltroBairros((list) => (list.includes(bairro) ? list.filter((b) => b !== bairro) : [...list, bairro]));

  const toggleTipoFilter = (tipo: string) =>
    setFiltroTipo((current) => (current === tipo ? 'todos' : tipo));

  return (
    <div
      className={`report-backdrop${closing ? ' closing' : ''}`}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        ref={sectionRef}
        className={`report glass glass-elevated${closing ? ' closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        {...reportGlow}
      >
        <header className="report-head report-body-fade">
          <div>
            <h2 id="report-title">Relatório de edificações</h2>
            <p className="muted">Paulo Afonso · BA — área com cobertura de footprints</p>
          </div>
          <div className="report-actions">
            <button type="button" className="glass-button primary" onClick={() => window.print()}>
              <Icon name="print" size={16} /> Exportar PDF
            </button>
            <button type="button" className="icon-button" aria-label="Fechar relatório" onClick={onClose}>
              <Icon name="close" size={16} />
            </button>
          </div>
        </header>

        <p className="print-only">{resumoFiltros}</p>

        <div className="report-grid report-body-fade">
          <aside className="report-filters">
            <h3 className="section-label">Uso</h3>
            <div className="chip-wrap">
              <button type="button" className={`chip${filtroTipo === 'todos' ? ' on' : ''}`} onClick={() => setFiltroTipo('todos')}>Todos</button>
              {TIPOS_ORDEM.map((tipo) => (
                <button
                  key={tipo}
                  type="button"
                  className={`chip${filtroTipo === tipo ? ' on' : ''}`}
                  style={{ ['--tipo' as string]: corDoTipo(tipo, theme) }}
                  onClick={() => setFiltroTipo(tipo)}
                >
                  <span className="swatch" />{rotuloDoTipo(tipo)}
                </button>
              ))}
            </div>

            <div className="section-head">
              <h3 className="section-label">Bairros {filtroBairros.length > 0 && `· ${filtroBairros.length}`}</h3>
              {filtroBairros.length > 0 && <button type="button" className="link-button" onClick={() => setFiltroBairros([])}>Limpar</button>}
            </div>
            <div className="search-field compact">
              <Icon name="search" size={16} className="search-icon" />
              <input type="search" placeholder="Filtrar bairros" aria-label="Filtrar bairros" value={buscaBairro} onChange={(e) => setBuscaBairro(e.target.value)} />
            </div>
            <ul className="check-list">
              {bairrosFiltrados.map((bairro) => (
                <li key={bairro}>
                  <label>
                    <input type="checkbox" checked={filtroBairros.includes(bairro)} onChange={() => toggleBairro(bairro)} />
                    <span>{titleCase(bairro)}</span>
                  </label>
                </li>
              ))}
              {base && bairrosFiltrados.length === 0 && <li className="muted pad">Nenhum bairro com esse nome.</li>}
            </ul>
          </aside>

          <div className="report-content">
            {error && (
              <p className="toast glass glass-pill error" role="alert">
                <Icon name="alert" size={15} />
                <span>Erro ao carregar: {error}</span>
              </p>
            )}
            <div className="report-kpis">
              {visibleStats ? (
                <>
                  <div className="kpi-tile">
                    <span className="kpi-label">Edificações{isDefault ? '' : ' filtradas'}</span>
                    <strong className="kpi-value">{formatNumber(visibleStats.total)}</strong>
                  </div>
                  <div className="kpi-tile">
                    <span className="kpi-label">Área de telhados</span>
                    <strong className="kpi-value">{formatArea(visibleStats.area_total_m2) ?? '—'}</strong>
                  </div>
                  <div className="kpi-tile">
                    <span className="kpi-label">Área média</span>
                    <strong className="kpi-value">{formatArea(visibleStats.area_media_m2) ?? '—'}</strong>
                  </div>
                </>
              ) : (
                <>
                  <div className="skeleton skeleton-tile" aria-hidden="true" />
                  <div className="skeleton skeleton-tile" aria-hidden="true" />
                  <div className="skeleton skeleton-tile" aria-hidden="true" />
                </>
              )}
            </div>

            <h3 className="section-label">Por uso</h3>
            {visibleStats ? (
              <div className="report-uso-grid">
                <DonutChart
                  slices={porTipo}
                  total={visibleStats.total}
                  activeKey={filtroTipo}
                  hoveredKey={hoveredTipo}
                  onHoverKey={setHoveredTipo}
                  onSelectKey={toggleTipoFilter}
                />
                <BarList
                  rows={porTipo}
                  total={visibleStats.total}
                  hoveredKey={hoveredTipo}
                  onHoverKey={setHoveredTipo}
                  onSelectKey={toggleTipoFilter}
                />
              </div>
            ) : (
              <SkeletonBars count={5} />
            )}
            <h3 className="section-label">Por bairro · {porBairro.length}</h3>
            {visibleStats ? <BarList rows={porBairro} total={visibleStats.total} color="var(--accent)" /> : <SkeletonBars count={6} />}
          </div>
        </div>
      </section>
    </div>
  );
}
