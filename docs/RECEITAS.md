# Receitas — passo a passo

> **Plano do semestre, escrito antes do código.** O código seguiu outro caminho em vários pontos: veja [README → Plano original e implementação](../README.md#plano-original-e-implementação). As fases em [`PLANO-FASES.md`](./PLANO-FASES.md) citam estas receitas pelo número. Links e licenças em [`FONTES.md`](./FONTES.md).

Cada receita diz o objetivo, os passos, o resultado esperado e os erros comuns.

> **Sobre o bbox**: os valores `-38.35,-9.55,-38.05,-9.30` dos exemplos são aproximados. Pegue o bbox real do limite do município (R10): clique direito na camada `limite_municipal` → Propriedades → Informação → Extensão.

---

## A. Downloads

### R01 — Baixar o CNEFE do município

Todos os endereços de Paulo Afonso.

```
curl -L -o dados-brutos/2924009_PAULO_AFONSO.zip "https://ftp.ibge.gov.br/Cadastro_Nacional_de_Enderecos_para_Fins_Estatisticos/Censo_Demografico_2022/Arquivos_CNEFE/CSV/Municipio/29_BA/2924009_PAULO_AFONSO.zip"
```

Descompacte dentro de `dados-brutos/`.

- **Resultado**: zip de ~1,7 MB com um CSV de dezenas de milhares de linhas (uma por endereço).
- **Erro comum**: o site do IBGE cai às vezes. Tente mais tarde; por isso baixamos tudo cedo e guardamos no drive.

### R02 — Baixar o dicionário do CNEFE

Explica cada coluna e cada código de espécie.

```
curl -L -o dados-brutos/Dicionario_CNEFE_Censo_2022.xls "https://ftp.ibge.gov.br/Cadastro_Nacional_de_Enderecos_para_Fins_Estatisticos/Censo_Demografico_2022/Arquivos_CNEFE/CSV/Dicionario_CNEFE_Censo_2022.xls"
```

Abra no LibreOffice ou Excel e leia **antes** de importar o CSV.

- **Erro comum**: adivinhar o nome das colunas. Não adivinhe.

### R03 — Baixar os setores censitários da Bahia

Polígonos oficiais dos setores (base do limite do município e do plano B).

```
curl -L -o dados-brutos/BA_setores_CD2022.gpkg "https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/setores/gpkg/UF/BA/BA_setores_CD2022.gpkg"
```

- **Resultado**: GeoPackage de ~111 MB (Bahia inteira).
- **Erro comum**: abrir tudo e travar o computador. Aplique o filtro da R10 logo ao abrir.

### R04 — Baixar os bairros da Bahia

Verificar se Paulo Afonso tem bairros oficiais do IBGE.

```
curl -L -o dados-brutos/BA_bairros_CD2022.zip "https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/bairros/shp/UF/BA_bairros_CD2022.zip"
```

Descompacte, abra no QGIS e filtre (`Ctrl+F` na camada): `"CD_MUN" = '2924009'`. Para as estatísticas por bairro, baixe o tema Básico em `https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Bairro_csv/`.

- **Resultado**: os bairros de Paulo Afonso (usar como recorte) **ou** nada (usar o plano B do PLANO-FASES).
- **Erro comum**: concluir que não há bairros por erro no filtro. Confira se o campo se chama mesmo `CD_MUN`.

### R05 — Baixar os agregados por setor

Domicílios e moradores por setor, para comparar com o Censo.

Em `https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Setor_csv/`, baixe o tema **Básico** e o dicionário (`dicionario_de_dados_agregados_por_setores_censitarios_*.xlsx`, na pasta de cima). Fique só com as linhas cujo código de setor começa com `2924009`.

- **Resultado**: CSV com uma linha por setor do município.
- **Erro comum**: juntar pelo nome. A chave é o código do setor (confira o nome do campo no dicionário).

### R06 — Baixar os prédios do Overture Maps

Requer Python 3.

```
pip install overturemaps
overturemaps download --bbox=-38.35,-9.55,-38.05,-9.30 -f geojson --type=building -o dados-brutos/edificacoes_overture.geojson
```

Troque o bbox aproximado pelo real (R10).

- **Resultado**: GeoJSON com dezenas de milhares de polígonos.
- **Erro comum**: no Windows em português o arquivo sai em cp1252 e quebra o QGIS. Aplique a R08 logo depois.

### R07 — Baixar o Google Open Buildings v3

Segunda fonte de prédios, com `area_in_meters` e `confidence`.

Em `https://sites.research.google/open-buildings/`, abra o painel de download, clique em Paulo Afonso e baixe o CSV da célula. Ou, sabendo o nome da célula:

```
curl -L -o dados-brutos/CELULA_buildings.csv.gz "https://storage.googleapis.com/open-buildings-data/v3/polygons_s2_level_4_gzip/CELULA_buildings.csv.gz"
```

- **Resultado**: CSV compactado que pode ter **gigabytes**.
- **Erro comum**: abrir o CSV inteiro no QGIS ou Excel. Filtre antes com a R15 ou use o GeoParquet do source.coop.

---

## B. Conversão e limpeza

### R08 — Corrigir a codificação cp1252 para UTF-8

Conserta o GeoJSON do Overture gerado no Windows em português.

```
python -c "open('dados-processados/edificacoes_overture_utf8.geojson','w',encoding='utf-8').write(open('dados-brutos/edificacoes_overture.geojson',encoding='cp1252').read())"
```

- **Resultado**: arquivo novo que abre no QGIS sem erro.
- **Erro comum**: sobrescrever o original, ou converter duas vezes (estraga os acentos). Sempre parta do arquivo bruto.

### R09 — Importar o CNEFE no QGIS

`Camada → Adicionar camada → Adicionar camada de texto delimitado`. Use separador `;`, codificação UTF-8, X = longitude, Y = latitude (nomes exatos no dicionário) e CRS EPSG:4674. Salve como `enderecos_cnefe` no GeoPackage.

- **Resultado**: pontos cobrindo a cidade e a zona rural.
- **Erro comum**: trocar X e Y (a cidade aparece no oceano Índico). X é a longitude, negativa (~ -38).

### R10 — Gerar o limite do município

1. Abra `BA_setores_CD2022.gpkg` no QGIS.
2. Filtre `"CD_MUN" = '2924009'` e salve como `setores_2022`.
3. `Vetor → Ferramentas de geoprocessamento → Dissolver` sobre `setores_2022`; salve como `limite_municipal`.
4. Anote o bbox real: clique direito em `limite_municipal` → Propriedades → Informação → Extensão.

- **Erro comum**: filtrar com número. O campo é texto: use aspas simples no valor.

### R11 — Recortar os prédios pelo limite

`Vetor → Ferramentas de geoprocessamento → Recortar`, com a camada de prédios como entrada e `limite_municipal` como sobreposição. Salve como `edificacoes`.

- **Resultado**: só os prédios do município, sem os das cidades vizinhas.
- **Erro comum**: apagar o original. O recorte é um arquivo novo em `dados-processados/`.

### R12 — Calcular a área do telhado em m²

1. `Processamento → Caixa de ferramentas → Reprojetar camada` para **EPSG:31984**.
2. Na camada nova, `Calculadora de campo` → campo `area_m2` (decimal) → expressão `$area`.
3. Remova os polígonos com `area_m2 < 10` e anote quantos saíram.

- **Resultado**: mediana perto de 100 m² (piloto: 112 m²).
- **Erro comum**: calcular `$area` em graus (EPSG:4674). Os números ficam minúsculos. Reprojete antes.

---

## C. Análise

### R13 — Ligar endereços a prédios

`Processamento → Caixa de ferramentas → Unir atributos pelo vizinho mais próximo`: base `edificacoes`, junção `enderecos_cnefe`, distância máxima 25 m (teste também 50 m), 1 vizinho. Salve como `edificacoes_enderecadas`. Taxa = prédios com endereço ÷ total.

- **Resultado**: pelo menos 85% na área urbana (piloto: 93%).
- **Erro comum**: não anotar o raio usado. Ele muda o resultado; registre no diário e no relatório. Lembre que um prédio pode ter vários endereços.

### R14 — Estatísticas por recorte

- `Contar pontos no polígono`: endereços por recorte, no total e por espécie.
- `Unir atributos por localização (resumo)`: contagem, soma e mediana de `area_m2` por recorte.
- Calculadora de campo no recorte (em EPSG:31984): `edif_km2 = contagem / ($area / 1000000)`.
- Clique direito na camada → Exportar → CSV.

- **Resultado**: uma linha por recorte com edificações, área somada, mediana, edificações/km², endereços, endereços por edificação e % em construção.
- **Erro comum**: misturar bairro e setor. Escolha o recorte na F1 e mantenha.

### R15 — Filtrar o Google v3 com DuckDB (opcional)

Extrai só o bbox de um CSV enorme sem estourar a memória. Requer o DuckDB (`https://duckdb.org`).

```sql
INSTALL spatial; LOAD spatial;
CREATE TABLE ed AS
  SELECT * FROM read_csv_auto('dados-brutos/CELULA_buildings.csv.gz')
  WHERE longitude BETWEEN -38.35 AND -38.05
    AND latitude  BETWEEN  -9.55 AND  -9.30;
COPY (SELECT latitude, longitude, area_in_meters, confidence,
             ST_GeomFromText(geometry) AS geom
      FROM ed)
TO 'dados-processados/edificacoes_google.geojson'
WITH (FORMAT GDAL, DRIVER 'GeoJSON');
```

- **Erro comum**: esquecer `INSTALL spatial`, ou usar o bbox aproximado no resultado final.

### R16 — Histograma das áreas

Plugin **DataPlotly** → histograma → camada `edificacoes` → campo `area_m2` → eixo X de 0 a 500 m².

- **Resultado**: pico perto da mediana e cauda longa (galpões, escolas).
- **Erro comum**: publicar a média. A cauda longa distorce a média; use a mediana.

---

## D. Publicação

### R17 — Exportar o mapa com qgis2web

Plugin **qgis2web** → `Internet → qgis2web → Create web map` → motor **Leaflet**. Confira camadas, popups (`area_m2`, espécie) e agrupamento de endereços. Exporte para `mapa/`.

- **Resultado**: `index.html` que abre sem internet, com legenda e camadas.
- **Erro comum**: exportar sem simplificar (R19) e gerar centenas de MB; esquecer os créditos (R20).

### R18 — Mapa em Python (folium)

```python
# pip install folium
import folium
m = folium.Map(location=[-9.40, -38.22], zoom_start=13, tiles=None)
folium.TileLayer(
    tiles="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attr="Esri, Maxar, Earthstar Geographics", name="Satélite").add_to(m)
folium.GeoJson("dados-processados/edificacoes.geojson", name="Edificações").add_to(m)
folium.LayerControl().add_to(m)
m.save("mapa/index.html")
```

- **Erro comum**: carregar o GeoJSON completo. Use a versão simplificada (R19).

### R19 — Deixar o mapa leve

Meta: menos de 25 MB (limite: 60 MB).

- `Vetor → Ferramentas de geometria → Simplificar` (tolerância inicial 0,00001 grau).
- No zoom baixo, use `Centroides` no lugar dos polígonos.
- Agrupe os pontos de endereço (opção do qgis2web ou folium).
- Arredonde as coordenadas para 6 casas.

- **Erro comum**: simplificar demais. Confira 2 ou 3 quadras no zoom máximo.

### R20 — Checklist antes de publicar

1. Linha de créditos completa no rodapé (pronta em [`FONTES.md`](./FONTES.md)).
2. Licença do Open Buildings declarada (CC BY 4.0 **ou** ODbL, a mesma em tudo).
3. Nota "pegada de telhado não é área construída".
4. Taxa de ligação e raio da R13.
5. Data dos dados (Censo 2022; data do download dos prédios).
6. Nenhum dado pessoal nem endereço individual em destaque.

- **Erro comum**: creditar só o IBGE. As licenças do Overture, OSM e Google **exigem** crédito.

---

## E. Confiança e conferência de campo

### R21 — As duas fontes concordam?

Compara, prédio a prédio, se Overture e Google desenham a mesma coisa. Requer a fonte principal em `edificacoes` (com `area_m2`) e a secundária recortada (R11), **as duas em EPSG:31984**.

1. `Vetor → Ferramentas de geoprocessamento → Interseção`: entrada `edificacoes`, sobreposição a fonte secundária. Gera `intersecao`.
2. Em `intersecao`, calculadora de campo: `area_int` = `$area`.
3. `Unir atributos por localização (resumo)` em `edificacoes`, somando `area_int`. O QGIS chama o campo de algo como `area_int_sum`: renomeie para `area_sobreposta` ou ajuste a expressão abaixo.
4. Calculadora de campo em `edificacoes`, campo texto `concordancia_fontes`:
   ```
   CASE
     WHEN "area_sobreposta" IS NULL OR "area_sobreposta" = 0 THEN 'so_uma_fonte'
     WHEN "area_sobreposta" / "area_m2" >= 0.6 THEN 'concordam'
     ELSE 'divergem'
   END
   ```
   O limite de 60% é uma escolha de método: registre no diário e não mude no meio do projeto.

- **Resultado**: maioria `concordam` na área urbana; `so_uma_fonte` em anexos pequenos e obras novas; `divergem` onde uma fonte juntou casas geminadas.
- **Erro comum**: calcular em graus; não recortar a secundária antes; tratar o limite de 60% como verdade.

### R22 — Campos de confiança e fila de campo

Cria `confianca_fonte`, `nivel_verificacao` e `prioridade_campo` e exporta a lista do que vale visitar. Requer R12, R13 e R21.

1. Novos campos em `edificacoes`:
   - `confianca_fonte` (decimal): se a fonte principal for o Google, copie `confidence`; se for o Overture, deixe vazio.
   - `nivel_verificacao` (texto): comece com `'automatico'`.
   - `prioridade_campo` (inteiro).
2. Calculadora de campo em `prioridade_campo`, somando os sinais de alerta (troque os nomes entre `< >` pelos da sua camada; o código de "em construção" está no dicionário da R02):
   ```
   (CASE WHEN "concordancia_fontes" = 'so_uma_fonte' THEN 3
         WHEN "concordancia_fontes" = 'divergem'     THEN 2 ELSE 0 END)
   + (CASE WHEN "confianca_fonte" IS NOT NULL AND "confianca_fonte" < 0.75 THEN 2 ELSE 0 END)
   + (CASE WHEN "area_m2" > 600 OR "area_m2" < 15 THEN 1 ELSE 0 END)
   + (CASE WHEN <campo do endereço unido na R13> IS NULL THEN 1 ELSE 0 END)
   + (CASE WHEN <espécie do endereço unido> = <código "em construção"> THEN 1 ELSE 0 END)
   ```
3. Atualize a verificação: prédio conferido no satélite vira `'conferido_tela'`; visitado com foto vira `'conferido_campo'` (só este permite falar em certeza). Na visita, anote `pavimentos_observados`; então `area_construida_estimada = area_m2 * pavimentos_observados`, sempre marcada como estimativa.
4. Ordene por `prioridade_campo` (maior primeiro) e exporte `fila_conferencia.csv` com id, endereço, bairro, `area_m2` e `prioridade_campo`.

- **Resultado**: a maioria dos prédios com nota 0 ou 1; o topo da fila com centenas de casos, não milhares.
- **Erro comum**: tratar a nota como prova de erro (ela só ordena a dúvida); esquecer de atualizar `nivel_verificacao`; mudar os pesos sem registrar.
