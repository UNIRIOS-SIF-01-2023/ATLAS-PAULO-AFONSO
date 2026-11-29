# Atlas Urbano de Paulo Afonso — MVP

Mapa web com as edificações de Paulo Afonso/BA. Ao clicar num prédio, você vê o tipo de uso (residencial, comercial etc.) e os endereços que ficam nele.

O sistema junta duas fontes abertas:

- **Overture Maps**: o desenho (polígono) de cada prédio. O OpenStreetMap (OSM) entra como reserva onde o Overture não tem prédio.
- **CNEFE/IBGE**: os endereços, cada um com seu tipo (espécie).

Cada endereço é ligado ao prédio onde ele está. O resultado vai para um banco MySQL, sai por uma API FastAPI e aparece num app React com mapa 3D, busca, filtros e relatório em PDF.

> **Não é cadastro oficial.** É um retrato estatístico das fontes (CNEFE 2022, Overture e OSM) e herda os erros delas. A área medida é a do telhado visto de cima, não a área construída nem o terreno. Ver [Limitações conhecidas](#limitações-conhecidas).

## Equipe

Projeto da turma de Sistemas de Informação, Paulo Afonso – BA.

| Função | Nome |
| --- | --- |
| Líder da equipe | Caio Lúcio |
| Membro | Arthur Henrique |
| Membro | Elliton Luis |
| Membro | Rafael Santos |
| Membro | Luís Gustavo |
| Membro | João Vitor |

Repositório: <https://github.com/NOXXD-COMPANY/ATLAS-PAULO-AFONSO>

## Como funciona

```
Overture + OSM (prédios)      CNEFE (endereços)
              ↓
   importacao/   Python: lê os arquivos, liga endereço a prédio, grava no banco
              ↓
   MySQL         ATLAS_STAGE (rascunho)  →  ATLAS (produção)
              ↓
   backend/      FastAPI: tiles do mapa, detalhe, busca, estatísticas
              ↓
   frontend/     React + MapLibre GL, sobre o mapa base OpenFreeMap
```

### Como um endereço é ligado a um prédio

Regra em `importacao/espacial.py`:

1. O ponto está **dentro** de um polígono: usa esse prédio (`METODO = 'contido'`). Se estiver dentro de vários, vale o primeiro que o índice espacial devolver.
2. Não está dentro de nenhum: usa o prédio **mais próximo até ~15 m** (`POINT_TOLERANCE_DEG = 0.000135`, `METODO = 'tolerancia'`).
3. Nenhum prédio perto: o endereço fica sem vínculo.

A carga tenta primeiro os prédios do Overture. Os endereços que sobram tentam o OSM, se o arquivo do OSM existir. Antes disso, todo polígono do OSM que encosta num do Overture é descartado.

### Como o tipo de uso do prédio é escolhido

Regra em `importacao/classificacao.py`. Vale o primeiro passo que der resultado:

1. **Endereços do prédio** (`ORIGEM_TIPO = 'cnefe'`): o tipo mais comum entre eles, pelo código de espécie do CNEFE: `1` residencial, `2` hospedagem, `3` agropecuário, `4` institucional, `5` serviço, `6` comercial, `7` em construção (vira `desconhecido`), `8` religioso. Se os endereços têm tipos diferentes, `USO_MISTO = 1`.
2. **Subtipo do Overture** (`overture_subtype`), como `residential` ou `commercial`.
3. **Classe do Overture ou tag `building` do OSM** (`overture_class`), como `house`, `retail` ou `church`.
4. **Nada encontrado**: `desconhecido` (`sem_dado`).

## Dados

Números da carga em produção (carga nº 5, de 16/11/2026):

| Item | Quantidade |
| --- | --- |
| Prédios (todos vindos do Overture) | 55.255: Google Open Buildings 44.620, Microsoft ML Buildings 8.802, OpenStreetMap 1.833 |
| Endereços do CNEFE | 61.965, em 191 localidades |
| Endereços ligados a um prédio | 53.284 (86,0%): 8.909 dentro do polígono e 44.375 por proximidade |
| Endereços sem prédio | 8.681 |
| Prédios com pelo menos um endereço | 23.858 |
| Prédios por tipo | 32.071 desconhecido, 21.373 residencial, 1.528 comercial, 283 dos outros usos |

A carga nº 5 rodou sem o arquivo do OSM e sem o contorno do município. Por isso não teve reserva do OSM nem recorte no limite da cidade. Os prédios cobrem o retângulo de -38,35 a -38,05 de longitude e -9,55 a -9,30 de latitude. O arquivo do Overture usado (`overture-2026-08-19.0-building--38.236,-9.410,-38.212,-9.395.geojson`) tem nome de janela pequena, mas cobre esse retângulo todo.

### Dados brutos (não versionados)

A pasta `data/raw/` está no `.gitignore`. Quem clona o repositório precisa obter os arquivos:

| Arquivo | Caminho | Como obter |
| --- | --- | --- |
| Prédios do Overture | `data/raw/overture/` | Origem não documentada |
| Endereços do CNEFE | `data/raw/qg/qg_810_endereco_Munic2924009.json` | Origem não documentada (IBGE) |
| Contorno do município (opcional) | `data/raw/municipio_boundary.geojson` | Origem não documentada |
| Prédios do OSM (opcional) | `data/raw/osm/osm_buildings_paulo_afonso.geojson` | `scripts/fetch_osm_buildings.py` |

Os caminhos ficam em `importacao/config.py` (`OVERTURE_FILES`, `OSM_BUILDINGS`, `MUNICIPIO_BOUNDARY`, `QG_ENDERECOS`). São relativos: rode a carga sempre da raiz do repositório.

## Como rodar

Você precisa de **Python 3.10+**, **Node.js** e **Doppler CLI**. O Doppler fornece as senhas do banco e o `JWT_SECRET`. O banco é um MySQL 8 remoto; não existe banco local.

```bash
# 1) Ambiente Python (uma vez)
python3 -m venv .venv
./.venv/bin/pip install -r backend/requirements.txt

# 2) Dependências do app (uma vez)
cd frontend && npm install && cd ..

# 3) Importa, promove para produção e sobe backend e frontend
bash scripts/run.sh
```

> **Atenção:** `scripts/run.sh` sempre importa com `--promover`. Cada execução **substitui os dados de produção** pelos arquivos de `data/raw/`. Para só subir a API e o app, use os comandos abaixo sem a importação. O script também mistura caminhos do venv: usa `./.venv/Scripts/python` (Windows) na importação e `./.venv/bin/python` (Linux) no backend.

Passo a passo:

```bash
# (opcional, demora vários minutos) baixa os prédios do OSM
./.venv/bin/python scripts/fetch_osm_buildings.py

doppler run -- ./.venv/bin/python importacao/import_data.py             # importa para o rascunho
doppler run -- ./.venv/bin/python importacao/import_data.py --promover  # importa e copia para produção
doppler run -- ./.venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000 &
cd frontend && npm run dev -- --port 5173 &
```

No Windows, troque `./.venv/bin/` por `./.venv/Scripts/`.

A importação grava no banco de rascunho (`DB_NAME_STAGE`). Só `--promover` copia para produção (`DB_NAME`), numa única transação: se falhar, a produção fica como estava. A promoção recusa um rascunho sem prédios ou sem carga concluída, e copia só as colunas não geradas. A carga para se `DB_NAME` e `DB_NAME_STAGE` não existirem ou forem iguais.

Abra **http://127.0.0.1:5173/** e entre ou crie uma conta. O mapa só abre com login.

| Serviço | Endereço |
| --- | --- |
| Backend | `http://127.0.0.1:8000` (documentação interativa em `/docs`) |
| Frontend | `http://127.0.0.1:5173` |
| Logs do `run.sh` | `/tmp/atlas-uvicorn.log` (backend), `/tmp/atlas-vite.log` (frontend) |

### Variáveis de ambiente

Todas vêm do Doppler. O backend lê em `backend/config.py`; a carga reaproveita esse arquivo e a conexão de `backend/db.py`.

| Variável | Para que serve | Padrão |
| --- | --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` | Conexão com o MySQL | porta 3306 |
| `DB_NAME` | Banco de produção (o que a API lê) | — |
| `DB_NAME_STAGE` | Banco de rascunho (onde a carga grava) | — |
| `DB_SSL_CA` | Caminho do certificado CA; sem ele, conecta sem TLS | — |
| `JWT_SECRET` | Assinatura do token de login (obrigatório) | — |
| `JWT_EXPIRE_MINUTES` | Validade do token | 480 (8 h) |
| `ALLOWED_ORIGINS` | Origens liberadas no CORS, separadas por vírgula | `http://localhost:5173,http://127.0.0.1:5173` |
| `VITE_API_URL` | Endereço da API usado pelo frontend | `http://127.0.0.1:8000` |

## Arquitetura

| Parte | Tecnologia |
| --- | --- |
| Carga (ETL) | Python, Shapely (STRtree), PyMySQL |
| Banco | MySQL 8 com `GEOMETRY` e `SPATIAL INDEX` |
| API | FastAPI, Uvicorn, Shapely 2 + NumPy, mapbox-vector-tile, Pydantic, bcrypt, PyJWT (HS256) |
| Frontend | React 19, Vite, TypeScript, MapLibre GL 6 |
| Mapa base | OpenFreeMap (estilo `positron` no tema claro, `dark` no escuro), recolorido no navegador |
| Testes | pytest, httpx, `node:test` |

O que cada arquivo faz está em [Estrutura do repositório](#estrutura-do-repositório).

### Mapa: o que aparece em cada zoom

O navegador nunca baixa a cidade inteira. Cada faixa de zoom usa uma representação diferente:

| Zoom | O que aparece | Rota |
| --- | --- | --- |
| Abaixo de 11 | Grade de densidade com células de ~175 m | `/api/map/overview?level=0` |
| 11 a 12 | Grade de densidade com células de ~88 m | `/api/map/overview?level=1` |
| 12 a 14 | Prédios pequenos como pontos; os que têm ~3 px ou mais continuam polígonos | `/api/tiles`, camadas `dots` e `buildings` |
| 14 em diante | Todos os prédios como polígonos 3D | `/api/tiles`, camada `buildings` |

- **Grade**: cada célula conta os prédios por tipo. A cor é a do uso mais comum entre os tipos visíveis; `desconhecido` só pinta a célula quando nenhum uso conhecido aparece. A opacidade cresce com a quantidade. Clicar aproxima dois níveis de zoom.
- **Limites de zoom e tamanhos da grade** estão no backend e no frontend (`frontend/src/mapTiles.ts`). Mude os dois juntos.
- **Tiles**: o servidor busca os prédios do tile pelo índice espacial, recorta, simplifica e entrega em MVT. Se o navegador desistir do tile, a geração para.
- **Cache**: `/api/map/meta` devolve a versão dos dados (`<UNIX_TIMESTAMP da última CARGAS.CONCLUIDA_EM>-<MAP_FORMAT>`). Ela entra como `?v=` nas URLs, então o navegador guarda tiles e grades por 1 dia. Cada promoção muda a versão. Ao mudar o formato dos tiles, incremente `MAP_FORMAT` em `backend/main.py` (hoje 2).
- **Pré-aquecimento**: a primeira chamada a `/api/map/meta` de cada versão gera em segundo plano os tiles dos zooms 12 a 14. Eles ficam num cache em memória (até 128 MB ou 4.096 tiles, por até 24 h).

### Interface

- **Login**: sem sessão válida, o app abre na tela de entrar ou criar conta.
- **Busca**: endereço, estabelecimento ou bairro, sem diferenciar acento nem maiúscula. A tecla `/` abre a busca.
- **Filtros e legenda**: contam os prédios visíveis por uso. Clique mostra ou esconde um uso; clique duplo deixa só ele.
- **Cartão do prédio**: uso, nome ou endereço, bairro, área, pavimentos, altura, fonte do polígono e a lista "Também neste prédio" com os outros endereços.
- **3D**: prédios com pavimentos têm `pavimentos × 3 m` de altura. Os outros recebem uma altura padrão por uso (`ALTURA_PADRAO_POR_TIPO` em `frontend/src/constants.ts`), e o cartão marca essa altura como estimada.
- **Relatório**: totais por uso e por bairro, com filtros, calculados por `/api/stats`. Exporta PDF pela impressão do navegador.
- **Link compartilhável**: a câmera fica na URL como `#mapa=zoom/lat/lng/rumo/inclinação` e o prédio como `?predio=<id>`.
- **Tema**: claro (padrão) ou escuro. `?tema=claro` ou `?tema=escuro` força um deles.
- **Celular**: até 720 px de largura, o painel vira uma folha que sobe da parte de baixo.

## API

| Rota | O que faz | Respostas |
| --- | --- | --- |
| `GET /` | Verificação de saúde | 200 |
| `GET /api/buildings` | Prédios em GeoJSON, com filtros e paginação (abaixo). Sem parâmetros, devolve todos | 200, 422 |
| `GET /api/buildings/{id}` | Um prédio completo, com `enderecos`: até 100 endereços do mesmo polígono | 200, 404 |
| `GET /api/stats` | Totais: `total`, `by_tipo`, `by_bairro`, `area_total_m2`, `area_media_m2` | 200, 422 |
| `GET /api/search?q=` | Busca prédios (endereço, estabelecimento) e até 4 bairros | 200, 422 |
| `POST /api/auth/cadastro` | Cria conta (nome, e-mail, senha) e devolve o token | 201, 409, 422 |
| `POST /api/auth/login` | Confere e-mail e senha e devolve o token | 200, 401, 422 |
| `GET /api/auth/eu` | Devolve o dono do token | 200, 401 |
| `GET /api/map/meta` | Versão dos dados, área com prédios e níveis da grade; dispara o pré-aquecimento | 200 |
| `GET /api/map/overview?level=` | Grade de densidade (`level=0` ~175 m, `level=1` ~88 m) | 200, 422 |
| `GET /api/tiles/{z}/{x}/{y}.pbf?v=` | Tiles vetoriais (MVT), zoom 0 a 20 | 200, 404, 499 (pedido abandonado) |

**Login**: toda rota `/api` exige `Authorization: Bearer <token>`, exceto cadastro e login. Sem token válido, a resposta é 401. O token só tem assinatura e validade conferidas, sem consulta ao banco; só `/api/auth/eu` confere se o usuário ainda existe e está ativo.

**Filtros de `/api/buildings`** (`bbox`, `bairro`, `tipo` e `fonte` também valem para `/api/stats`):

| Parâmetro | O que faz |
| --- | --- |
| `bbox` | `minLng,minLat,maxLng,maxLat`; filtra por retângulo com o índice espacial |
| `bairro` | Pode repetir; `Não informado` pega os prédios sem bairro |
| `tipo`, `fonte` | Valor exato |
| `light` | `true` devolve só `id`, `tipo`, `fonte`, `num_pavimentos` e `geometry_key` |
| `limit` | De 1 a 20.000 |
| `offset` | A partir de 0, em ordem de `id` |
| `after_id` | Paginação por `id`, mais rápida que `offset` em páginas altas; com ele, `offset` é ignorado |

Valor inválido em `bbox`, `limit` ou `offset` devolve 422. Respostas acima de 1.000 bytes vêm comprimidas em GZip.

**Campos de cada prédio**: `id`, `geometry_key` (igual ao `id`), `area_m2` (área do polígono em m², calculada pelo MySQL), `tipo`, `endereco`, `bairro`, `estabelecimento`, `num_pavimentos` (só 143 prédios têm) e `fonte` (`Google Open Buildings`, `Microsoft ML Buildings` ou `OpenStreetMap`). `endereco` e `estabelecimento` vêm do primeiro endereço do prédio que tem o campo. `bairro` é a localidade do CNEFE mais comum entre os endereços do prédio.

**Resposta da busca**: `{buildings: [{id, endereco, bairro, estabelecimento, tipo, lng, lat}], bairros: [{bairro, total, lng, lat}]}`.

## Modelo de dados

Existem dois bancos com as mesmas tabelas:

| Banco | Papel |
| --- | --- |
| `ATLAS_STAGE` (rascunho) | Recebe a carga. É apagado e refeito a cada importação |
| `ATLAS` (produção) | É o que a API lê. Só muda com `--promover` |

A separação evita que o mapa fique lento ou vazio durante a importação. Os nomes reais vêm de `DB_NAME` e `DB_NAME_STAGE`.

As colunas de cada tabela estão em [`docs/modelo-dados.puml`](docs/modelo-dados.puml), conferido contra o MySQL 8.4 de produção. O script que cria as tabelas não está no repositório.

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

| Tabela | O que guarda |
| --- | --- |
| `FONTES` | Dataset de origem do polígono e sua licença |
| `BAIRROS`, `LOCALIDADES` | Localidades do CNEFE. Hoje bairro = localidade, com os mesmos IDs, porque não há malha oficial de bairros |
| `EDIFICACOES` | Um prédio por linha: polígono, tipo de uso, bairro, pavimentos e área |
| `EDIFICACAO_ORIGEM` | ID original de cada prédio (ID do Overture ou `osm-<id>`) |
| `ENDERECOS` | Um endereço do CNEFE por linha |
| `ENDERECO_EDIFICACAO` | Qual prédio cada endereço recebeu, o método (`contido` ou `tolerancia`) e a distância |
| `AGG_BAIRRO_TIPO` | Totais por bairro e tipo, calculados no fim da carga. `/api/stats` usa esta tabela quando não há `bbox` nem `fonte` |
| `CARGAS` | Histórico das cargas: início, fim, parâmetros, arquivos lidos e contagens |
| `USUARIOS` | Contas de login. A senha é guardada só como hash bcrypt. Foi criada à mão, e a carga não mexe nela |

Regras importantes:

- **Um endereço vai para no máximo um prédio**; um prédio pode ter vários endereços.
- **Toda geometria usa SRID 4674** (SIRGAS 2000). O banco recusa outro SRID.
- **`AREA_M2` é calculada pelo próprio banco** (`ROUND(ST_AREA(GEOM), 2)`).
- **`PONTO_ROTULO`** é um ponto dentro do polígono, gravado na carga. A busca e as grades usam ele em vez de calcular o centro a cada consulta.
- **Os IDs são definidos pela carga** e copiados iguais para produção. A exceção é `CARGAS`, que tem ID próprio em cada banco.
- **`ENDERECOS.TIPO_USO`** é calculado pelo banco a partir de `COD_ESPECIE`.
- **Charset**: os dois bancos usam `utf8mb4` (`utf8mb4_0900_ai_ci`); `EDIFICACAO_ORIGEM.ID_ORIGEM` usa `ASCII_BIN`.
- **`CARGAS.PARAMETROS`** guarda `municipio`, `srid` e `point_tolerance_deg`.
- **Campos ainda não usados**: `CONCORDANCIA_FONTES`, `NIVEL_VERIFICACAO` e `PRIORIDADE_CAMPO` existem em `EDIFICACOES`, mas a carga não os preenche.

## Testes

```bash
./.venv/bin/pip install pytest httpx      # dependências de teste
doppler run -- ./.venv/bin/python -m pytest backend/tests importacao -q -rs   # da raiz; -rs mostra os pulados
cd frontend && npm test
```

- `backend/tests/test_api.py`: filtros, contratos Pydantic, rotas (com banco simulado), tiles, grades, cache e login. Os testes de integração usam o MySQL real e são pulados sem `doppler run`.
- `importacao/test/`: classificação, ligação endereço–prédio, leitura dos arquivos, gravação e promoção, com banco simulado.
- `frontend/tests/`: lógica do mapa, altura dos prédios e formatação, sem navegador.

> O teste de integração de cadastro cria um usuário `teste-<hex>@x.com` em `USUARIOS` do banco de **produção** e não o apaga.

## Plano original e implementação

Os documentos em `docs/` (`CONCEPCAO.md`, `CONTEXT.md`, `PLANO-FASES.md`, `FONTES.md`, `RECEITAS.md` e `atlas-urbano-paulo-afonso.html`) são o plano do semestre, feito para QGIS. O código seguiu outro caminho em vários pontos. Esta tabela vale mais que eles:

| Tema | Plano | Como ficou no código |
| --- | --- | --- |
| Ferramentas | QGIS + GeoPackage, mapa exportado pelo qgis2web | Python (Shapely), MySQL 8, API FastAPI e app React + MapLibre GL |
| Prédios | Comparar Overture e Google Open Buildings e escolher um | Só o Overture, que já inclui Google, Microsoft e OSM; reserva opcional do OSM. As fontes não são comparadas |
| Recorte | Setores censitários e bairros do IBGE | Bairro = localidade do CNEFE (191); sem setores nem malha de bairros |
| Limpeza | Remover polígonos com menos de 10 m² | Só corrige polígonos inválidos (`buffer(0)`); não há área mínima |
| Área e distância | Medir em EPSG:31984 (UTM 24S) | Área pelo `ST_AREA` do MySQL em SRID 4674; distância em graus × 111.320 m |
| Endereço × prédio | Endereço mais próximo, com raio documentado | Dentro do polígono; senão, o mais próximo até ~15 m |
| Confiança | Quatro campos de confiança e `fila_conferencia.csv` | As quatro colunas existem; só `CONFIANCA_FONTE` é preenchida (vem do Overture). Sem fila |
| Estatísticas | Tabela em CSV, com mediana e densidade | `/api/stats` (total, por uso, por bairro, área total e média) e relatório em PDF |
| Mapa | `mapa/index.html` offline, satélite da Esri | App web com login e mapa base OpenFreeMap (online) |

## Requisitos e estado de implementação

Avaliação do código atual contra o plano inicial.

### Requisitos funcionais

| ID | Requisito | Estado | Observação |
| --- | --- | --- | --- |
| RF01 | Baixar endereços do CNEFE | Parcial | O arquivo é colocado à mão em `data/raw/qg/` |
| RF02 | Baixar malhas oficiais (setores e bairros) | Planejado | Bairro vem da localidade do CNEFE; contorno é arquivo manual |
| RF03 | Prédios de duas fontes independentes | Parcial | O Overture já traz Google, Microsoft e OSM, mas como uma base só. A reserva do OSM existe no código e não entrou na carga atual |
| RF04 | Classificar cada endereço por espécie | Implementado | `ESPECIE_TO_TIPO` |
| RF05 | Ligar cada endereço ao prédio mais próximo, com raio documentado | Implementado | Dentro do polígono; senão, até ~15 m |
| RF06 | Campos de confiança | Parcial | Só `CONFIANCA_FONTE` é gravada (53.421 de 55.255 prédios). As outras precisam comparar fontes |
| RF07 | Fila de conferência de campo | Planejado | |
| RF08 | Tabela de estatísticas por recorte | Parcial | Há total, por tipo, por bairro, área total e média. Faltam mediana, densidade, endereços por prédio e % em construção |
| RF09 | Mapa interativo offline | Parcial | Mapa com cor por tipo, 3D e grade de densidade, mas online e sem cor por faixa de área nem agrupamento de endereços |
| RF10 | Usuário externo consulta mapa e estatísticas | Parcial | Exige cadastro e login |

### Requisitos não funcionais

| ID | Requisito | Estado | Observação |
| --- | --- | --- | --- |
| RNF01 | Custo zero | Atendido | Só dados e ferramentas gratuitos |
| RNF02 | Reprodutível a partir do repositório | Parcial | Dados brutos manuais e sem origem documentada; sem script de criação das tabelas; dependências sem versão fixa |
| RNF03 | 100% do perímetro urbano processado | Parcial | Sem recorte no contorno e sem o OSM; 14,0% dos endereços sem prédio |
| RNF04 | Ligação endereço–prédio ≥ 85% | Atendido, no limite | 86,0%, mas a maior parte por proximidade, não por estar dentro do polígono |
| RNF05 | Nenhum dado pessoal | A verificar | Conferir se `estabelecimento` não expõe dados pessoais |
| RNF06 | Só fontes com licença compatível | Atendido | Overture, IBGE e OSM (via OpenFreeMap). O OSM é ODbL: exige atribuição (exibida no mapa); revisar antes de publicar |
| RNF07 | Toda estatística com fonte, método e limitação | Parcial | O cartão mostra a fonte; o relatório ainda não mostra método nem limitação |

### Casos de uso

Atores: **Cliente** (consulta o mapa e os relatórios) e **Equipe Mantenedora** (faz a carga dos dados).

| Caso de uso | Ator | Estado |
| --- | --- | --- |
| Entrar ou criar conta | Cliente | Implementado |
| Ver prédios no mapa | Cliente | Implementado |
| Buscar endereço, estabelecimento ou bairro | Cliente | Implementado |
| Filtrar por tipo de uso | Cliente | Implementado (mapa e relatório) |
| Filtrar por bairro | Cliente | Implementado (relatório) |
| Ver totais por bairro ou setor | Cliente | Parcial (bairro sim, setor não) |
| Gerar relatório | Cliente | Implementado (PDF) |
| Carregar prédios e endereços | Equipe Mantenedora | Implementado (`importacao/`) |
| Ligar endereços a prédios | Equipe Mantenedora | Implementado (`importacao/espacial.py`) |
| Gerar fila de conferência de campo | Equipe Mantenedora | Planejado |

## Decisões de engenharia

| Decisão | Por quê |
| --- | --- |
| Carga separada da API | Ligar endereço a prédio é pesado e roda raramente; a API precisa ser leve e estar sempre no ar |
| Rascunho + promoção numa transação | A importação nunca deixa a produção pela metade; se a promoção falhar, nada muda |
| Índice espacial (STRtree) na carga | Evita comparar cada um dos ~62 mil endereços com todos os prédios |
| Tipos de uso próprios | Os códigos do IBGE e as classes do Overture/OSM viram um vocabulário só, usado no app inteiro |
| Tiles vetoriais (MVT) e níveis de zoom | O navegador só recebe os prédios da área visível, já simplificados para o zoom |
| URLs com versão (`?v=`) | Tiles podem ficar no cache do navegador; uma nova carga muda a URL |
| API como único acesso ao banco | As senhas do banco nunca chegam ao navegador |
| JWT sem consulta ao banco | Os tiles continuam rápidos com o banco remoto. Custo: um usuário desativado mantém acesso até o token expirar |
| Credenciais no Doppler | Nenhuma senha no repositório |
| Totais pré-calculados (`AGG_BAIRRO_TIPO`) | O relatório lê ~360 linhas em vez de somar 55 mil prédios a cada pedido |
| Só MapLibre GL no frontend | Uma biblioteca desenha tiles, 3D e seleção, sem chave de API |
| PDF pela impressão do navegador | Sem biblioteca nem servidor de relatórios |

## Limitações conhecidas

- **Senha antiga no histórico do Git**: o antigo `scripts/db.sh` (já removido) tinha uma senha de root no código. Ela continua no histórico e precisa ser trocada onde for usada.
- **Carga atual sem recorte nem OSM**: sem `municipio_boundary.geojson`, pode haver prédios fora do município; sem o arquivo do OSM, a reserva não rodou.
- **Endereços sem prédio não aparecem**: os 8.681 endereços sem vínculo ficam só no banco. A opção "Endereços sem prédio" do painel e o modo "Só do prédio selecionado" dependem de dados com `fonte = 'QG/CNEFE'` (texto fixo em `frontend/src/constants.ts` e `backend/overview.py`), que a carga não grava. Hoje essas opções não fazem nada.
- **58% dos prédios sem tipo**: 32.071 prédios estão como `desconhecido`, sem endereço nem uso conhecido.
- **Ligação por proximidade**: 44.375 das 53.284 ligações são por distância (até ~15 m). Prédios vizinhos podem receber endereços um do outro.
- **Descarte simples do OSM**: todo prédio do OSM que só encosta num do Overture também é descartado.
- **Busca com `LIKE`**: cada palavra é buscada com `LIKE '%…%'`; o índice `FULLTEXT` de `ENDERECOS` não é usado.
- **Filtro `bbox` aproximado**: `MBRIntersects` compara retângulos, então pode trazer prédios que só encostam na área.
- **Só média de área**: falta a mediana (RF08).
- **`/docs` incompleto**: só as rotas de login declaram `response_model`; as de prédios, busca, estatísticas e mapa não mostram o formato da resposta.
- **Coleta do OSM**: o cache do `bbox` é lido mas nunca gravado; só `ways` são consultados (relações são ignoradas); quadrantes que falham de novo são descartados sem aviso.
- **Carga não incremental**: o rascunho é refeito do zero e a promoção recopia tudo. O `TRUNCATE` confirma a transação no MySQL, então a gravação do rascunho em si não é atômica.
- **Testes parciais**: os testes da carga usam banco simulado, então não validam os `INSERT` contra o esquema real.
- **`run.sh` sempre promove** e mistura caminhos do venv de Windows e Linux.
- **Mapa base externo**: depende do OpenFreeMap, o que impede o mapa offline (RF09).

## Roadmap

Em ordem de prioridade:

1. **Segurança**: trocar a senha que ficou no histórico; versionar o script de criação das tabelas; fazer o teste de cadastro apagar o usuário que cria.
2. **Carga**: refazer com o contorno do município e o arquivo do OSM; documentar a origem dos arquivos; fixar versões das dependências; testar a carga contra um MySQL real.
3. **Mapa em escala**: guardar os tiles fora da memória (hoje um reinício refaz o pré-aquecimento) e avaliar PostGIS (`ST_AsMVT`).
4. **Confiança**: comparar as fontes de polígono e preencher os campos de confiança (RF06); gerar `fila_conferencia.csv` (RF07).
5. **Estatísticas**: mediana, densidade e % em construção (RF08), com fonte, método e limitação (RNF07); baixar as malhas oficiais (RF02).
6. **API**: `response_model` em todas as rotas; voltar a servir os endereços sem prédio ou tirar a opção do painel.
7. **Mapa**: cor por faixa de área, agrupamento de endereços e modo offline com mapa base próprio (RF09).
8. **Publicação**: abrir o mapa para usuários externos (RF10), com Docker Compose e revisão da licença ODbL.

## Estrutura do repositório

```
backend/                 API FastAPI (o frontend nunca acessa o MySQL direto)
  main.py                rotas, GZip, CORS, geração e pré-aquecimento dos tiles
  db.py                  conexões, filtros, consultas e totais
  overview.py            grades de densidade do zoom afastado
  tile_cache.py          cache em memória dos tiles
  auth.py                hash bcrypt, cadastro, login e JWT
  schemas.py             contratos Pydantic
  config.py              variáveis de ambiente, SRID 4674, JWT
  tests/test_api.py      testes do backend
  requirements.txt       dependências Python
frontend/                React + Vite + TypeScript + MapLibre GL
  src/App.tsx            sessão, mapa, seleção, tema, legenda, URL e avisos
  src/mapLayers.ts       mapa base, camadas e filtros do MapLibre
  src/mapTiles.ts        níveis de zoom, URLs com versão, cores e contagens
  src/components/        AuthBox, SearchBox, LayersPanel, BuildingCard, MapControls, Icon
  src/Report.tsx         relatório e exportação em PDF
  src/session.ts         token no localStorage e cabeçalho Authorization
  src/constants.ts       tipos de uso: ordem, nomes, cores e altura
  src/format.ts          textos, números e áreas em pt-BR
  src/index.css          estilos, temas, layout de celular e impressão
  src/main.tsx           ponto de entrada; configura o worker do MapLibre à mão (sem isso, o Vite
                         não empacota o worker e o mapa abre em branco)
  tests/                 testes node:test
importacao/              carga: arquivos → ligação endereço–prédio → rascunho → produção
  import_data.py         comando da carga (chama cli.py)
  cli.py                 opção --promover e checagem de DB_NAME / DB_NAME_STAGE
  config.py              caminhos dos dados, tolerância, lista de tabelas
  fontes.py              lê os GeoJSON e recorta no município
  espacial.py            liga endereço a prédio
  predios.py             monta os prédios (Overture, depois OSM)
  classificacao.py       escolhe o tipo de uso
  registros.py           transforma o resultado em linhas para INSERT
  banco.py               transação com commit e rollback
  stage.py               grava o rascunho e calcula AGG_BAIRRO_TIPO
  producao.py            copia o rascunho para produção
  conftest.py, test/     testes da carga
scripts/
  run.sh                 importa, promove e sobe backend e frontend
  fetch_osm_buildings.py baixa prédios do OSM (API Overpass)
docs/                    plano do semestre, fontes, receitas e diários de bordo
  modelo-dados.puml      diagrama do banco (PlantUML)
data/raw/                arquivos de dados (fora do Git)
```
