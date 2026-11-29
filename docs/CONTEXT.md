# Atlas Urbano de Paulo Afonso — glossário e convenções

> **Plano do semestre, escrito antes do código.** O código seguiu outro caminho em vários pontos: veja [README → Plano original e implementação](../README.md#plano-original-e-implementação). Outros documentos do plano: [concepção](./CONCEPCAO.md), [fases](./PLANO-FASES.md), [fontes](./FONTES.md) e [receitas](./RECEITAS.md).

## Identificação

| Campo | Valor |
|---|---|
| Natureza | Projeto de extensão universitária |
| Duração | 1 semestre (~16 semanas) |
| Equipe | 4 a 8 estudantes + orientador(a) |
| Cidade | Paulo Afonso/BA, código IBGE 2924009 |
| População | 112.870 habitantes (Censo 2022) |
| Custo | R$ 0,00 |

**É** um retrato aberto da cidade: quantas edificações existem, de que tamanho, onde estão e que tipos de endereço há.

**Não é** base oficial. Não trata de terrenos, não usa dados pessoais e não serve para decisões administrativas.

## Glossário

- **Edificação**: qualquer construção (casa, prédio, galpão, escola). É o que o satélite enxerga.
- **Pegada de telhado (footprint)**: o polígono do telhado visto de cima. É o que o projeto mede. Não chame de "área do imóvel".
- **Área construída**: soma da área de todos os andares. Não dá para ver de cima: um sobrado de 200 m² pode ter 100 m² de telhado. Confundir com pegada de telhado é o erro nº 1.
- **Endereço**: ponto do CNEFE com rua, número, CEP e espécie. Um prédio pode ter um telhado e dezenas de endereços.
- **Espécie (CNEFE)**: tipo do endereço: domicílio particular, domicílio coletivo, estabelecimento (agropecuário, ensino, saúde, religioso, outros) ou edificação em construção. Os códigos estão no dicionário do IBGE (receita R02).
- **Setor censitário**: a menor área de coleta do IBGE, com polígono oficial. Sempre existe, por isso é o recorte garantido.
- **Quadra e face**: a quadra é o quarteirão; a face é um lado dele.
- **Bairro**: área com nome local. O IBGE só publica bairros de cidades que os delimitaram oficialmente; para Paulo Afonso, isso precisa ser verificado (Fase 1).
- **CEP**: a base dos Correios é paga, mas o CEP de cada endereço já vem de graça no CNEFE.
- **Geocodificação**: transformar endereço em coordenada. O CNEFE já vem com coordenadas; o trabalho é só conferir.
- **Junção espacial**: relacionar duas camadas pela posição (ex.: "qual endereço fica mais perto deste prédio?"). É o centro da Fase 3.
- **Concordância entre fontes**: se Overture e Google desenham o mesmo prédio no mesmo lugar: `concordam`, `divergem` ou `so_uma_fonte`.
- **Nível de verificação**: quem já conferiu o prédio: `automatico` (ninguém), `conferido_tela` (no satélite) ou `conferido_campo` (visitado, com foto). Só o último permite falar em certeza.
- **Fila de conferência**: lista de prédios ordenada por `prioridade_campo` (soma de sinais de alerta). Mostra onde vale a pena visitar.
- **Célula S2**: divisão do globo usada pelo Google Open Buildings nos downloads. Paulo Afonso cabe numa célula de nível 4.
- **Bbox**: retângulo (oeste, sul, leste, norte, em graus) usado para recortar downloads. Os dos exemplos são aproximados.
- **Imagem de fundo (basemap)**: satélite ou mapa de ruas usado só para olhar e conferir, nunca para desenhar dados em cima.

**Sistemas de coordenadas (CRS)**:

- **EPSG:4674** (SIRGAS 2000): padrão brasileiro, usado para guardar os dados.
- **EPSG:31984** (UTM 24S): em metros, usado para medir área e distância.
- **EPSG:3857** (Web Mercator): usado pelos mapas web; o QGIS converte sozinho.

**Formatos**:

- **CSV**: tabela em texto; vira pontos se tiver latitude e longitude.
- **GeoJSON**: dados geográficos em texto, bom para web; sempre UTF-8.
- **GeoPackage (GPKG)**: arquivo único com várias camadas; formato de trabalho do projeto.
- **Shapefile (SHP)**: formato antigo do IBGE, com vários arquivos por camada; converter para GPKG.
- **GeoParquet**: formato para bases enormes; só na trilha avançada.

**Licenças**:

- **IBGE**: uso livre, citando fonte e ano.
- **ODbL** (Overture, OSM): exige atribuição e que bases derivadas usem a mesma licença.
- **CC BY 4.0** (Google Open Buildings, à escolha): exige só atribuição.
- **CC BY-SA** (Mapillary): todo derivado herda a licença; por isso, evitar.

## Convenções da equipe

1. Guardar tudo em EPSG:4674. Medir área e distância sempre em EPSG:31984, nunca em graus.
2. Nomes de camada fixos: `limite_municipal`, `setores_2022`, `bairros`, `enderecos_cnefe`, `edificacoes`, `edificacoes_enderecadas`.
3. Pastas separadas: `dados-brutos/` (como baixado, nunca editar) e `dados-processados/` (o que a equipe gerou).
4. Arquivos com data no nome: `AAAA-MM-DD_descricao` (ex.: `2026-08-15_edificacoes_overture_utf8.geojson`).
5. Sempre UTF-8, com cuidado extra no Windows em português (receita R08).
6. Toda decisão vai para o diário de bordo (modelo em [`DIARIO-MODELO.md`](./DIARIO-MODELO.md)): fonte escolhida, raio da junção, o que ficou de fora e por quê.
7. Todo número publicado vem com fonte, método e limitação.
8. A camada `edificacoes` sempre tem `confianca_fonte`, `concordancia_fontes`, `nivel_verificacao` e `prioridade_campo` (receitas R21 e R22). Os limites usados (raio, 60% de sobreposição, pesos) são registrados no diário.

## Números de referência

- **Estudo piloto** (um bairro de ~1,75 km²): ~1.100 edificações, ~640 por km², telhado mediano de ~112 m² e 93% dos endereços ligados a uma edificação. Se os resultados fugirem muito disso, investigue.
- **Expectativa para o município**: 30 a 60 mil edificações (confirmar na Fase 2).
- **Metas**: pelo menos 85% de ligação endereço–edificação e 30 edificações conferidas no satélite por recorte.
