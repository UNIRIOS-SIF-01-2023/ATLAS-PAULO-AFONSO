# Fontes de dados

> **Plano do semestre, escrito antes do código.** O código seguiu outro caminho em vários pontos: veja [README → Plano original e implementação](../README.md#plano-original-e-implementação). Como baixar cada fonte: [`RECEITAS.md`](./RECEITAS.md).

Todas gratuitas. Links conferidos em 02/08/2026.

## Resumo

| Fonte | O que fornece | Licença | Receita |
|---|---|---|---|
| CNEFE / Censo 2022 (IBGE) | Todos os endereços, com coordenada, CEP e espécie | Pública (IBGE) | R01, R09 |
| Dicionário do CNEFE | O que significa cada coluna e código | Pública | R02 |
| Setores censitários 2022 | Polígonos dos setores da Bahia | Pública | R03, R10 |
| Bairros 2022 | Polígonos e estatísticas de bairros, onde houver | Pública | R04 |
| Agregados por setor 2022 | Domicílios e moradores por setor | Pública | R05 |
| Overture Maps (buildings) | Polígonos de edificações | ODbL | R06, R08 |
| Google Open Buildings v3 | Polígonos com área e confiança | CC BY 4.0 ou ODbL | R07, R15 |
| Open Buildings 2.5D Temporal | Altura e presença por ano, 2016–2023 (raster) | CC BY 4.0 ou ODbL | — |
| Esri World Imagery | Imagem de satélite para conferência | Uso como fundo, com crédito | F0 |
| OpenStreetMap | Ruas e nomes de logradouros | ODbL | — |
| IBGE Cidades | Números oficiais do município | Pública | consulta direta |

## Detalhes

### CNEFE (Censo 2022, IBGE)

Todos os endereços visitados no Censo 2022, com coordenada, setor, quadra, face, CEP e espécie.

- Arquivo do município (1,7 MB):
  `https://ftp.ibge.gov.br/Cadastro_Nacional_de_Enderecos_para_Fins_Estatisticos/Censo_Demografico_2022/Arquivos_CNEFE/CSV/Municipio/29_BA/2924009_PAULO_AFONSO.zip`
  (há versão GeoJSON na pasta `GeoJSON/` do mesmo caminho)
- Dicionário (ler antes de usar):
  `https://ftp.ibge.gov.br/Cadastro_Nacional_de_Enderecos_para_Fins_Estatisticos/Censo_Demografico_2022/Arquivos_CNEFE/CSV/Dicionario_CNEFE_Censo_2022.xls`
- Cuidados: o CSV usa `;` como separador. Confira no dicionário os nomes das colunas. Construções depois de 2022 não aparecem.
- Substitui a base dos Correios, que é paga: o CEP já vem aqui.

### Setores censitários 2022 (IBGE)

- Arquivo da Bahia (GeoPackage, 111 MB):
  `https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/setores/gpkg/UF/BA/BA_setores_CD2022.gpkg`
  (também em `shp/` e `kml/`)
- Uso: filtrar `CD_MUN = '2924009'` e juntar os setores para obter o limite do município (R10). É o recorte de reserva se não houver bairros.
- Cuidado: o arquivo é grande. Baixe uma vez e guarde só o recorte do município.

### Bairros 2022 (IBGE)

- Malha da Bahia (Shapefile, 1,1 MB):
  `https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/bairros/shp/UF/BA_bairros_CD2022.zip`
- Estatísticas por bairro (CSV, Brasil inteiro):
  `https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Bairro_csv/`
- Malha com atributos (alternativa): `https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/malha_com_atributos/bairros/shp/BR/`
- **Atenção**: o IBGE só publica bairros de cidades que os delimitaram oficialmente. Não se sabe se Paulo Afonso tem. Verificar na Fase 1 (filtrar `CD_MUN = 2924009`). Se não tiver, ver o plano B em [`PLANO-FASES.md`](./PLANO-FASES.md).

### Agregados por setor 2022 (IBGE)

- CSVs por tema (usar o tema "Básico"):
  `https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Setor_csv/`
- Dicionário: `dicionario_de_dados_agregados_por_setores_censitarios_*.xlsx`, na pasta acima.
- Uso: juntar à malha pelo código do setor e comparar endereços do CNEFE com domicílios do Censo.

### Overture Maps (buildings)

- Base mundial de polígonos de edificações. Junta Microsoft, OpenStreetMap, Esri e outros; parte tem altura.
- Acesso: programa de linha de comando oficial (`https://docs.overturemaps.org/`), receita R06.
- Licença ODbL: dar crédito a "Overture Maps Foundation / © OpenStreetMap contributors" e manter os derivados abertos.
- Cuidado: no Windows em português, o arquivo sai em cp1252 e quebra leitores UTF-8. Aplique a receita R08 logo depois.

### Google Open Buildings v3

- Polígonos detectados em imagens de satélite, com `area_in_meters` e `confidence`.
- Download sem cadastro: mapa em `https://sites.research.google/open-buildings/` (clique na região) ou link direto:
  `https://storage.googleapis.com/open-buildings-data/v3/polygons_s2_level_4_gzip/{CELULA}_buildings.csv.gz`
- Formato: CSV compactado por célula S2 nível 4, com `latitude, longitude, area_in_meters, confidence, geometry` (WKT) e `full_plus_code`.
- Cuidado: o arquivo pode ter gigabytes. Filtre pelo bbox antes de abrir no QGIS (R15). Use e informe o `confidence`.
- Licença: escolha CC BY 4.0 **ou** ODbL e use a mesma em todo o pacote.

### Google Open Buildings 2.5D Temporal (opcional)

- Rasters por ano (2016–2023) com presença, contagem e altura de edificações (~4 m de resolução).
- Acesso: `https://sites.research.google/gr/open-buildings/temporal/` (download direto, sem Earth Engine).
- Limite: a altura separa térreo de sobrado, mas não conta andares. Nenhuma entrega depende desta fonte.

### Esri World Imagery (imagem de fundo)

- Satélite para conferência visual, adicionado no QGIS por QuickMapServices ou pelo link XYZ:
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}`
- Regras: mostrar o crédito "Esri, Maxar, Earthstar Geographics" e usar só como fundo, não para desenhar dados em massa.
- Limite: em parte do interior da Bahia não há zoom máximo; concentre a conferência na área urbana.

### OpenStreetMap (apoio)

- Ruas, nomes de logradouros e lugares, para apoio e rótulos. Extratos regionais na Geofabrik (`https://download.geofabrik.de/`, região Nordeste).
- Licença ODbL: crédito "© OpenStreetMap contributors".

