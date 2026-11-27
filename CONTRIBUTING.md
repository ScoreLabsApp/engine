# Contributing

Thanks for helping improve the ScoreLabs Engine.

## How this repository works

The packages here are developed inside the ScoreLabs product repository and mirrored to this one, commit by commit. When we accept your pull request, we apply it upstream and it comes back here in the next sync, with you as its author. Your pull request is then closed with a link to that commit.

## Before you open a pull request

- **Sign the Contributor License Agreement.** The CLA Assistant bot will ask you on your first pull request; it takes one click. See [CLA.md](CLA.md) for what it says. We need it because the engine is also offered under a commercial license.
- **Open an issue first** for anything larger than a bug fix, so we can agree on the approach.
- **Run the tests:** `npm install`, `npm run build` and `npm test` from the repository root.
- **Rendering changes:** if you change layout or drawing code (`packages/viewer/layouts/`, `packages/viewer/rendering/`), include before and after screenshots in the pull request.
- Write TypeScript without `any`, and keep each pull request to one change.

## Reporting bugs

Open an issue with the MusicXML file (or a small excerpt) that shows the problem, what you expected, and a screenshot of what you got.

## Security

Please report security problems privately to [support@scorelabs.app](mailto:support@scorelabs.app), not in a public issue.
