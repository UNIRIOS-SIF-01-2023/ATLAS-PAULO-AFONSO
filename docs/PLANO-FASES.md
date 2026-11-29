# Plano de fases — um semestre

> **Plano do semestre, escrito antes do código.** O código seguiu outro caminho em vários pontos: veja [README → Plano original e implementação](../README.md#plano-original-e-implementação). As receitas citadas (R01 a R22) estão em [`RECEITAS.md`](./RECEITAS.md).

Plano para 4 a 8 estudantes em ~16 semanas.

## Visão geral

| Fase | Semanas | Nome | Entrega |
|---|---|---|---|
| F0 | 1–2 | Preparação | "Mapa zero": limite do município e setores sobre o satélite |
| F1 | 3–4 | Endereços (CNEFE) | Camada de endereços, tabela por espécie e escolha do recorte |
| F2 | 5–7 | Edificações | Camada de edificações com `area_m2` e comparação das fontes |
| F3 | 8–10 | Cruzamento e estatísticas | `atlas_pa.gpkg`, tabela por recorte e fila de conferência |
| F4 | 11–13 | Mapa interativo | `mapa/index.html` |
| F5 | 14–15 | Relatório | Banner, relatório e pacote para refazer o trabalho |
| F6 | 16 | Apresentação | Apresentação pública e retrospectiva |

## Papéis

| Papel | Pessoas | O que faz |
|---|---|---|
| Coordenação | 1 | Cronograma, atas, diário de bordo, contato com o orientador |
| Dados | 1–2 | Download das bases, pastas e backup |
| SIG (QGIS) | 2 | Limpeza, recortes, junções espaciais, mapas |
| Análise | 1–2 | Tabelas, estatísticas, conferência por amostra, comparação com o Censo |
| Comunicação | 1 | Mapa web, banner, texto final, apresentação |

Com 4 pessoas, junte Dados com Análise e SIG com Comunicação.

## Rotina

- Reunião semanal de 1 h: o que foi feito, o que travou, o que vem depois.
- Diário de bordo semanal ([modelo](./DIARIO-MODELO.md)). Ele vira o relatório final.
- Uma fase só fecha depois que o orientador confere o critério de conclusão.
- O banner fica pronto 2 semanas antes do evento. A F5 é a folga do projeto.

---

## F0 — Preparação (semanas 1–2)

**Objetivo**: todos com o ambiente pronto e os conceitos básicos entendidos.

1. Instalar o QGIS LTR com os plugins QuickMapServices, qgis2web e DataPlotly.
2. Oficina interna de 2 h: camadas, CRS, formatos e as 5 etapas do método.
3. Criar as pastas (`dados-brutos/`, `dados-processados/`, `mapa/`, `docs/`) e o drive da equipe. Definir papéis, a licença do material (sugestão: CC BY 4.0) e onde publicar.
4. Adicionar a imagem de satélite Esri World Imagery.
5. Baixar os setores (R03), filtrar o município e gerar o limite (R10). Anotar o bbox real.

**Entrega**: "mapa zero". **Pronto quando**: todos conseguem refazer o mapa zero na própria máquina.

## F1 — Endereços (semanas 3–4)

**Objetivo**: endereços carregados e classificados; recorte escolhido.

1. Baixar o CNEFE (R01) e o dicionário (R02). Ler o dicionário em grupo.
2. Importar no QGIS (R09) e fazer um mapa por espécie.
3. Contar endereços por setor (R14).
4. Verificar se há bairros oficiais: filtrar `CD_MUN = 2924009` na malha de bairros (R04).
   - **Se houver**: usar os bairros como recorte.
   - **Se não houver (plano B)**: usar setores censitários, agrupados quando fizer sentido, com nomes de bairro locais marcados como "delimitação não oficial".

**Entrega**: camada `enderecos_cnefe`, tabela por espécie e decisão de recorte no diário. **Pronto quando**: o total de endereços está documentado e o mapa por espécie foi apresentado.

## F2 — Edificações (semanas 5–7)

**Objetivo**: camada de edificações limpa, com área e fonte principal escolhida.

1. Baixar o Overture pelo bbox real (R06) e corrigir a codificação (R08).
2. Baixar o Google Open Buildings v3 (R07); se o arquivo for grande, filtrar com DuckDB (R15).
3. Comparar as duas fontes em 2 bairros: contagem, sobreposição no satélite e o que uma vê e a outra não. Registrar em uma página.
4. Escolher a fonte principal; a outra serve para conferência.
5. Recortar no limite (R11), remover polígonos com menos de 10 m², calcular `area_m2` (R12) e fazer o histograma (R16).

**Entrega**: camada `edificacoes`, comparação das fontes e histograma. **Pronto quando**: o total do município está fechado, a mediana de área é plausível (~112 m² no piloto) e a escolha da fonte está no diário.

## F3 — Cruzamento e estatísticas (semanas 8–10)

**Objetivo**: ligar endereços a edificações, medir a confiança e montar a tabela por recorte.

1. Junção pelo vizinho mais próximo (R13): começar com 25 m, testar 50 m e documentar o raio escolhido. Meta: pelo menos 85% (piloto: 93%).
2. Ver onde ficam os não ligados (zona rural? condomínio novo? dado antigo?). Isso também é resultado.
3. Preencher os campos de confiança (R21, R22) e exportar `fila_conferencia.csv`.
4. Montar a tabela por recorte (R14): edificações, área somada, mediana, edificações/km², endereços por edificação e % em construção.
5. Comparar com o Censo (R05). Diferenças grandes viram nota no relatório.
6. Conferir 30 edificações sorteadas por recorte no satélite, registrar a taxa de acerto e marcar `nivel_verificacao = 'conferido_tela'`.
7. Se houver ida a campo: começar pelo topo da fila, tirar foto, anotar `pavimentos_observados` e marcar `conferido_campo`.

**Entrega**: `atlas_pa.gpkg`, tabela em CSV e fila de conferência. **Pronto quando**: a conferência por amostra está documentada, a taxa de ligação está publicada com o raio e todos os prédios têm campos de confiança.

## F4 — Mapa interativo (semanas 11–13)

**Objetivo**: publicar o mapa.

1. Definir cores: densidade por recorte, prédios por faixa de área e endereços agrupados.
2. Simplificar para a web (R19).
3. Exportar com qgis2web (R17) ou folium (R18).
4. Colocar a linha de créditos no rodapé (R20).
5. Testar com 3 pessoas de fora da equipe e anotar onde travam.

**Entrega**: `mapa/index.html` funcionando sem internet. **Pronto quando**: abre numa máquina limpa, com legenda, camadas e créditos, e tem menos de 60 MB (meta: 25 MB).

## F5 — Relatório (semanas 14–15)

**Objetivo**: números finais com limitações claras e material de divulgação.

1. Escrever a seção "o que estes números NÃO dizem": pegada não é área construída, polígono não é terreno, a detecção automática erra, o CNEFE é de 2022, a ligação é aproximada. Incluir a confiança das fontes e a taxa de concordância.
2. Fazer banner ou slides no padrão da instituição.
3. Transformar o diário em relatório de extensão.
4. Empacotar `atlas_pa.gpkg`, CSVs, mapa e a lista das receitas usadas, na ordem.

**Pronto quando**: o orientador aprova e toda estatística tem fonte, método e limitação.

## F6 — Apresentação (semana 16)

Apresentação de ~15 min com o mapa ao vivo, retrospectiva da equipe e publicação do pacote. **Pronto quando**: o material foi entregue à instituição e a retrospectiva está no diário.

---

## Se algo der errado

| Problema | Sinal | Plano B |
|---|---|---|
| Não há bairros do IBGE | O filtro da R04 volta vazio | Usar setores com nomes locais (decisão da F1) |
| Site do IBGE instável | Downloads não terminam | Baixar tudo nas primeiras fases e guardar no drive |
| Arquivo do Google grande demais | O computador trava | DuckDB (R15), laboratório da instituição ou GeoParquet do source.coop |
| Fontes de prédios muito diferentes | Contagens distantes nos bairros de teste | A comparação da F2 decide; a diferença vira achado |
| Mapa pesado | Mais de 60 MB ou navegador trava | Simplificar mais (R19): pontos no zoom baixo, menos casas decimais |
| Semestre mais curto | Atraso de 2 semanas ou mais | Entrega mínima: fechar a F3, mapa simples (R18 com 1 camada) e relatório curto |
| Alguém sai da equipe | Papel sem dono | As receitas permitem que outra pessoa continue |

## Cuidados em todas as fases

- **Não usar**: Google Maps/Street View como fonte, base DNE dos Correios e Mapillary. Ver [`FONTES.md`](./FONTES.md).
- **Privacidade**: nenhum dado pessoal; fotos sem rostos nem placas.
- **Método**: usar mediana, não média; todo número com fonte, método e limitação; decisões no diário.
