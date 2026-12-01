# Contributing

This site has no backend, form service or database. All community input goes through GitHub Issues, so a GitHub account is required, GitHub applies its own rate limits and spam detection, and nothing reaches the site or its data without a maintainer reviewing it.

## Suggest

Use the issue forms (New issue):

- **Suggest a manufacturer or series**: maker, series, component type, sizes and a datasheet URL (required).
- **Report a data correction**: sheet, maker, field, current and correct value, datasheet URL and page (required). Each sheet also has a "Report a correction for this sheet" link that prefills the sheet.
- **Suggest an improvement**: a feature idea or a bug in the site itself.

Blank issues are disabled so every report has the fields needed to check it.

## What counts as a source

Only the **manufacturer datasheet**. It is the master. Distributor pages (Mouser, DigiKey and so on), catalogue aggregators and forum posts are not accepted as a source for dimensions, land patterns or part numbers.

## How a correction flows

1. You open a "data correction" issue with the datasheet URL and page.
2. The maintainer checks the value against that datasheet page.
3. If confirmed, the maintainer opens a pull request that shows the value diff (old and new, with the citation). Data files are changed only through reviewed pull requests, never from issue text.
4. The issue is closed with a link to the pull request, or with the reason it was not changed.

## Moderation

GitHub-native levers the maintainer can use if the issue tracker is spammed:

- **Interaction limits**: Settings, Moderation, Interaction limits. For example "Limit to prior contributors", for 24 hours up to 6 months.
- **Lock, close or delete** individual issues and comments; **block** a user from the repository or organisation.
- **Report abuse** to GitHub for spam accounts.
- **Data changes stay PR-only with review**: the repository runs no automation on issue titles or bodies, so a flood of issues cannot change the site or use Actions minutes.
