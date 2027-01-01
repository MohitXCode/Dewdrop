import type { APIRoute } from "astro";
import { SITE } from "../data/site";

export const GET: APIRoute = () =>
  new Response(
    `# ${SITE.name} – Desktop To-Do Widget

> ${SITE.description}

${SITE.creator} publishes Dewdrop under the ${SITE.license} license. The Windows app stores tasks and notes locally in SQLite. The interactive website demo uses sample data and is separate from the desktop app.

Use Quick Capture to add tasks with dates, priorities and tags. Organize lists in separate widgets, pin sticky notes, start focus sessions and personalize the appearance.

## Official pages

- [Dewdrop](${SITE.url}): Product overview, interactive demo and FAQ
- [Installation](${SITE.url}installation/): Windows requirements, installers and checksum verification
- [Privacy](${SITE.url}privacy/): Local storage, backups and network behavior
- [Trailer](${SITE.url}trailer/): Product walkthrough

## Downloads and support

- [Microsoft Store](${SITE.storeUrl}): Official Windows Store listing
- [GitHub releases](${SITE.releasesUrl}): Installers, checksums and release notes
- [Source code](${SITE.repoUrl}): Official repository
- [Documentation](${SITE.docsUrl}): Technical guides
- [Issues](${SITE.issuesUrl}): Report bugs
`,
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
