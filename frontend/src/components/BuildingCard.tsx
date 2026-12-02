import { memo } from 'react';
import { corDoTipo, FONTE_PONTO, rotuloDoTipo, type Theme } from '../constants';
import { formatArea, formatNumber, titleCase } from '../format';
import { Icon } from './Icon';

export interface BuildingAddress {
  id: string;
  endereco: string | null;
  estabelecimento: string | null;
  tipo: string;
}

export interface BuildingProps {
  id: string;
  area_m2: number | null;
  tipo: string;
  endereco: string | null;
  bairro: string | null;
  estabelecimento: string | null;
  num_pavimentos: number | null;
  fonte: string | null;
  geometry_key?: string;
  enderecos?: BuildingAddress[];
}

interface Props {
  building: BuildingProps | null;
  previewTipo?: string;
  center: [number, number] | null;
  heightM: number;
  heightEstimated: boolean;
  theme?: Theme;
  onClose: () => void;
  onCenter: () => void;
  onSelectAddress: (id: string) => void;
  onCopy: (text: string, label: string) => void;
}

export const BuildingCard = memo(function BuildingCard({ building, previewTipo, center, heightM, heightEstimated, theme = 'dark', ...actions }: Props) {
  const tipo = building?.tipo ?? previewTipo ?? 'desconhecido';
  const tipoColor = corDoTipo(tipo, theme);
  const title = titleCase(building?.estabelecimento || building?.endereco) || 'Edificação sem endereço';
  const subtitle = building?.estabelecimento ? titleCase(building.endereco) : null;
  const semPredio = building?.fonte === FONTE_PONTO;
  const outros = (building?.enderecos ?? []).filter((e) => e.id !== building?.id);
  const osmUrl = center
    ? `https://www.openstreetmap.org/?mlat=${center[1].toFixed(6)}&mlon=${center[0].toFixed(6)}#map=19/${center[1].toFixed(6)}/${center[0].toFixed(6)}`
    : null;

  return (
    <article className="building" style={{ ['--tipo' as string]: tipoColor }} aria-busy={!building}>
      <header className="card-head">
        <button type="button" className="icon-button" aria-label="Voltar" onClick={actions.onClose}>
          <Icon name="back" size={18} />
        </button>
        <span className="tipo-pill" style={{ ['--tipo' as string]: tipoColor }}>
          <span className="swatch" />
          {rotuloDoTipo(tipo)}
        </span>
        <button type="button" className="icon-button" aria-label="Fechar" onClick={actions.onClose}>
          <Icon name="close" size={16} />
        </button>
      </header>

      {!building ? (
        <>
          <div className="skeleton skeleton-line title" aria-hidden="true" />
          <div className="skeleton skeleton-line sub" aria-hidden="true" />
          <dl className="facts" aria-hidden="true">
            <div className="skeleton skeleton-tile" />
            <div className="skeleton skeleton-tile" />
            <div className="skeleton skeleton-tile" />
          </dl>
          <div className="actions" aria-hidden="true">
            <span className="skeleton skeleton-pill" />
            <span className="skeleton skeleton-pill" />
          </div>
        </>
      ) : (
        <>
          <h2 className="building-title">{title}</h2>
          {subtitle && <p className="building-sub">{subtitle}</p>}
          <p className="building-sub muted">{titleCase(building.bairro) || 'Bairro não informado'}</p>

          <dl className="facts">
            <div>
              <dt>Área</dt>
              <dd>{semPredio ? '—' : formatArea(building.area_m2) ?? '—'}</dd>
            </div>
            <div>
              <dt>Pavimentos</dt>
              <dd>{building.num_pavimentos ? formatNumber(building.num_pavimentos) : '—'}</dd>
            </div>
            <div>
              <dt>Altura {heightEstimated ? 'est.' : ''}</dt>
              <dd>{formatNumber(heightM)} m</dd>
              <span className="height-meter" aria-hidden="true">
                <span style={{ width: `${Math.min(100, Math.max(8, (heightM / 30) * 100))}%` }} />
              </span>
            </div>
          </dl>

          <div className="actions">
            <button type="button" className="glass-button primary" onClick={actions.onCenter}>
              <Icon name="locate" size={16} /> Centralizar
            </button>
            {building.endereco && (
              <button type="button" className="glass-button" onClick={() => actions.onCopy(titleCase(building.endereco), 'Endereço copiado')}>
                <Icon name="copy" size={16} /> Copiar
              </button>
            )}
            <button
              type="button"
              className="glass-button icon-only"
              aria-label="Compartilhar link do prédio"
              title="Compartilhar link"
              onClick={() => actions.onCopy(window.location.href, 'Link copiado')}
            >
              <Icon name="share" size={16} />
            </button>
            {osmUrl && (
              <a className="glass-button compact" href={osmUrl} target="_blank" rel="noreferrer">
                <Icon name="external" size={16} /> OSM
              </a>
            )}
          </div>

          {outros.length > 0 && (
            <>
              <h3 className="section-label">Também neste prédio · {outros.length}</h3>
              <ul className="address-list">
                {outros.map((item) => (
                  <li key={item.id}>
                    <button type="button" className="result-row" onClick={() => actions.onSelectAddress(item.id)}>
                      <span className="swatch" style={{ background: corDoTipo(item.tipo, theme) }} />
                      <span className="result-text">
                        <strong>{titleCase(item.estabelecimento || item.endereco) || 'Sem endereço'}</strong>
                        <span className="muted">{[item.estabelecimento ? titleCase(item.endereco) : null, rotuloDoTipo(item.tipo)].filter(Boolean).join(' · ')}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <footer className="provenance">
            <span>{semPredio ? 'Endereço sem footprint (CNEFE)' : `Footprint: ${building.fonte || 'não informado'}`}</span>
            <button type="button" className="link-button" onClick={() => actions.onCopy(building.id, 'ID copiado')}>ID {building.id}</button>
          </footer>
        </>
      )}
    </article>
  );
});
