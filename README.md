# Analysis of Global AI Research Trends

[Explore the live dashboard](https://alphaaa-m.github.io/ai_research_openalex/) · [Download the seven-page PDF](https://github.com/alphaaa-m/ai_research_openalex/raw/refs/heads/main/report-gallery/ai-research-report.pdf) · [Download the Power BI report (.pbix)](https://github.com/alphaaa-m/ai_research_openalex/raw/refs/heads/main/ai_research.pbix)

How did publication patterns differ across six areas of AI from 2015 to 2025? This project follows 22,096 OpenAlex articles and reviews from title searches through a Python data pipeline, a seven-page Power BI report and an interactive web dashboard.

[![Overview from the original Power BI report](report-gallery/01-overview.png)](https://alphaaa-m.github.io/ai_research_openalex/)

## Explore the findings

| Question | Result in this sample |
| --- | --- |
| Which area had the most papers? | Deep learning had 4,515 papers, followed by machine learning with 4,460. |
| When did papers on AI agents appear? | 1,079 of 1,406 appeared in 2025 (76.7%). |
| How often did institutions collaborate internationally? | 4,748 of the 18,411 papers with known affiliation countries involved at least two countries (25.8%). |
| How skewed were citations? | Across 754,404 citations, the mean was 34.1 per paper and the median was 8. |
| How many papers were freely available? | OpenAlex marked 16,298 papers open (73.8%) and 5,798 closed. |

## Report gallery

The web dashboard follows the seven Power BI pages. The [report gallery](report-gallery/) contains a [PDF of the full report](report-gallery/ai-research-report.pdf) and full-resolution images rendered from the Power BI export.

| Page | Interactive dashboard | Power BI image |
| --- | --- | --- |
| 1 | [Overview](https://alphaaa-m.github.io/ai_research_openalex/#overview) | [View Overview](report-gallery/01-overview.png) |
| 2 | [Data Model](https://alphaaa-m.github.io/ai_research_openalex/#data-model) | [View Data Model](report-gallery/02-data-model.png) |
| 3 | [Publication Trends](https://alphaaa-m.github.io/ai_research_openalex/#publication-trends) | [View Publication Trends](report-gallery/03-publication-trends.png) |
| 4 | [Research Areas](https://alphaaa-m.github.io/ai_research_openalex/#research-areas) | [View Research Areas](report-gallery/04-research-areas.png) |
| 5 | [Collaboration](https://alphaaa-m.github.io/ai_research_openalex/#collaboration) | [View Collaboration](report-gallery/05-collaboration.png) |
| 6 | [Citations](https://alphaaa-m.github.io/ai_research_openalex/#citations) | [View Citations](report-gallery/06-citations.png) |
| 7 | [Access](https://alphaaa-m.github.io/ai_research_openalex/#access) | [View Access](report-gallery/07-access.png) |

On pages 3–7, use the dropdowns to filter the current page. Hover over a chart for details. Select a bar, tile or table row to filter related visuals. Hold Ctrl or Command to select several items in one chart. Click again or press Escape to clear a chart selection. **Reset filters** clears the current page.

**Explore papers** lets you search the selection, open a paper in OpenAlex or export a CSV. The web version runs in your browser. Download the PBIX to inspect the data model, DAX measures and native Power BI interactions.

## Data and methods

The [OpenAlex Works API](https://openalex.org/) supplied metadata in December 2026. The searches used English title terms for AI agents, large language models, explainable AI, computer vision, deep learning and machine learning. Three seeded rounds capped results per group at 800, 1,200 and 2,600. They returned 26,406 hits. Deduplication by Work ID removed 4,310 repeat entries. See the [collection manifest](data/manifest.json) for the queries, seeds and row counts.

Each paper has one reporting area based on the first matching group in the collection order. The third round preserved existing assignments. OpenAlex topics can overlap. Country pairs use institutional locations and count each unordered pair once per paper. Citation totals reflect the collection date, so newer papers have had less time to collect citations.

Title terms, sample caps, missing affiliation data and differences in metadata coverage across collection rounds limit generalization. Counts describe the sample. The 86.1% increase from 2024 to 2025 cannot establish the worldwide growth rate of AI research.

## Repository

| Path | Contents |
| --- | --- |
| [ai_research.pbix](ai_research.pbix) | Downloadable Power BI Desktop report with imported data, a calendar table and 28 DAX measures |
| [data/](data/) | Publications, paper–topic links, affiliations, country pairs and the collection manifest |
| [python/](python/) | Collection, cleaning and web data preparation scripts |
| [docs/](docs/) | GitHub Pages site using HTML, CSS and JavaScript with a compressed data snapshot |
| [report-gallery/](report-gallery/) | Seven original report pages in PNG format and the complete PDF |

## Run locally

From the project root, serve the included dashboard with Python 3.10 or newer.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Open [localhost:8000](http://127.0.0.1:8000/) in a modern browser with gzip DecompressionStream support. After editing the CSVs, run `python python/build_dashboard.py` and reload. GitHub Pages serves the checked-in `docs/` directory on `main`. Commit the rebuilt `docs/data/` directory, including its generated index, when publishing data changes.

The charts use a 47 KB compressed summary of all 22,096 papers. Topics, affiliations and sources load only on pages that need them. Paper titles load in batches as you scroll. Searching, sorting by title or ID, and exporting a CSV can fetch more batches. The browser reuses unchanged data files between visits when its cache is available.

For the full Power BI experience, download `ai_research.pbix` and open it in Power BI Desktop. To refresh on another machine, download the four CSVs and set **Transform data → Edit parameters → DataFolder** to the absolute path of their containing folder.

The original collection scripts use saved checkpoints by default. `python/pipeline.py` handles rounds one and two. `python/extend.py` appends the third round using the earlier 10,874-paper baseline. The repository includes the final CSVs for reproducible analysis. Repeating the historical collection requires the earlier baseline or checkpoints. Live API results can change.

## Credits

Analysis and dashboard by **Muneeb Ashraf**. [OpenAlex metadata](https://openalex.org/transparency) is available under CC0. Individual publications retain their own licenses.

The country lookup adapts [Debian iso-codes](https://salsa.debian.org/iso-codes-team/iso-codes), © 2001–2008 Alastair McKinstry, © 2004–2016 Christian Perrier and © 2005–2025 Dr. Tobias Quathamer. It is distributed without warranty under [LGPL 2.1 or later](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html). The cleaning script documents shortened names and the additional XK entry.
