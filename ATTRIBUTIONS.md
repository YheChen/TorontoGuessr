# Attributions

Every image, font and icon the site uses, and what is known about where it came
from. Checked December 25, 2026.

**"Unverified" means the repository does not record a source or license.** The
files carry no author or copyright metadata either. Fill in the source, or
replace the image, before relying on it commercially.

## Images

| File | What it shows | Used for | Added | Source and license |
| --- | --- | --- | --- | --- |
| `frontend/public/queen-streetcar.webp`, `queen-streetcar-768.webp` | Illustration of a red 501 streetcar on Queen Street with the CN Tower | Home page | December 2026 | **Unverified.** Record who or what made it. If a tool generated it, check that its terms allow commercial use. |
| `frontend/public/game-links.webp` | Three small illustrations: calendar, map pins, trophy | Home page links | December 2026 | **Unverified.** Looks like the same set as the streetcar. |
| `frontend/public/TorontoGuessrThumbnail.webp` | Photo of the Toronto sign at Nathan Phillips Square | Link previews on social sites | June 2026, replacing an April 2025 file | **Unverified.** If you took it, write that here. If not, replace it. The sign is a City of Toronto landmark, so avoid anything that suggests an endorsement. |
| `frontend/public/favicon.ico` | Browser tab icon | Every page | April 2026 | **Unverified.** |
| `frontend/public/cntower-mark.png` | CN Tower silhouette | Nothing. No code refers to it. | June 2026 | **Unverified.** Safe to delete. |

Replacements for photos: your own, or ones from Unsplash, Pexels or Wikimedia
Commons whose license you have read. Commons images often require a visible
credit.

## Drawn in code

These are part of this repository and need no outside license.

| Where | What |
| --- | --- |
| `frontend/components/site/brand-mark.tsx` | Streetcar logo |
| `frontend/components/site/round-diagram.tsx` | "How to play" map on the home page |
| `frontend/components/game-map.tsx` | Map pins |

## Fonts and icons

| Name | Used for | License |
| --- | --- | --- |
| [Inter](https://github.com/rsms/inter) | Body text, served from this site by `next/font` | SIL Open Font License 1.1 |
| [Fraunces](https://github.com/undercasetype/Fraunces) | Headings, served from this site by `next/font` | SIL Open Font License 1.1 |
| [Lucide](https://lucide.dev/license) | Icons | ISC, with some icons from Feather under MIT |

## Google Maps and Street View

Maps and Street View imagery load live from Google and belong to Google and its
suppliers. No copies are kept in this repository. The home page used to show a
screenshot of a round (`gameplay-800.webp`, `gameplay-1400.webp` and
`gameplay-2400.webp`). It was removed because
[Google's guidelines](https://about.google/brand-resource-center/products-and-services/geo-guidelines/)
do not allow Street View screenshots.

## Software licenses

Checked from `package-lock.json`: no GPL, AGPL or SSPL packages. Most are MIT,
ISC, BSD or Apache-2.0. The exceptions are weaker:

| Package | License | What it means here |
| --- | --- | --- |
| `@img/sharp-libvips-*`, and the `sharp` builds that bundle it | LGPL-3.0-or-later | Optional image tool that comes with Next.js. It is not sent to visitors, and this site has image optimization switched off. |
| `lightningcss`, `axe-core` | MPL-2.0 | Build and lint tools, used unmodified. |
| `caniuse-lite` | CC-BY-4.0 | Browser data used at build time. Credit: [caniuse.com](https://caniuse.com). |
