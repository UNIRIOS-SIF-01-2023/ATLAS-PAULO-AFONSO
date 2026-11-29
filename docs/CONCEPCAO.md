# Atlas Urbano de Paulo Afonso — concepção

> **Plano do semestre, escrito antes do código.** O código seguiu outro caminho em vários pontos: veja [README → Plano original e implementação](../README.md#plano-original-e-implementação). Outros documentos do plano: [glossário](./CONTEXT.md), [fases](./PLANO-FASES.md), [fontes](./FONTES.md) e [receitas](./RECEITAS.md).

## Resumo

Projeto de extensão universitária. Em um semestre e sem custo, monta o primeiro retrato aberto do que está construído em Paulo Afonso/BA:

- quantas edificações existem, de que tamanho e onde;
- quantos endereços existem e de que tipo;
- como isso se distribui pelos bairros.

O resultado é público: mapa interativo, tabelas e um passo a passo que permite refazer e atualizar o trabalho.

## Por que fazer

O Brasil tem hoje dados abertos que antes não existiam: os endereços do Censo 2022, malhas territoriais detalhadas e bases de edificações detectadas em imagens de satélite. Quase nenhuma cidade média junta, confere e mostra esses dados de forma útil. O projeto faz isso para Paulo Afonso e, no caminho, ensina geoprocessamento e dados abertos aos estudantes.

Problemas que o projeto resolve:

1. Paulo Afonso não tem um inventário público das suas edificações e endereços.
2. Os dados existem, mas estão espalhados e nunca foram combinados para a cidade.
3. Sem saber onde estão as edificações, o planejamento de obras, saneamento, transporte e habitação fica no escuro.
4. Geoprocessamento parece caro e difícil; o projeto mostra que dá para fazer com custo zero.
5. Estudantes raramente trabalham com dados reais e impacto social.
6. Análises territoriais raramente explicam o método; aqui, qualquer pessoa pode refazer o trabalho.
7. Muita gente confunde o que os dados mostram: pegada de telhado não é área construída, e polígono do prédio não é terreno.

## Perguntas que o Atlas responde

1. Quantas edificações existem e onde?
2. De que tamanho são (pegada de telhado)?
3. Quantos endereços existem e de que espécie (domicílio, estabelecimento, em construção)?
4. Como os bairros se comparam em densidade, tamanho típico e endereços por edificação?
5. O que os dados abertos não enxergam, e qual a confiança de cada número?

## Público

Gestores municipais, pesquisadores, estudantes, jornalistas, organizações da sociedade civil e moradores que queiram conhecer a cidade.

## Objetivos

**Geral**: publicar o inventário aberto de edificações e endereços de Paulo Afonso, com estatísticas por bairro e mapa interativo, usando só dados públicos e ferramentas gratuitas.

**Específicos**:

1. Edificações com área de telhado calculada para 100% da área urbana.
2. Endereços do CNEFE classificados por espécie, com total do município.
3. Tabela por bairro ou setor: nº de edificações, área somada e mediana, edificações/km², endereços por edificação e % de endereços em construção.
4. Mapa interativo que abre em qualquer navegador, com o método documentado.
5. Campos de confiança em todas as edificações e uma fila de conferência de campo.

## O que fica de fora

- **Terrenos e limites de propriedade**: nenhuma fonte aberta mostra isso.
- **Uso fiscal ou administrativo**: o Atlas não serve para cobrança, fiscalização nem autuação.
- **Dados pessoais**: nenhum nome, CPF ou dado de morador.
- **Coleta porta a porta**: o trabalho é de escritório; idas a campo são opcionais e só para fotos.
- **Valor, preço ou renda dos imóveis.**

## Método

```
BAIXAR → LIMPAR → CRUZAR → AGREGAR → PUBLICAR
```

1. **Baixar**: CNEFE, malhas do IBGE, prédios do Overture e do Google Open Buildings.
2. **Limpar**: corrigir codificação, recortar no limite do município, remover polígonos com menos de 10 m², calcular `area_m2` em projeção métrica.
3. **Cruzar**: ligar cada edificação ao endereço mais próximo (raio documentado) e comparar as duas fontes de prédios.
4. **Agregar**: montar a tabela por bairro ou setor e conferir com os números do Censo.
5. **Publicar**: mapa, tabelas CSV, banner e relatório, sempre com fontes e limitações.

## Fontes e ferramentas

| Item | Escolha |
|---|---|
| Endereços | CNEFE / Censo 2022 (IBGE) |
| Recortes | Malhas do IBGE 2022 (setores; bairros, se houver) |
| Edificações | Overture Maps e Google Open Buildings v3, comparados |
| Imagem de fundo | Esri World Imagery |
| Ferramenta principal | QGIS LTR com os plugins QuickMapServices, qgis2web e DataPlotly |
| Opcional | Python + DuckDB, para bases grandes |

Detalhes e links em [`FONTES.md`](./FONTES.md).

## Ética e limitações

- **Não usar**: Google Maps e Street View (os termos proíbem extrair dados), base DNE dos Correios (paga; o CEP já vem no CNEFE) e Mapillary (licença que contamina os derivados).
- **Privacidade**: só dados públicos; fotos de campo sem rostos nem placas.
- **Honestidade**: pegada de telhado não é área construída; o polígono não é o terreno; a detecção automática erra; o CNEFE é de 2022. Todo número publicado vem com essa nota.

## Critérios de qualidade

1. 100% do perímetro urbano processado.
2. Pelo menos 85% dos endereços ligados a uma edificação (o estudo piloto chegou a 93%), com o raio documentado.
3. Pelo menos 30 edificações conferidas no satélite por recorte analisado.
4. Qualquer pessoa consegue refazer o resultado com o pacote e as receitas.
5. Toda estatística mostra fonte, método e limitação.
6. Campos de confiança em 100% das edificações publicadas.

## Equipe

| Nome | Função | Responsabilidades |
|---|---|---|
| Caio Lúcio | Coordenador | Cronograma, atas, diário de bordo, contato com o orientador |
| Arthur Henrique | Dados | Download das bases, pastas e backup |
| Luís Gustavo | Análise | Tabelas, estatísticas, conferência por amostra, comparação com o Censo |
| João Vitor | SIG (QGIS) | Limpeza, recortes, junções espaciais, mapas |
| Rafael Santos | SIG (QGIS) | Limpeza, recortes, junções espaciais, mapas |
| Elliton Luis | Comunicação | Mapa web, banner, texto final, apresentação |

## Entregas previstas

1. `atlas_pa.gpkg`: GeoPackage com todas as camadas.
2. Tabelas CSV: tabela por recorte, endereços por espécie e `fila_conferencia.csv`.
3. `mapa/index.html`: mapa que funciona sem internet.
4. Banner e relatório de extensão.
5. Apresentação pública com o mapa ao vivo.
