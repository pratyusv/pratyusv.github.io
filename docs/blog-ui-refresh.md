# Blog browsing and reading

The blog index shows every published article, grouped by section and optional `topic` front matter. Topic links jump to visible sections; no posts are hidden behind controls. Articles sort by title within each topic. `list_title` optionally provides a shorter index label without changing the article heading or URL. `blog_guide: true` places a guide at the beginning of its section.

Posts use a responsive reading layout. At 1100px and above, the outline occupies a 240px column beside the article. On smaller screens, the outline appears below the article header, and a sticky label identifies the current section. Outline links follow H2/H3 headings, highlight the section being read, and scroll within their own desktop panel. The script measures the masthead height so anchors clear it. Text has a readable measure; code, diagrams, and tables can use the article width. Wide code and tables scroll independently.

Use one H1 (the template title), H2 for major sections, and H3 for subsections. `last_modified_at` supplies the visible update date and modification metadata, with `modified` as a fallback.

## Content changes

Five original sources are preserved under `_drafts/retired/` and excluded from normal publication:

- Tiny URL: old URL redirects to the system-design index until a complete replacement exists.
- DDIA notes: old URL redirects to the existing SSTable article, which already develops the useful storage and compaction material.
- Database comparison: old URL redirects to the Bigtable article.
- Two Pointers II: examples merged into the original Two Pointers article; old URL redirects there.
- Sliding Window II: examples merged into the original Sliding Window article; old URL redirects there.

Sources remain recoverable in Git and in the retired drafts. Do not enable draft publication for the production build.

## Separate editorial follow-up

These articles remain published and need dedicated technical revisions:

- Distributed Cache: complete availability/consistency discussion and revisit unsupported scale claims.
- Booking Service: separate hotel and movie-ticket scopes; explain concurrent reservations and payment recovery.
- Twitter: distinguish home/user timelines, clarify fan-out flows, and label capacity assumptions.
- S3 multipart upload: distinguish documented API behavior from illustrative internal mechanisms and add authoritative references.

## Review

Build with `bundle exec jekyll build`. Check the index against the post collection, validate legacy redirects, and inspect a long article with code, tables, and diagrams at phone, tablet, laptop, and wide desktop widths. Check outline tracking during forward/backward scrolling, fragment navigation, resizing, and after images load. Also check dark mode, keyboard focus, and printing.
