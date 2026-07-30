# Changelog

All notable changes to this project will be documented in this file.

The format uses Keep a Changelog-style categories, and the project follows Semantic Versioning.

## [Unreleased]

No unreleased changes yet.

## [0.1.1] - 2026-07-30

### Fixed

- Remove excess vertical space after resized PDFs in Live Preview while keeping the native PDF viewer functional.
- Remove the `!important` style override flagged by the Obsidian community plugin review.
- Remove the deprecated TypeScript `baseUrl` option for compatibility with TypeScript 6 and later.

## [0.1.0] - 2026-07-29

### Added

- Initial public release of PDF Resize for Obsidian.
- Resize embedded PDFs in Reading view and Live Preview with wiki-link widths such as `![[file.pdf|500]]`.
- Accept whole-number widths from `1` through `4096` pixels, with requests below `100` pixels rendered at the `100px` compatibility minimum.
- Keep resized PDFs responsive without exceeding the available note width.
- Leave PDFs without a valid width at Obsidian's default size.

### Fixed

- Preserve Obsidian's native PDF viewer layout and remove unused vertical space after visual scaling.
- Apply and reapply PDF sizing when Obsidian omits rendered alias attributes, replaces render lifecycles, switches views, or restores a previously hidden layout.