### IBGE Cidades

- `https://www.ibge.gov.br/cidades-e-estados/ba/paulo-afonso.html`: população de 112.870 (Censo 2022), área e outros números oficiais.

### Fontes comunitárias (avançado)

- Cópias em GeoParquet do Google Open Buildings (`https://source.coop/cholmes/google-open-buildings`) e da base Google+Microsoft da VIDA (`https://source.coop/vida/google-microsoft-open-buildings`), consultáveis pelo DuckDB direto na nuvem. São mantidas pela comunidade: use como atalho, nunca como fonte citada.

## Fontes que não usamos

| Fonte | Situação | Motivo |
|---|---|---|
| Google Maps / Street View | **Proibida** | Os termos de uso proíbem desenhar contornos, extrair dados e baixar em massa. Não confundir com o Open Buildings, que tem licença aberta |
| DNE (Correios) | Paga | O CEP já vem no CNEFE |
| Mapillary | Evitar | Licença CC BY-SA: todo derivado herda a licença. Prefira fotos da equipe |
| Google Earth Engine | Desnecessária | Exige cadastro, e nada no projeto depende dela |

## Crédito pronto para rodapé

> Fontes: IBGE — Censo Demográfico 2022 (CNEFE, malhas territoriais e agregados); Overture Maps Foundation / © OpenStreetMap contributors (ODbL); Google Research — Open Buildings v3 (CC BY 4.0); basemap Esri, Maxar, Earthstar Geographics. Elaboração: Atlas Urbano de Paulo Afonso — projeto de extensão universitária, 2026. Pegada de telhado não equivale a área construída; ver notas de método.
