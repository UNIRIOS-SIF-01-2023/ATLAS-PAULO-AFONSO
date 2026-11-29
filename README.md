# Atlas Urbano de Paulo Afonso — MVP

Visualizador de **edificações reais** sobre um mapa interativo, aplicado a Paulo Afonso/BA. O sistema cruza fontes abertas (polígonos de prédios do Overture Maps, com o OpenStreetMap como fallback, e endereços do CNEFE/IBGE), grava o resultado num banco espacial e o expõe por uma API REST (tiles vetoriais para o mapa, GeoJSON para detalhe e agregados), consumida por um frontend com mapa 3D em níveis de detalhe, busca, filtros por tipo de uso, cartão do prédio e relatório exportável.

> **Retrato estatístico, não cadastro oficial.** Pegada de edificação ≠ área construída, e *footprint* ≠ terreno. Os números refletem as fontes usadas (CNEFE 2022, Overture e OSM) e herdam as limitações delas (ver [Limitações conhecidas](#limitações-conhecidas)).

## Equipe

Projeto da turma de Sistemas de Informação, Paulo Afonso – BA.

| Função | Nome |
| --- | --- |
| Líder da equipe | Caio Lúcio |
| Membro | Arthur Henrique |
| Membro | Elliton Luís |
| Membro | Rafael Santos |
| Membro | Luís Gustavo |
| Membro | João Almeida |

Repositório: <https://github.com/NOXXD-COMPANY/ATLAS-PAULO-AFONSO>

## Sumário

1. [Problema e objetivo](#problema-e-objetivo)
2. [Fluxo do sistema](#fluxo-do-sistema)
3. [Dados usados](#dados-usados)
4. [Como rodar](#como-rodar)
5. [Arquitetura](#arquitetura)
6. [API](#api)
7. [Modelo de dados](#modelo-de-dados)
8. [Testes](#testes)
9. [Plano original e implementação](#plano-original-e-implementação)
10. [Requisitos e estado de implementação](#requisitos-e-estado-de-implementação)
11. [Casos de uso](#casos-de-uso)
12. [Decisões de engenharia](#decisões-de-engenharia)
13. [Limitações conhecidas](#limitações-conhecidas)
14. [Roadmap](#roadmap)
15. [Estrutura do repositório](#estrutura-do-repositório)

---

## Problema e objetivo

Nenhuma fonte aberta responde sozinha à pergunta *"o que existe em cada prédio da cidade e onde ele está?"*:

- o **Overture Maps** (e, como complemento, o **OpenStreetMap**) fornece a **forma** (polígono) de cada edificação, com pouca informação de uso;
- o **CNEFE (IBGE)** fornece **endereço e espécie do estabelecimento** (residencial, comercial, religioso etc.), mas apenas como pontos.

O projeto integra as fontes: cada ponto de endereço é associado, por relação espacial, à edificação que o contém. O polígono vem do Overture (ou do OSM, onde o Overture não tem) e o tipo de uso vem do IBGE. O resultado serve para consulta por usuários não técnicos e como base para estatísticas por recorte territorial e, futuramente, para priorizar conferência de campo.

## Fluxo do sistema

```
dados abertos: Overture + OSM (polígonos) · QG/CNEFE (endereços)
        ↓
    ETL em Python (importacao/import_data.py → pacote importacao/)
        ↓
    MySQL (banco de rascunho `ATLAS_STAGE` → banco de produção `ATLAS`)
        ↓
    FastAPI
      /api/map/meta · /api/map/overview · /api/tiles/{z}/{x}/{y}.pbf   (mapa)
      /api/buildings/{id} · /api/search · /api/stats                   (detalhe, busca, relatório)
        ↓
    React + MapLibre GL (tiles vetoriais, 3D) sobre o mapa base OpenFreeMap
        ↓
          MAPA
```

## Dados usados

Números da carga em produção (carga nº 5, concluída em 16/11/2026, lidos de `CARGAS.CONTAGENS` e das tabelas):

| Fonte | O que fornece | Na produção |
| --- | --- | --- |
| Overture Maps, tema *buildings* (`data/raw/overture/`) | Polígono de cada edificação. O Overture agrega datasets de terceiros, e a carga grava em `FONTES` o primeiro dataset de cada polígono | 55.255 polígonos: Google Open Buildings 44.620, Microsoft ML Buildings 8.802, OpenStreetMap 1.833 (todos vindos de dentro do Overture) |
| `qg_810_endereco_Munic2924009.json` (CNEFE/IBGE, município 2924009) | Endereços e estabelecimentos | 61.965 pontos em 191 localidades |
| `osm_buildings_paulo_afonso.geojson` (opcional, gerado por `scripts/fetch_osm_buildings.py`) | Polígonos onde o Overture não tem | 0: o arquivo não estava presente na carga nº 5 |
| `municipio_boundary.geojson` (opcional) | Contorno para recortar as fontes no município | Ausente na carga nº 5, então não houve recorte |

`CARGAS.ARQUIVOS` da carga nº 5 registra só dois arquivos lidos: `overture-2026-08-19.0-building--38.236,-9.410,-38.212,-9.395.geojson` e o QG. Apesar do nome, que aponta para uma janela pequena, os 55.255 polígonos cobrem o retângulo de -38,35 a -38,05 de longitude e -9,55 a -9,30 de latitude (só 8.572 caem dentro da janela do nome). Sem o contorno, esse retângulo não foi recortado no limite do município.

A carga grava cada ponto do QG em `ENDERECOS` e cada polígono em `EDIFICACOES`. `ENDERECO_EDIFICACAO` liga cada endereço ao prédio que o contém ou que está a até ~15 m (ver [Modelo de dados](#modelo-de-dados)). Na produção há 53.284 vínculos (86,0% dos endereços): 8.909 `contido` e 44.375 `tolerancia`. 23.858 edificações têm ao menos um endereço. Os 8.681 endereços restantes ficam sem vínculo.

**Fluxo de carga com as duas fontes de polígonos:**

1. Os arquivos do Overture são unidos (sem duplicar IDs) e recortados no contorno do município, se `municipio_boundary.geojson` existir.
2. Cada endereço é associado a um polígono do Overture.
3. Os endereços que sobraram tentam um polígono do OSM, se o arquivo existir. Sem ele, o fallback só é desligado. Polígonos do OSM que intersectam algum do Overture são descartados antes.
4. O que ainda sobrar fica em `ENDERECOS`, sem vínculo com edificação.

**Regras da junção espacial endereço × edificação** (a mesma para as duas fontes, em `importacao/espacial.py`):

1. Se o ponto está **dentro** de um polígono, usa esse polígono (`METODO = 'contido'`, distância 0). Dentro de vários, vale o primeiro devolvido pelo índice espacial.
2. Se não, procura o polígono **mais próximo** a até **~15 m** (`POINT_TOLERANCE_DEG = 0.000135`; `METODO = 'tolerancia'`, com a distância em metros).
3. Endereço sem prédio fica em `ENDERECOS`, sem linha em `ENDERECO_EDIFICACAO`.

**Tipo de uso da edificação** (`importacao/classificacao.py` e `registros.py`):

1. Com endereços vinculados: o tipo mais frequente entre eles, pelo código de espécie do QG (`ORIGEM_TIPO = 'cnefe'`). `1`=residencial, `2`=hospedagem, `3`=agropecuário, `4`=institucional, `5`=serviço, `6`=comercial, `8`=religioso; `7` (em construção) vira `desconhecido`. `USO_MISTO = 1` quando os endereços têm tipos diferentes.
2. Sem endereços: o subtipo do Overture (ex.: `residential`, `commercial`, `religious`; `ORIGEM_TIPO = 'overture_subtype'`).
3. Depois, a classe do Overture, ou a tag `building` do OSM tratada como classe (ex.: `house`, `retail`, `church`; `overture_class`).
4. Por fim, `desconhecido` (`sem_dado`).

Na produção: 32.071 edificações `desconhecido`, 21.373 residenciais, 1.528 comerciais e 283 dos demais usos.

Cada polígono vira uma linha de `EDIFICACOES`, com o ID de origem em `EDIFICACAO_ORIGEM` (ID do Overture, ou `osm-<id>` para o fallback). Cada endereço do QG vira uma linha de `ENDERECOS`, e a combinação `COD_UNICO` + `COD_ESPECIE` é única.

### Dados brutos (não versionados)

A pasta `data/raw/` está no `.gitignore`, então **quem clona o repositório precisa obter os arquivos**:

| Arquivo | Caminho | Como obter |
| --- | --- | --- |
| Overture (janela e município) | `data/raw/overture/` | A documentar (origem e parâmetros do download) |
| CNEFE/QG | `data/raw/qg/qg_810_endereco_Munic2924009.json` | A documentar (download do IBGE) |
| Contorno do município | `data/raw/municipio_boundary.geojson` | A documentar (origem) |
| OSM (opcional) | `data/raw/osm/osm_buildings_paulo_afonso.geojson` | `scripts/fetch_osm_buildings.py` |

Os caminhos lidos pela carga ficam em `importacao/config.py` (`OVERTURE_FILES`, `OSM_BUILDINGS`, `MUNICIPIO_BOUNDARY` e `QG_ENDERECOS`). Se algum arquivo tiver outro nome ou estiver em outra pasta, ajuste lá. Os caminhos são relativos: rode a carga sempre a partir da raiz do repositório.

## Como rodar

Pré-requisitos: **Python 3.10 ou superior** (a API usa a sintaxe `str | None`), Node.js e o **Doppler CLI**. O Doppler injeta as credenciais do MySQL e o `JWT_SECRET`. O banco é um MySQL 8 remoto; não há banco local. Para importar, os arquivos de dados brutos devem estar em `data/raw/` (ver acima).

```bash
# 1) Ambiente Python (uma vez)
python3 -m venv .venv
./.venv/bin/pip install -r backend/requirements.txt

# 2) Instalar o app (uma vez)
cd frontend && npm install && cd ..

# 3) Tudo de uma vez: importa, promove para produção e sobe backend e frontend
bash scripts/run.sh
```

> **Atenção:** `scripts/run.sh` sempre roda a importação com `--promover`. Cada execução **substitui os dados de produção** pelos arquivos de `data/raw/`. Para só subir a API e o app, use o passo a passo abaixo sem a importação. O script também mistura caminhos do venv: chama `./.venv/Scripts/python` (Windows) na importação e `./.venv/bin/python` (Linux) no backend.

Passo a passo:

```bash
# (opcional, demora vários minutos) baixa a 2ª fonte de polígonos do OSM
./.venv/bin/python scripts/fetch_osm_buildings.py

doppler run -- ./.venv/bin/python importacao/import_data.py             # importa para o banco de rascunho
doppler run -- ./.venv/bin/python importacao/import_data.py --promover  # idem e, em seguida, copia para produção
doppler run -- ./.venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000 &
cd frontend && npm run dev -- --port 5173 &
```

No Windows, troque `./.venv/bin/` por `./.venv/Scripts/`.

A carga grava primeiro no banco de rascunho (`DB_NAME_STAGE`). Só com `--promover` os dados são copiados para produção (`DB_NAME`), numa única transação: se algo falhar, a produção fica como estava. Sem as variáveis `DB_NAME` e `DB_NAME_STAGE` definidas e diferentes entre si, a carga aborta.

Abra **http://127.0.0.1:5173/** e entre ou crie uma conta: o mapa só abre com login.

**Portas e serviços**

| Serviço | Endereço |
| --- | --- |
| Backend FastAPI | `http://127.0.0.1:8000` (docs interativas em `/docs`) |
| Frontend Vite | `http://127.0.0.1:5173` |
| MySQL | Remoto; `DB_HOST`/`DB_PORT` vêm do Doppler |

**Logs** (quando sobe pelo `run.sh`): `/tmp/atlas-uvicorn.log` (backend), `/tmp/atlas-vite.log` (frontend).

**Configuração** (variáveis de ambiente, injetadas pelo Doppler)

- Banco: `backend/config.py` lê `DB_HOST`, `DB_PORT` (padrão 3306), `DB_USER`, `DB_PASSWORD`, `DB_NAME` (produção, lido pela API), `DB_NAME_STAGE` (rascunho da carga) e `DB_SSL_CA` (caminho do CA; sem ele, conecta sem TLS).
- Auth: `JWT_SECRET` (obrigatório) e `JWT_EXPIRE_MINUTES` (padrão 480). O front manda `Authorization: Bearer` em toda rota protegida.
- Carga: `importacao/config.py` reexporta `DB_NAME`, `DB_NAME_STAGE` e `SRID` de `backend/config.py` e usa `connect` de `backend/db.py`; não guarda usuário nem senha. Os caminhos dos dados, a tolerância espacial e a lista de tabelas também ficam lá.
- CORS: `ALLOWED_ORIGINS` (lista separada por vírgula; padrão `http://localhost:5173,http://127.0.0.1:5173`).
- Frontend: `VITE_API_URL` define o endereço da API (padrão `http://127.0.0.1:8000`).

## Arquitetura

Arquitetura em **camadas**, com um módulo de carga em lote separado da aplicação web:

| Camada | Responsabilidade | Tecnologia |
| --- | --- | --- |
| Coleta | Baixar a 2ª fonte de polígonos (OSM) | Python, API Overpass |
| Carga (ETL) | Ler, cruzar, normalizar e gravar os dados | Python, Shapely (STRtree), PyMySQL |
| Persistência | Armazenar geometrias com índice espacial | MySQL (`GEOMETRY` + `SPATIAL INDEX`) |
| Backend | Gerar os tiles vetoriais e as grades do mapa; expor detalhe, busca e agregados em JSON/GeoJSON | FastAPI, Uvicorn, PyMySQL, Shapely 2 + NumPy, mapbox-vector-tile, Pydantic |
| Frontend | Renderizar o mapa em níveis de detalhe, buscar, filtrar, detalhar e gerar relatório | React 19, Vite, TypeScript, MapLibre GL 6 |
| Mapa base | Ruas, água e rótulos em volta dos prédios | OpenFreeMap (estilo `positron` no tema claro, o padrão, e `dark` no escuro; dados do OpenStreetMap), recolorido no cliente |
| Orquestração | Subir o ambiente local | Script Bash (`run.sh`) |
| Autenticação | Cadastro, login e proteção das rotas | bcrypt, PyJWT (HS256) |
| Testes | Validar filtros, contratos, endpoints, carga e a lógica do mapa | pytest, httpx, `node:test` |

**Componentes**

- **Coleta (`scripts/fetch_osm_buildings.py`)**: divide o município numa grade 6×6, consulta o Overpass célula a célula (com pausa de 8 s entre consultas), refaz em quadrantes menores o que falhar e grava um GeoJSON.
- **Carga (pacote `importacao/`)**: `importacao/import_data.py` só põe a raiz do repositório no `sys.path` e chama `importacao.cli.main`. Os módulos:
  - `fontes.py`: `load_buildings` (une os arquivos do Overture sem repetir IDs e recorta no município), `load_osm_buildings`, `load_qg_points`;
  - `espacial.py`: `polygon_of` (polígono válido) e `match_points` (junção espacial: contém → tolerância de ~15 m);
  - `predios.py`: `montar_predios` (Overture, depois OSM nos endereços restantes, descartando polígonos do OSM que intersectam o Overture);
  - `classificacao.py`: `classify` e `best_type` (cascata de classificação do tipo de uso);
  - `registros.py`: converte o resultado em linhas para `INSERT`, sem acessar o banco;
  - `banco.py`: `transacao`, com commit ao sair e rollback em qualquer erro;
  - `stage.py`: `gravar_stage` registra a carga em `CARGAS`, recarrega o banco de rascunho do zero (`TRUNCATE` + `INSERT` em lotes de 500 linhas), calcula `AGG_BAIRRO_TIPO` no banco e fecha a carga com as contagens;
  - `producao.py`: `promover` confere que o rascunho tem prédios e uma carga concluída, apaga as tabelas de produção, copia as do rascunho (só colunas não geradas) e acrescenta a linha de `CARGAS`, tudo numa transação;
  - `cli.py`: argumento `--promover` e validação de `DB_NAME` / `DB_NAME_STAGE`.
- **Backend**:
  - `main.py`: rotas, GZip e CORS; versão do mapa (`/api/map/meta`), grades (`/api/map/overview`) e geração dos tiles vetoriais (`/api/tiles`), com pré-aquecimento em segundo plano;
  - `overview.py`: grade de densidade da visão afastada (contagem por tipo e uso predominante por célula);
  - `tile_cache.py`: cache em memória dos tiles já comprimidos, com limite de tempo, quantidade e bytes;
  - `db.py`: conexões reaproveitadas (até 8 ociosas), validação do `bbox`, montagem do `WHERE`, consultas (tiles, centroides via `PONTO_ROTULO`, busca, endereços do prédio, versão dos dados), agregados (lidos de `AGG_BAIRRO_TIPO` quando não há `bbox` nem `fonte`) e conversão linha → Feature;
  - `auth.py`: hash bcrypt da senha, cadastro e login na tabela `USUARIOS`, emissão e validação do JWT (`get_current_user`, sem ida ao banco);
  - `schemas.py`: contratos Pydantic (feature leve, completa, estatísticas, cadastro, login, usuário público e token);
  - `config.py`: credenciais e nomes dos bancos lidos do ambiente, `SRID = 4674` e configuração do JWT.
- **Frontend**:
  - `App.tsx`: revalida a sessão em `/api/auth/eu` e mostra a tela de login sem ela; cria o mapa, busca a versão em `/api/map/meta`, liga as camadas de dados, cuida da seleção (com `?predio=` na URL), do tema, da legenda pela área visível, dos atalhos e dos avisos; repete pedidos que voltam 502, 503 ou 504 (até 4 novas tentativas, com espera de 1 s, 2 s, 4 s e 8 s);
  - `mapLayers.ts`: estilo do mapa base, fontes e camadas do MapLibre (grades, pontos, polígonos, 3D e seleção) e aplicação dos filtros em todas as escalas;
  - `mapTiles.ts`: os níveis de detalhe e as transições entre eles, URLs versionadas, expressões de cor e contagem das grades e contagem da legenda (testado em `tests/mapTiles.test.mjs`);
  - `components/`: `AuthBox` (tela de login/cadastro `AuthScreen` e conta do usuário), `SearchBox` (busca), `LayersPanel` (contagem e filtros), `BuildingCard` (cartão do prédio), `MapControls` (controles do mapa) e `Icon`;
  - `session.ts`: guarda o token e o usuário no `localStorage` e monta o cabeçalho `Authorization`;
  - `Report.tsx`: relatório em janela, com filtros por uso e bairro, totais de `/api/stats` e exportação para PDF (carregado sob demanda);
  - `constants.ts`: ordem, rótulos e cores dos tipos de uso (uma paleta por tema) e altura dos prédios, fonte única para mapa, legenda, cartão e relatório;
  - `format.ts`: texto do CNEFE (caixa alta) em caixa de título, números e áreas no formato pt-BR;
  - `main.tsx`: ponto de entrada; configura explicitamente o *worker* do MapLibre, que o Vite não empacotava (o mapa nascia em branco).

**Divisão de papéis**

| Parte | Papel |
| --- | --- |
| React | Estado e interface (painel, busca, cartão, controles, relatório) |
| MapLibre GL | Mapa base vetorial, tiles e grades dos prédios, extrusão 3D, clique, câmera e navegação |
| Backend | Recorta, simplifica e codifica os prédios em tiles MVT; calcula as grades; serve detalhe, busca e agregados |

### Mapa: níveis de detalhe

A cidade inteira não é baixada de uma vez. O mapa troca de representação conforme o zoom, e cada escala vem de uma rota própria:

| Zoom | O que aparece | Origem |
| --- | --- | --- |
| Abaixo de 11 | Grade de densidade de ~175 m | `/api/map/overview?level=0` |
| 11 a 12 | Grade de densidade de ~88 m | `/api/map/overview?level=1` |
| 12 a 14 | Prédios pequenos como pontos (um disco com a área real do prédio); os que têm pelo menos ~3 px de largura continuam polígonos | `/api/tiles`, camadas `dots` e `buildings` |
| 14 em diante | Todos os prédios como polígonos, em 3D | `/api/tiles`, camada `buildings` (acima do 16 o MapLibre amplia o tile 16) |

- **Grades**: cada célula traz a contagem por tipo, separando prédios (`b_<tipo>`) e endereços sem prédio (`p_<tipo>`). A cor é a do uso predominante entre os tipos visíveis (`desconhecido` só pinta quando nenhum uso conhecido aparece) e a opacidade cresce com a quantidade. Clicar numa célula aproxima dois níveis de zoom.
- **Tiles**: o servidor busca os footprints do tile pelo índice espacial, desenha cada footprint uma vez (endereços do mesmo prédio compartilham a geometria), projeta, recorta e simplifica de forma vetorizada (Shapely/GEOS) e codifica em MVT com GZip. Cada ponto vai só no tile que contém o centro do prédio. A geração roda num pool de *threads* e é interrompida se o navegador desistir do tile.
- **Transições**: na troca de nível, a camada nova chega à opacidade total antes de a anterior começar a sair; os prédios em 3D crescem do chão entre os zooms 14 e 15.
- **Legenda**: conta o que está na tela, na camada que domina aquele zoom (células, pontos ou polígonos), sem contar duas vezes um prédio partido entre tiles.
- **URLs versionadas**: `/api/map/meta` devolve a versão (`<UNIX_TIMESTAMP da última CARGAS.CONCLUIDA_EM>-<MAP_FORMAT>`, relida no máximo a cada 5 s), a área com prédios e o número de níveis. A versão entra como `?v=` nas URLs dos tiles e das grades, que então saem com `Cache-Control: immutable` (1 dia). Cada promoção acrescenta uma linha em `CARGAS` e muda a versão; `MAP_FORMAT` (em `main.py`, hoje 2) é incrementado quando muda o conteúdo dos tiles. A área com prédios limita o pedido de tiles e a navegação (com 25% de margem).
- **Pré-aquecimento**: a primeira chamada a `/api/map/meta` de cada versão dispara, em segundo plano, a geração dos tiles dos zooms 12 a 14 que têm prédios. Eles ficam no cache em memória (até 128 MB / 4.096 tiles, 24 h), então a primeira aproximação já não espera a geração.

### Interface

Visual em "vidro líquido", à maneira do Liquid Glass da Apple: painéis translúcidos com desfoque e brilho na borda sobre o mapa, com as cores de sistema da Apple para os tipos de uso. Há tema claro (padrão) e escuro, cada um com mapa base e paleta próprios. O botão de tema fica no painel, nos controles e na tela de login; a escolha fica salva no navegador, e `?tema=claro` ou `?tema=escuro` na URL força um tema. Com `prefers-reduced-transparency` os painéis ficam opacos, e `prefers-reduced-motion` desliga as animações.

- **Login**: sem sessão válida, o app abre numa tela de entrar ou criar conta. A sessão fica no `localStorage` e é revalidada em `/api/auth/eu` a cada abertura; o painel mostra quem entrou e o botão Sair.

- **Painel lateral** (no celular, até 720 px, vira uma folha inferior com alça, que se expande ao buscar ou selecionar).
- **Busca** (`/api/search`): endereço, estabelecimento ou bairro, ignorando acento e caixa; navegável pelo teclado e aberta com a tecla `/`. Escolher um prédio leva o mapa até ele e o seleciona; escolher um bairro centraliza o bairro.
- **Filtros e legenda**: total de edificações na tela e contagem por uso. Um clique mostra ou esconde um uso, clique duplo deixa só ele, e esconder todos volta a mostrar todos. Os filtros valem para grades, pontos e polígonos. O painel ainda tem a opção "Endereços sem prédio", mas ela não tem efeito com os dados atuais (ver [Limitações conhecidas](#limitações-conhecidas)).
- **Cartão do prédio**: uso, nome do estabelecimento ou endereço, bairro, área, pavimentos e altura (marcada como estimada quando não há pavimentos); ações para centralizar, copiar o endereço e abrir no OpenStreetMap; a lista **"Também neste prédio"** com todos os endereços que dividem o footprint (clicáveis); a fonte do footprint e o ID copiável.
- **Controles**: aproximar e afastar, bússola (volta ao norte), vista inclinada ou de cima, todos os prédios em 3D ou só o selecionado, cidade inteira, minha localização (geolocalização do navegador) e relatório; escala métrica no canto.
- **URL compartilhável**: a câmera fica no endereço como `#mapa=zoom/lat/lng/rumo/inclinação`, e o prédio selecionado como `?predio=<id>`. Um link só com `?predio=` leva o mapa até o prédio.
- **Avisos**: pílula "Carregando prédios…" enquanto chegam tiles, e avisos curtos para servidor fora do ar, falha ao carregar ou localização indisponível. `Esc` fecha o relatório ou a seleção.

**Relatório**: janela sobre o mapa com filtros por uso e por bairro (com busca; nomes de bairro que só diferem por um número no fim são agrupados), total de edificações e barras por uso e por bairro, tudo calculado no banco por `/api/stats`. Sem filtro, ou só com uso e bairro, a rota lê o resumo `AGG_BAIRRO_TIPO`. **Exportar PDF** usa a impressão do navegador, com regras `@media print` que incluem os filtros aplicados.

## API

| Método e rota | Descrição | Respostas |
| --- | --- | --- |
| `GET /` | Verificação de saúde (`{"status": "ok", "service": "atlas-urbano-api"}`) | 200 |
| `GET /api/buildings` | Edificações como `FeatureCollection` GeoJSON, com filtros e paginação opcionais (tabela abaixo). Sem parâmetros, devolve tudo de uma vez | 200, 422 |
| `GET /api/buildings/{building_id}` | Uma edificação (campos completos) como `Feature` GeoJSON, com `enderecos`: todos os endereços que dividem o mesmo footprint | 200, 404 |
| `GET /api/stats` | Agregados (`total`, `by_tipo`, `by_bairro`, `area_total_m2`, `area_media_m2`) com os mesmos filtros | 200, 422 |
| `GET /api/search?q=` | Busca para a barra do mapa: prédios (endereço, estabelecimento) e bairros, com um ponto para centralizar. Ignora acento e caixa | 200, 422 |
| `POST /api/auth/cadastro` | Cadastro: nome, e-mail e senha; grava hash bcrypt na tabela `USUARIOS` e já devolve o token Bearer | 201, 409, 422 |
| `POST /api/auth/login` | Login: confere e-mail + senha e devolve o token Bearer (JWT HS256, expira em `JWT_EXPIRE_MINUTES`, padrão 8 h) | 200, 401, 422 |
| `GET /api/auth/eu` | Dono do token (o front usa para revalidar a sessão salva) | 200, 401 |
| `GET /api/map/meta` | Versão dos dados (entra nas URLs do mapa), a área com prédios e o número de níveis da grade; dispara o pré-aquecimento dos tiles | 200 |
| `GET /api/map/overview?level=` | Grade de densidade da visão afastada (GeoJSON); `level=0` ~175 m, `level=1` ~88 m | 200, 422 |
| `GET /api/tiles/{z}/{x}/{y}.pbf?v=` | Tiles vetoriais (MVT) do mapa: pontos dos prédios pequenos até o zoom 14 (camada `dots`) e polígonos (camada `buildings`): os grandes em qualquer zoom, todos a partir do 14. Zoom de 0 a 20 | 200, 404, 499 (pedido abandonado) |

Toda rota `/api` (exceto `/api/auth/cadastro` e `/api/auth/login`) exige `Authorization: Bearer <token>` e devolve 401 sem token válido; `GET /` é público. A validação do token é só de assinatura e expiração, sem ir ao banco; só `/api/auth/eu` confere se o usuário ainda existe e está ativo. O front abre numa tela de login sem saída e revalida a sessão em `/api/auth/eu` a cada abertura.

**Parâmetros de `GET /api/buildings`** (`bbox`, `bairro`, `tipo` e `fonte` também valem para `/api/stats`):

| Parâmetro | Descrição |
| --- | --- |
| `bbox` | `minLng,minLat,maxLng,maxLat`; filtra por retângulo usando o índice espacial (`MBRIntersects`) |
| `bairro` | Pode repetir para vários bairros; `Não informado` pega os prédios sem bairro |
| `tipo`, `fonte` | Filtros de igualdade |
| `light` | `true` devolve só `id`, `tipo`, `fonte`, `num_pavimentos` e `geometry_key`, suficiente para desenhar o mapa |
| `limit` | De 1 a 20.000 |
| `offset` | A partir de 0; a ordem é estável por `id` |
| `after_id` | Cursor por `id` (alternativa ao `offset`, rápida em páginas altas); com ele, `offset` é ignorado |

Respostas são comprimidas com GZip (acima de 1.000 bytes). Um `bbox` malformado, `limit` fora da faixa ou `offset` negativo devolvem 422.

**Propriedades de cada Feature**

| Campo | Tipo | Descrição |
| --- | --- | --- |
| `id` | string | `EDIFICACOES.ID` |
| `geometry_key` | string | Igual ao `id` (cada linha de `EDIFICACOES` já é um footprint único); o mapa usa para reconhecer o prédio |
| `area_m2` | number | `EDIFICACOES.AREA_M2`: `ST_AREA` do polígono em SRID 4674, calculada pelo MySQL, em m² |
| `tipo` | string | `residencial`, `comercial`, `servico`, `religioso`, `institucional`, `hospedagem`, `agropecuario` ou `desconhecido` |
| `endereco` | string \| null | Logradouro e número (CNEFE) do primeiro endereço vinculado (menor ID) que tenha o campo |
| `bairro` | string \| null | `BAIRROS.NOME` (localidade do CNEFE mais frequente entre os endereços do prédio) |
| `estabelecimento` | string \| null | Descrição do estabelecimento (CNEFE), pela mesma regra de `endereco` |
| `num_pavimentos` | number \| null | Pavimentos, quando o Overture informa (143 prédios na produção) |
| `fonte` | string | `FONTES.NOME`: dataset de origem do polígono (`Google Open Buildings`, `Microsoft ML Buildings` ou `OpenStreetMap`) |

No modo `light`, a feature carrega apenas `id`, `tipo`, `fonte`, `num_pavimentos` e `geometry_key`. O detalhe (`GET /api/buildings/{id}`) acrescenta `enderecos`: até 100 itens `{id, endereco, estabelecimento, tipo}`, ordenados por endereço. A busca devolve `{buildings: [{id, endereco, bairro, estabelecimento, tipo, lng, lat}], bairros: [{bairro, total, lng, lat}]}`, com até 4 bairros.

## Modelo de dados

Esta seção segue o diagrama [`docs/modelo-dados.puml`](docs/modelo-dados.puml) (PlantUML), conferido contra o MySQL 8.4 de produção (`SHOW CREATE TABLE`). O script de criação das tabelas não está no repositório. São dois bancos com as mesmas tabelas, ambos em `utf8mb4` (`utf8mb4_0900_ai_ci`):

| Banco | Papel |
| --- | --- |
| `ATLAS_STAGE` (rascunho) | Recebe a carga: importação dos arquivos e cruzamento espacial de todos os registros. É recarregado do zero a cada carga |
| `ATLAS` (produção) | O que a API lê para o mapa. Só muda quando a carga é promovida (`--promover`) |

A separação existe porque atualizar direto o banco que o mapa consulta deixa o mapa lento ou com áreas vazias durante a importação. Assim, o trabalho pesado fica no rascunho e a produção recebe o resultado pronto. Os nomes `ATLAS` e `ATLAS_STAGE` são os do script; a carga usa os valores de `DB_NAME` e `DB_NAME_STAGE`.

As tabelas de `FONTES` a `AGG_BAIRRO_TIPO`, mais `CARGAS`, precisam existir nos dois bancos: a carga grava no rascunho e a promoção copia cada uma para a produção. `USUARIOS` (cadastro e login da API) também existe nos dois, criada à mão; a carga e a promoção não a tocam.

```mermaid
erDiagram
    FONTES ||--o{ EDIFICACOES : "origem do poligono"
    BAIRROS |o--o{ EDIFICACOES : "bairro"
    BAIRROS ||--o{ LOCALIDADES : "contem"
    LOCALIDADES ||--o{ ENDERECOS : "contem"
    EDIFICACOES ||--|| EDIFICACAO_ORIGEM : "ids de origem"
    EDIFICACOES ||--o{ ENDERECO_EDIFICACAO : "recebe"
    ENDERECOS ||--o| ENDERECO_EDIFICACAO : "vinculado a"
```

`AGG_BAIRRO_TIPO`, `CARGAS` e `USUARIOS` não têm chave estrangeira.

### Tabelas

**`FONTES`**: dataset de origem do polígono.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| `ID` | `TINYINT UNSIGNED` | Chave primária, autoincremento |
| `NOME` | `VARCHAR(48)` | Único |
| `LICENCA` | `VARCHAR(24)` | Licença do dataset |

**`BAIRROS`**: bairro = `DSC_LOCALIDADE` do CNEFE (1:1) até haver malha oficial de bairros.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| `ID` | `SMALLINT UNSIGNED` | Chave primária, autoincremento |
| `NOME` | `VARCHAR(40)` | Único |

**`LOCALIDADES`**

| Coluna | Tipo | Observação |
| --- | --- | --- |
| `ID` | `SMALLINT UNSIGNED` | Chave primária, autoincremento |
| `NOME` | `VARCHAR(40)` | Único |
| `BAIRRO_ID` | `SMALLINT UNSIGNED` | Obrigatório; referencia `BAIRROS`. A carga grava o mesmo valor de `ID` |

**`EDIFICACOES`**: uma linha por polígono de edificação.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| `ID` | `INT UNSIGNED` | Chave primária, autoincremento |
| `FONTE_ID` | `TINYINT UNSIGNED` | Obrigatório; referencia `FONTES` |
| `BAIRRO_ID` | `SMALLINT UNSIGNED` | Opcional; referencia `BAIRROS` |
| `TIPO_USO` | `ENUM` | `residencial`, `comercial`, `servico`, `religioso`, `institucional`, `hospedagem`, `agropecuario`, `desconhecido` (padrão) |
| `ORIGEM_TIPO` | `ENUM` | `cnefe`, `overture_subtype`, `overture_class`, `sem_dado` (padrão) |
| `USO_MISTO` | `BOOLEAN` | 1 se os endereços do prédio têm tipos diferentes |
| `N_ENDERECOS` | `SMALLINT UNSIGNED` | Padrão 0 |
| `NUM_PAVIMENTOS` | `TINYINT UNSIGNED` | Opcional |
| `CONFIANCA_FONTE` | `DECIMAL(4,3)` | Opcional; entre 0 e 1 (`CHECK`) |
| `CONCORDANCIA_FONTES` | `ENUM` | Opcional: `concordam`, `divergem`, `so_uma_fonte`. Não preenchida pela carga |
| `NIVEL_VERIFICACAO` | `ENUM` | `automatico` (padrão) → `conferido_tela` → `conferido_campo`. A carga não grava |
| `PRIORIDADE_CAMPO` | `TINYINT UNSIGNED` | Opcional. Não preenchida pela carga |
| `GEOM` | `GEOMETRY`, SRID 4674 | Obrigatório; só `POLYGON` ou `MULTIPOLYGON` (`CHECK`); índice espacial |
| `PONTO_ROTULO` | `POINT`, SRID 4674 | Obrigatório; índice espacial |
| `AREA_M2` | `DECIMAL(9,2)` | Coluna gerada e armazenada: `ROUND(ST_AREA(GEOM), 2)` |

**`EDIFICACAO_ORIGEM`**: de onde veio cada polígono.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| `EDIFICACAO_ID` | `INT UNSIGNED` | Chave primária; referencia `EDIFICACOES` (`ON DELETE CASCADE`) |
| `ID_ORIGEM` | `VARCHAR(64)` (`ASCII_BIN`) | ID original no Overture ou `osm-<id>`; único |
| `FONTES` | `JSON` | Obrigatório |
| `ATRIBUTOS` | `JSON` | Opcional |

**`ENDERECOS`**: uma linha por ponto do CNEFE.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| `ID` | `INT UNSIGNED` | Chave primária, autoincremento |
| `COD_UNICO` | `INT UNSIGNED` | Junto com `COD_ESPECIE`, forma a chave natural (única) |
| `COD_ESPECIE` | `TINYINT UNSIGNED` | De 1 a 8 (`CHECK`) |
| `COD_TIPO_ESPECI` | `SMALLINT UNSIGNED` | Opcional |
| `TIPO_USO` | `ENUM` (virtual) | Calculado de `COD_ESPECIE`: 1 residencial, 2 hospedagem, 3 agropecuário, 4 institucional, 5 serviço, 6 comercial, 7 desconhecido, 8 religioso |
| `COD_SETOR` | `CHAR(16)` (`ASCII`) | Obrigatório; com índice |
| `NUM_QUADRA`, `NUM_FACE` | `SMALLINT UNSIGNED` | Opcionais |
| `CEP` | `CHAR(8)` (`ASCII`) | Opcional |
| `LOCALIDADE_ID` | `SMALLINT UNSIGNED` | Obrigatório; referencia `LOCALIDADES` |
| `LOGRADOURO_NUM` | `VARCHAR(80)` | Obrigatório |
| `COMPLEMENTO` | `VARCHAR(60)` | Opcional |
| `ESTABELECIMENTO` | `VARCHAR(80)` | Opcional |
| `NV_GEO_COORD` | `TINYINT UNSIGNED` | Obrigatório |
| `PT` | `POINT`, SRID 4674 | Obrigatório; índice espacial |

Também há um índice `FULLTEXT` composto (`FT_ENDERECO`) em `LOGRADOURO_NUM` + `ESTABELECIMENTO`. A busca da API usa `LIKE` e não aproveita esse índice.

**`ENDERECO_EDIFICACAO`**: vínculo espacial entre endereço e edificação.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| `ENDERECO_ID` | `INT UNSIGNED` | Chave primária; referencia `ENDERECOS` (`ON DELETE CASCADE`) |
| `EDIFICACAO_ID` | `INT UNSIGNED` | Referencia `EDIFICACOES` (`ON DELETE CASCADE`); com índice |
| `METODO` | `ENUM` | `contido` ou `tolerancia` |
| `DISTANCIA_M` | `DECIMAL(5,2)` | Padrão 0 |

**`AGG_BAIRRO_TIPO`**: resumo por bairro e tipo, calculado no banco ao fim da carga (359 linhas na produção). Prédios sem bairro entram como `Não informado`. `/api/stats` lê esta tabela quando não há filtro de `bbox` nem de `fonte`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| `BAIRRO_NOME` | `VARCHAR(40)` | Chave primária (junto com `TIPO_USO`) |
| `TIPO_USO` | `ENUM` | Mesmos valores de `EDIFICACOES.TIPO_USO` |
| `N_EDIFICACOES`, `N_ENDERECOS` | `INT UNSIGNED` | Contagens |
| `AREA_SOMA_M2` | `DECIMAL(12,2)` | Soma das áreas |

**`CARGAS`**: histórico das cargas.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| `ID` | `SMALLINT UNSIGNED` | Chave primária, autoincremento |
| `INICIADA_EM` | `DATETIME` | Padrão: agora |
| `CONCLUIDA_EM` | `DATETIME` | Nulo enquanto a carga não termina; a promoção só aceita rascunho com carga concluída |
| `PARAMETROS`, `ARQUIVOS` | `JSON` | Obrigatórios: parâmetros usados (`municipio`, `srid`, `point_tolerance_deg`) e arquivos de entrada que existiam na carga |
| `CONTAGENS` | `JSON` | Opcional: linhas por tabela e `EDIFICACOES_DESCONHECIDO` |

**`USUARIOS`**: cadastro e login da API.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| `ID` | `INT UNSIGNED` | Chave primária, autoincremento |
| `NOME` | `VARCHAR(100)` | Obrigatório |
| `EMAIL` | `VARCHAR(100)` | Obrigatório; único |
| `SENHA` | `VARCHAR(255)` | Obrigatório; hash bcrypt (a senha em si nunca é gravada) |
| `ATIVO` | `BOOLEAN` | Padrão verdadeiro |
| `CRIADO_EM` | `DATETIME` | Padrão: agora |

### Regras do modelo

- **Uma edificação para N endereços**: `ENDERECO_EDIFICACAO` tem `ENDERECO_ID` como chave primária, então cada endereço liga a no máximo uma edificação, e uma edificação pode ter vários endereços (`N_ENDERECOS`, `USO_MISTO`). Endereço sem edificação não tem linha nessa tabela.
- **Geometrias em SRID 4674** (SIRGAS 2000): o banco rejeita geometria em outro SRID nas colunas `GEOM`, `PONTO_ROTULO` e `PT`. A área (`AREA_M2`) é calculada pelo próprio banco.
- **Tipo de uso**: em `ENDERECOS` é uma coluna gerada a partir de `COD_ESPECIE`; em `EDIFICACOES` vem da carga (o tipo mais frequente entre os endereços do prédio e, sem endereços, o do Overture/OSM).
- **IDs definidos pela carga**: nas tabelas de dados, o rascunho recebe `ID` = posição + 1, e a promoção copia esses IDs. A exceção é `CARGAS`, cujo `ID` é autoincremento em cada banco. `LOCALIDADES` e `BAIRROS` têm a mesma lista e os mesmos IDs.
- **Ponto de rótulo**: `PONTO_ROTULO` é o `representative_point` do polígono (Shapely), gravado na carga; a busca e as grades usam ele em vez de calcular o centroide no banco.
- **Índices espaciais** em `EDIFICACOES.GEOM`, `EDIFICACOES.PONTO_ROTULO` e `ENDERECOS.PT`.

## Testes

Duas suítes Python e uma do frontend:

| Suíte | O que cobre |
| --- | --- |
| `backend/tests/test_api.py`: unitários | `parse_bbox` (formato, limites do planeta, mínimo < máximo), `build_where` (filtros combinados e uso do índice espacial), conversores linha → Feature, busca (cada palavra em algum campo, escape de curingas) e consultas que usam `PONTO_ROTULO` |
| `backend/tests/test_api.py`: contrato | As features e estatísticas passam na validação Pydantic de `schemas.py` |
| `backend/tests/test_api.py`: endpoints | Com o banco simulado (`monkeypatch`): os filtros chegam à camada de dados, `bbox` inválido devolve 422, id inexistente devolve 404, e `/api/stats` lê `AGG_BAIRRO_TIPO` sem `bbox` nem `fonte` |
| `backend/tests/test_api.py`: tiles e grades | Eixo Y, recorte na borda, cache (tempo, bytes, quantidade, versão), cancelamento, no máximo dois tiles gerados por vez, pontos e polígonos por zoom, grades e pré-aquecimento |
| `backend/tests/test_api.py`: auth | Hash da senha, limites dos schemas, cadastro (201/409), login (200/401), JWT expirado ou de outro usuário |
| `backend/tests/test_api.py`: integração | Contra o MySQL real (`DB_NAME`); **pulados automaticamente** se o banco não responder |
| `importacao/test/` | Classificação (`classify`, `best_type`), junção espacial, leitura e recorte, montagem dos prédios e dos registros, gravação do rascunho, promoção e a CLI. Usam arquivos temporários e um banco simulado (`importacao/conftest.py`), sem MySQL |

```bash
./.venv/bin/pip install pytest httpx      # dependências de desenvolvimento
doppler run -- ./.venv/bin/python -m pytest backend/tests importacao -q -rs   # da raiz; -rs mostra os pulados
```

Sem `doppler run`, os testes de integração são pulados (`MySQL fora do ar`). O teste de integração de cadastro grava um usuário `teste-<hex>@x.com` em `USUARIOS` do banco de produção e não o apaga.

No frontend, `frontend/tests/` cobre com o `node:test` a lógica sem navegador: níveis de detalhe, URLs versionadas, expressões e contagens do mapa (`mapTiles`), altura dos prédios (`constants`) e formatação de texto e área (`format`).

```bash
cd frontend && npm test
```

## Plano original e implementação

Os documentos em `docs/` (`CONCEPCAO.md`, `CONTEXT.md`, `PLANO-FASES.md`, `FONTES.md`, `RECEITAS.md`, `DOCUMENTACAO DO PROJETO.md` e `atlas-urbano-paulo-afonso.html`) descrevem o plano do semestre, pensado para QGIS. O código seguiu outro caminho em vários pontos. Esta tabela é a referência; os documentos de plano apontam para cá.

| Tema | Plano (`docs/`) | Implementado (código) |
| --- | --- | --- |
| Ferramentas | QGIS + GeoPackage (`atlas_pa.gpkg`), mapa exportado pelo qgis2web | Carga em Python (Shapely), MySQL 8 com índices espaciais, API FastAPI e app React + MapLibre GL |
| Edificações | Overture × Google Open Buildings v3, comparados (R21) para escolher a primária | Só o Overture, que já agrega Google Open Buildings, Microsoft ML Buildings e OpenStreetMap; fallback opcional do OSM (Overpass). As fontes não são comparadas |
| Recorte territorial | Setores censitários e malha de bairros do IBGE | Bairro = `DSC_LOCALIDADE` do CNEFE (191 localidades); sem malha de setores nem de bairros |
| Limpeza | Remover polígonos com menos de 10 m² | Só corrige polígonos inválidos (`buffer(0)`) e descarta o que não for `(MULTI)POLYGON`; não há área mínima |
| Área e distância | Medir em EPSG:31984 (UTM 24S) | Área pelo `ST_AREA` do MySQL sobre SRID 4674 (em m²); distância da junção em graus × 111.320 m |
| Junção endereço × edificação | Endereço mais próximo, raio documentado | Contido → mais próximo a até ~15 m (`importacao/espacial.py`) |
| Confiança e conferência | `confianca_fonte`, `concordancia_fontes`, `nivel_verificacao`, `prioridade_campo` e `fila_conferencia.csv` | As quatro colunas existem; só `CONFIANCA_FONTE` é preenchida (vem do Overture). Sem fila de conferência |
| Estatísticas | Tabela mestra em CSV, com mediana e densidade | `/api/stats` (total, por uso, por bairro, área total e média) e relatório em PDF pelo navegador |
| Mapa | `mapa/index.html` offline, basemap Esri World Imagery | App web com login, tiles vetoriais servidos pela API e mapa base OpenFreeMap (online) |

## Requisitos e estado de implementação

A coluna **Estado** é uma avaliação do código atual (MVP) contra a documentação inicial.

### Requisitos funcionais

| ID | Requisito | Estado | Observação |
| --- | --- | --- | --- |
| RF01 | Baixar endereços (CNEFE) por município a partir do IBGE | Parcial | O arquivo é fornecido manualmente em `data/raw/qg/`; não há download automatizado |
| RF02 | Baixar malhas territoriais oficiais (setores e bairros) | Planejado | O bairro hoje vem do campo de localidade do CNEFE; o contorno do município é um arquivo manual |
| RF03 | Edificações de duas fontes independentes (Overture e Google Open Buildings) | Parcial | O Overture já traz Google Open Buildings (44.620 polígonos), Microsoft (8.802) e OSM (1.833), mas como uma base só; o fallback do OSM existe no código e não entrou na carga atual; as fontes não são comparadas entre si |
| RF04 | Classificar cada endereço por espécie | Implementado | Mapeamento `ESPECIE_TO_TIPO` |
| RF05 | Associar cada endereço à edificação mais próxima, com raio documentado | Implementado | Contém → tolerância de ~15 m → mais próximo |
| RF06 | Campos de confiança (`confianca_fonte`, `concordancia_fontes`, `nivel_verificacao`, `prioridade_campo`) | Parcial | As quatro colunas existem em `EDIFICACOES`, mas a carga grava só `CONFIANCA_FONTE` (vinda do Overture; 53.421 de 55.255 prédios); `NIVEL_VERIFICACAO` fica no padrão `automatico` e as outras duas ficam nulas, pois exigem comparar as fontes de polígono entre si |
| RF07 | Gerar e priorizar a fila de conferência de campo (`fila_conferencia.csv`) | Planejado | |
| RF08 | Tabela mestra de estatísticas por recorte territorial | Parcial | `/api/stats` agrega total, por tipo, por bairro, área total e média, e o relatório já usa a rota. Faltam mediana, densidade, endereços por edificação e % em construção |
| RF09 | Mapa interativo offline, com simbologia por densidade, faixa de área e endereços clusterizados | Parcial | Mapa interativo com cor por tipo, 3D e grade de densidade na visão afastada (~175 m e ~88 m); o mapa base vem do OpenFreeMap (online) e não há simbologia por faixa de área nem clusterização dos endereços |
| RF10 | Usuário externo (não técnico) consulta o mapa e as estatísticas publicados | Parcial | O banco de produção é um MySQL remoto; o app exige cadastro e login para abrir o mapa |

### Requisitos não funcionais

| ID | Requisito | Categoria | Estado | Observação |
| --- | --- | --- | --- | --- |
| RNF01 | Custo total R$ 0,00 | Econômico | Atendido | Apenas dados e ferramentas abertos; mapa base do OpenFreeMap, gratuito e sem chave de API |
| RNF02 | Reprodutibilidade a partir do pacote e das receitas | Manutenibilidade | Parcial | Há scripts, `requirements.txt` e testes, mas os dados brutos são manuais, a origem de parte deles não está documentada, o script de criação das tabelas não está no repositório e as dependências não têm versão fixada |
| RNF03 | Cobertura de 100% do perímetro urbano processado | Completude | Parcial | 55.255 polígonos do Overture no retângulo do município, sem recorte no contorno (arquivo ausente) e sem o fallback do OSM; 8.681 endereços (14,0%) ficaram sem prédio |
| RNF04 | Taxa de associação endereço–edificação ≥ 85% (piloto: 93%) | Qualidade de dados | Atendido, no limite | 86,0% dos endereços ligados a um prédio (53.284 de 61.965): só 8.909 caem dentro do polígono, e 44.375 entram pela tolerância de ~15 m |
| RNF05 | Nenhum dado pessoal armazenado ou publicado | Privacidade | A verificar | Guarda-se endereço e estabelecimento; conferir se `estabelecimento` não expõe dados pessoais |
| RNF06 | Apenas fontes com licença compatível (vedados Google Maps/Street View, DNE dos Correios, Mapillary) | Legal | Atendido | Fontes em uso: Overture (com Google Open Buildings, Microsoft e OSM dentro dele), IBGE e, via OpenFreeMap, o OpenStreetMap no mapa base. O OSM é ODbL (exige atribuição, exibida no canto do mapa, e tem regras para bases derivadas); revisar antes de publicar (RF10) |
| RNF07 | Toda estatística publicada carrega fonte, método e limitação | Confiabilidade | Parcial | O cartão do prédio mostra a fonte do footprint; o relatório ainda não exibe método e limitação |

## Casos de uso

Atores: **Cliente** (consulta mapa e relatórios) e **Equipe Mantenedora** (carga, processamento e fila de conferência).

| Caso de uso | Ator | Estado |
| --- | --- | --- |
| Entrar ou criar conta | Cliente | Implementado (JWT; o mapa só abre com login) |
| Visualizar edificações no mapa | Cliente | Implementado (tiles vetoriais em níveis de detalhe, 3D) |
| Buscar endereço, estabelecimento ou bairro | Cliente | Implementado (barra de busca do mapa) |
| Filtrar por tipo de uso | Cliente | Implementado (no mapa e no relatório) |
| Filtrar por bairro | Cliente | Implementado (no relatório) |
| Consultar dados agregados por bairro/setor | Cliente | Parcial (bairro sim; setor não) |
| Emitir relatório estatístico | Cliente | Implementado (exporta PDF pelo navegador) |
| Carregar a base de edificações e endereços | Equipe Mantenedora | Implementado (`importacao/import_data.py` e o pacote `importacao/`, mais `fetch_osm_buildings.py` para a 2ª fonte) |
| Cruzar endereços × telhados | Equipe Mantenedora | Implementado (`montar_predios` e `match_points`, no pacote `importacao/`) |
| Gerar fila de conferência de campo | Equipe Mantenedora | Planejado |

## Decisões de engenharia

| Decisão | Por quê | Custo |
| --- | --- | --- |
| **ETL separado da API** | O cruzamento espacial é pesado e raro; a API é leve e constante. | Dados só mudam ao reexecutar a carga |
| **Índice espacial (STRtree) no ETL** | Evita comparação força-bruta entre ~62 mil pontos e dezenas de milhares de polígonos. | Índice em memória |
| **Vocabulário próprio de tipos de uso** | Isola o sistema dos códigos do IBGE e das classes do Overture/OSM (camada anticorrupção). | Mapeamentos a manter |
| **Cascata de fallback do tipo e da geometria** | Sempre existe um valor válido, e a fonte mais confiável prevalece: no tipo, CNEFE, depois subtipo e classe do Overture/OSM, depois `desconhecido`; na geometria, Overture, depois OSM. | Prioridade fixa no código |
| **2ª fonte opcional** | Ausência do arquivo OSM só desliga o fallback, sem quebrar a carga. | Polígono do OSM que intersecta o Overture é descartado, mesmo que seja um prédio distinto |
| **Carga em rascunho + promoção transacional** | A carga reescreve o banco de rascunho do zero; só `--promover` troca a produção, numa transação. Rodar duas vezes dá o mesmo resultado, e uma falha na promoção deixa a produção intacta. | Não é incremental; a promoção apaga e recopia todas as tabelas |
| **Carga dividida em módulos (`importacao/`)** | Separa leitura, junção espacial, montagem das linhas e gravação. A montagem é função pura, testável sem banco. | Mais arquivos; o comando é `importacao/import_data.py` |
| **API como único acesso ao banco** | Credenciais nunca chegam ao navegador; permite trocar o banco sem tocar na interface. | Uma camada a mais |
| **Tiles vetoriais (MVT) para o mapa, GeoJSON para o resto** | O navegador só recebe os prédios da área visível, já recortados e simplificados para o zoom; detalhe, busca e agregados seguem em JSON/GeoJSON, padrão aberto (RFC 7946) consumível por QGIS, Leaflet etc. | Tiles gerados sob demanda em Python, com cache só em memória |
| **Níveis de detalhe (grade → pontos → polígonos)** | Abaixo do zoom 14 um prédio pequeno ocupa ~1 px; mandar os footprints repetiria a cidade inteira em cada tile. A grade vem uma vez e mostra onde há prédios e qual uso predomina. | Dois tamanhos de grade e limites de zoom a manter iguais no backend e no frontend |
| **URLs versionadas (`?v=` de `/api/map/meta`)** | Tiles e grades podem ficar no cache do navegador como imutáveis; uma reimportação muda a URL. | Mudar o formato dos tiles exige incrementar `MAP_FORMAT` |
| **Pré-aquecimento dos tiles 12 a 14** | São os zooms mais caros de gerar; ao abrir o mapa eles já ficam prontos em segundo plano. | Uma geração completa por versão dos dados, consumindo CPU no início |
| **Cancelamento da geração de tiles** | Ao mover o mapa, o MapLibre desiste de dezenas de tiles; sem interromper a consulta e o encoder, eles continuavam consumindo RAM e CPU. | Laço de espera checando a desconexão |
| **Filtros e paginação no servidor (`bbox`, `limit`/`offset`, `after_id`)** | A API deixa de ser "tudo ou nada"; o índice espacial passa a ser usado (também pelos tiles). | `offset` fica lento em páginas altas; `after_id` evita isso |
| **Payload leve (`light`) e completo** | Feature mínima (cor, filtro, altura) para quem desenha a lista inteira; o detalhe vem inteiro. | Dois formatos a manter; o mapa hoje usa os tiles |
| **Agregação no banco (`/api/stats`)** | Evita baixar tudo para contar; alimenta o relatório. | |
| **Resumo pré-calculado (`AGG_BAIRRO_TIPO`)** | O relatório sem recorte espacial lê ~360 linhas em vez de agregar 55 mil prédios a cada pedido. | Só vale sem `bbox` e sem `fonte`; é recalculado a cada carga |
| **Ponto de rótulo gravado na carga (`PONTO_ROTULO`)** | Busca e grades leem um ponto pronto em vez de calcular o centroide no banco a cada consulta. | Uma coluna a mais a manter coerente com `GEOM` |
| **JWT sem estado** | As rotas protegidas só conferem assinatura e expiração, sem ir ao banco: os tiles continuam rápidos com o banco remoto. | Um usuário desativado segue com acesso até o token expirar (8 h por padrão), exceto em `/api/auth/eu` |
| **Credenciais pelo Doppler** | Nenhuma senha no repositório; o mesmo `doppler run --` serve para carga, API e testes. | Exige o Doppler CLI e acesso ao projeto |
| **Construtor de consulta separado da execução (`build_where`)** | Permite testar filtros sem banco. | |
| **Testes em níveis (unitário, contrato, endpoint, integração)** | Cobre os pontos críticos com custo baixo; a integração se desliga sozinha sem banco. | Cobertura parcial |
| **Compatibilidade retroativa da rota de listagem** | Sem parâmetros, responde como antes. | |
| **FastAPI** | Leve, tipado, com documentação automática; Django traria ORM e admin sem uso. | |
| **Consultas parametrizadas** | Protege contra injeção de SQL. | |
| **Só MapLibre GL no frontend** | Desenha tiles vetoriais, extrusão 3D e seleção em WebGL sem uma segunda biblioteca de mapa; é open source e dispensa chave de API. | Camadas e filtros escritos como expressões do estilo |
| **Mapa base OpenFreeMap recolorido** | Vetorial, gratuito e sem chave; os estilos `positron` (tema claro, padrão) e `dark` são recoloridos no cliente e os prédios deles são escondidos, para não competir com os nossos. Os rótulos de ruas e lugares ficam acima dos prédios. | Depende de um serviço externo (ver [Limitações conhecidas](#limitações-conhecidas)) |
| **3D 100% próprio** | Todo volume extrusado é uma feature nossa: tem a cor do tipo e, ao clicar, o endereço. Sem camada 3D externa. | Sem pavimentos, a altura por tipo é estimada (marcada no cartão) |
| **Estado local com hooks, sem biblioteca de estado** | O estado é pequeno (seleção, filtros, câmera, versão do mapa); os dados do mapa vivem no próprio MapLibre, e a legenda é contada do que ele desenhou. | |
| **Cancelamento de pedidos no frontend** | Detalhe, busca, versão do mapa e relatório usam `AbortController`: um pedido antigo nunca sobrescreve um mais novo nem atualiza um componente desmontado. | Sem novas tentativas automáticas; a falha vira um aviso |
| **Estado compartilhável na URL** | Câmera (`#mapa=`) e prédio (`?predio=`) no endereço: um link abre o mesmo lugar e a mesma seleção. | |
| **URL da API por variável de ambiente (`VITE_API_URL`)** | Sem endereço fixo no código do frontend. | |
| **PDF via `window.print()` + CSS `@media print`** | Gera o relatório sem biblioteca extra nem backend de relatórios. | Pouco controle de layout |

**Recursos 3D:** por padrão, todos os prédios aparecem em 3D a partir do zoom 14, com a câmera inclinada a 45° (até 60°). O botão de prédios nos controles alterna entre todos em 3D e só o selecionado, e a escolha fica salva no navegador. Prédios com `num_pavimentos` usam `pavimentos × 3 m` (dado do Overture); os demais recebem uma altura típica do uso (`ALTURA_PADRAO_POR_TIPO` em `frontend/src/constants.ts`: residencial 4 m, comercial, serviço e agropecuário 5 m, institucional e hospedagem 7 m, religioso 9 m, não identificado 4 m), e o cartão marca essa altura como estimada. O prédio selecionado ganha uma extrusão própria com contorno claro, mesmo com o 3D geral desligado. Endereços sem prédio ficam no plano. O botão 2D/3D (ou botão direito e arrastar) muda a inclinação.

## Limitações conhecidas

- **Credenciais no histórico do Git**: hoje todas vêm do Doppler, mas o antigo `scripts/db.sh` (removido) tinha uma senha de root escrita no código. Ela continua no histórico e deve ser trocada onde for usada.
- **Carga atual sem recorte nem fallback**: a carga nº 5 leu um arquivo do Overture (o nome aponta para uma janela, mas o conteúdo cobre o retângulo -38,35/-9,55 a -38,05/-9,30) e o QG. Sem `municipio_boundary.geojson`, não houve recorte no limite do município, então pode haver prédios fora dele; sem o arquivo do OSM, o fallback não rodou.
- **Endereços sem prédio não aparecem no mapa**: os 8.681 endereços sem vínculo ficam só em `ENDERECOS`, e a API só serve `EDIFICACOES`. A opção "Endereços sem prédio" do painel e o modo "Só do prédio selecionado" dependem de feições com `fonte = 'QG/CNEFE'` (*magic string* em `frontend/src/constants.ts` e `backend/overview.py`), que a carga atual não grava. Hoje elas não têm efeito.
- **Níveis de detalhe do mapa**: de perto, polígonos (zoom 14+); entre os zooms 12 e 14, os prédios pequenos viram pontos do tamanho real e os grandes continuam polígonos; mais longe, grades de densidade de ~88 m e ~175 m. O servidor pré-gera os tiles dos zooms 12 a 14 em segundo plano.
- **Sobreposição OSM × Overture por interseção simples**: a carga descarta todo polígono do OSM que intersecta algum do Overture (o Overture já inclui prédios derivados do OSM). Um prédio do OSM que apenas encosta num do Overture também é descartado.
- **Prédios sem tipo**: 32.071 edificações (58%) estão como `desconhecido`: o Overture trouxe a forma, mas sem endereço vinculado nem uso conhecido.
- **Vínculo apoiado na tolerância**: 44.375 dos 53.284 vínculos são por proximidade (até ~15 m), não por contenção. Prédios vizinhos podem receber endereços um do outro.
- **Contrato Pydantic só nas rotas de auth**: cadastro, login e `/api/auth/eu` declaram `response_model`; as rotas de prédios, busca, estatísticas e mapa não, então `/docs` não mostra o formato dessas respostas.
- **Busca por `LIKE`**: cada palavra é procurada com `LIKE '%…%'` em endereço, estabelecimento e bairro; o índice `FULLTEXT` de `ENDERECOS` não é usado.
- **`MBRIntersects` é aproximado**: compara retângulos envolventes, então o filtro `bbox` pode trazer prédios que só encostam na área.
- **Estatísticas de área**: há só média; o RF08 pede mediana.
- **Coleta do OSM**: o cache do `bbox` é lido, mas nunca gravado; só `ways` são consultados (relações com `building` são ignoradas); e quadrantes que falham na repescagem são descartados sem aviso final.
- **Origem de alguns dados não documentada**: Overture, CNEFE e o contorno do município são arquivos manuais (ver [Dados brutos](#dados-brutos-não-versionados)).
- **Carga não incremental**: o rascunho é reescrito do zero e a promoção apaga e recopia todas as tabelas de produção (numa transação, então uma falha deixa a produção intacta). O `TRUNCATE` do rascunho confirma implicitamente no MySQL, então a carga do rascunho em si não é atômica.
- **Heurística espacial simples**: se mais de um polígono contém o ponto, vale o primeiro devolvido pelo índice espacial, sem critério explícito; fora dos polígonos, vale o mais próximo dentro da tolerância de ~15 m.
- **Testes parciais**: os do backend cobrem filtros, contratos, tiles, auth e endpoints; os de integração rodam contra o banco de produção e deixam um usuário de teste em `USUARIOS`. Os da carga (`importacao/test/`) usam banco simulado, então não validam os `INSERT` contra o esquema real do MySQL.
- **`run.sh` sempre promove**: cada execução substitui a produção, e o script mistura os caminhos `.venv/Scripts` (Windows) e `.venv/bin` (Linux).
- **Dependência de serviço externo para o mapa base** (OpenFreeMap, dados do OpenStreetMap), o que contraria o objetivo de mapa offline (RF09).

## Roadmap

Em ordem sugerida de prioridade:

1. **Segurança e configuração**: trocar a senha que ficou no histórico do Git; versionar o script de criação das tabelas; fazer o teste de integração de cadastro apagar o usuário que cria.
2. **Qualidade do ETL**: refazer a carga com o contorno do município e o arquivo do OSM, e registrar a origem do arquivo do Overture usado; versões fixadas das dependências; testes da carga contra um MySQL real (hoje usam banco simulado).
3. **Escala do mapa**: os *vector tiles* com níveis de detalhe e o detalhe sob demanda já estão feitos; falta guardar os tiles gerados fora da memória (hoje um reinício do backend refaz o pré-aquecimento) e avaliar a migração para PostGIS (`ST_AsMVT` no banco).
4. **Confiança e conferência de campo**: comparar as fontes de polígono e calcular `confianca_fonte`, `concordancia_fontes`, `nivel_verificacao` e `prioridade_campo` (RF06); gerar `fila_conferencia.csv` (RF07).
5. **Estatísticas**: acrescentar mediana, densidade e % em construção (RF08), cada uma com fonte, método e limitação (RNF07); baixar as malhas oficiais de setores e bairros (RF02).
6. **API**: ligar `response_model` aos contratos Pydantic nas rotas de prédios, busca e estatísticas; voltar a servir os endereços sem prédio, ou tirar a opção do painel.
7. **Mapa**: simbologia por faixa de área, clusterização de endereços e opção offline, com mapa base próprio (RF09); a grade de densidade da visão afastada já existe.
8. **Publicação**: disponibilizar mapa e estatísticas para usuários externos (RF10), com Docker Compose para simplificar a instalação e revisão da licença ODbL.

## Estrutura do repositório

```
backend/            API FastAPI (o frontend nunca acessa o MySQL diretamente)
  config.py         credenciais e bancos (do ambiente), SRID, JWT
  db.py             conexões, filtros (bbox, bairro, tipo, fonte), consultas (tiles, busca, endereços), agregados → GeoJSON
  auth.py           hash bcrypt, cadastro/login em USUARIOS, JWT
  main.py           rotas: /, /api/buildings, /api/buildings/{id}, /api/stats, /api/search,
                    /api/auth/*, /api/map/meta, /api/map/overview, /api/tiles; geração e pré-aquecimento dos tiles
  overview.py       grades de densidade da visão afastada
  tile_cache.py     cache em memória dos tiles comprimidos
  schemas.py        contratos Pydantic (features, estatísticas, auth)
  tests/
    test_api.py     testes unitários, de contrato, de endpoint, de auth e de integração
  requirements.txt  dependências Python
frontend/           React + Vite + TS + MapLibre GL
  src/App.tsx       sessão, mapa, seleção, tema, legenda, URL compartilhável, atalhos e avisos
  src/session.ts    token JWT no localStorage e cabeçalho Authorization
  src/mapLayers.ts  mapa base (claro/escuro), fontes e camadas do MapLibre, filtros
  src/mapTiles.ts   níveis de detalhe, URLs versionadas, expressões e contagens
  src/components/   AuthBox, SearchBox, LayersPanel, BuildingCard, MapControls, Icon
  src/Report.tsx    relatório (totais, filtros, exportar PDF)
  src/constants.ts  ordem, rótulos e cores dos tipos de uso; altura dos prédios
  src/format.ts     caixa de título, números e áreas em pt-BR
  src/index.css     estilos Liquid Glass, temas, folha inferior no celular e regras de impressão
  src/main.tsx      ponto de entrada React (configura o worker do MapLibre)
  tests/            testes node:test de mapTiles, constants e format
scripts/
  run.sh            importa e promove, sobe backend e frontend
  fetch_osm_buildings.py   baixa polígonos do OSM (API Overpass) para data/raw/osm/
importacao/         carga: Overture + OSM + QG → relação espacial → banco de rascunho → produção
  import_data.py    ponto de entrada da carga (chama importacao.cli)
  cli.py            argumentos (--promover) e orquestração
  config.py         caminhos dos dados, tolerância espacial, lista de tabelas
  fontes.py         leitura dos GeoJSON e recorte no município
  espacial.py       polygon_of e match_points (junção espacial)
  predios.py        monta a lista de prédios e associa os endereços
  classificacao.py  tipo de uso (CNEFE, subtype e class do Overture)
  registros.py      converte o resultado em linhas para INSERT (sem banco)
  banco.py          transação com commit/rollback
  stage.py          carga do banco de rascunho
  producao.py       promoção do rascunho para produção
  conftest.py       fixtures dos testes (GeoJSON de teste, banco falso)
  test/             testes da carga
docs/               plano do semestre, fontes, receitas e diários de bordo
  modelo-dados.puml diagrama do banco (PlantUML)
data/raw/           arquivos de dados (não versionados)
  overture/         edificações do Overture (janela e município)
  qg/               endereços do CNEFE
  osm/              polígonos do OSM (saída do script de coleta)
  municipio_boundary.geojson   contorno do município
```
