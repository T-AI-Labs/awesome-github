# Awesome GitHub

Search, filter and sort every GitHub repository from 1,000 stars, with tags and sort orders that GitHub's own search does not have.

- **Tags** for kind (library, command line tool, game, …), area (databases, security, AI, …) and platform, derived from the name, the description and the topics.
- **Filters** for language, license, stars, forks, open issues, year of creation, last push, archived repositories and forks.
- **Sort orders** such as stars per day since creation, forks per star and size. Stars gained per day, week and month appear once there are enough daily snapshots.
- Every view has its own address, so it can be bookmarked and shared.

It is a static site: the browser loads the whole list once and does the rest itself.

## Run it

You need Node.js 22 or newer and a GitHub token, either in `GITHUB_TOKEN` or from a signed-in `gh`.

```sh
npm run collect   # asks GitHub for all repositories, takes 30 to 45 minutes
npm run build     # adds the tags and writes the site to public/
npm run serve     # http://localhost:4321
npm test
```

If collecting is interrupted, run it again within 6 hours of its start and it continues where it stopped.

`MIN_STARS=100 npm run collect` collects from 100 stars. That is more than 500,000 repositories, and the site has not been tried with that many.

## How it works

| File | Purpose |
|---|---|
| `scripts/slices.mjs` | GitHub's search returns at most 1,000 results, so the stars are split into ranges, and very full ranges into dates of creation. |
| `scripts/collect.mjs` | Fetches every range and writes `results/repos.json` and the day's stars to `data/history/`. |
| `scripts/progress.mjs` | Keeps the finished ranges in `results/progress/`, so an interrupted run can continue. |
| `data/tags.json` | The tags and the topics, words and exceptions that lead to them. |
| `scripts/build.mjs` | Adds tags and star gains and writes the compact lists the site loads. |
| `site/engine.js` | Search, filters, counts and sort orders. |

Tags follow fixed rules, so some are wrong or missing. To improve them, change `data/tags.json` and run `npm run build`.

Not affiliated with, endorsed by or sponsored by GitHub.
