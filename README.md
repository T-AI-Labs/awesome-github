# Awesome GitHub

Search, filter and sort every GitHub repository from 1,000 stars, with tags and sort orders that GitHub's own search does not have.

**[Open the site →](https://t-ai-labs.github.io/awesome-github/)**

<a href="https://t-ai-labs.github.io/awesome-github/"><img src="site/og.jpg" width="880" alt="The Awesome GitHub site: filters on the left and a ranked table of repositories with stars, forks and last push"></a>

- **Tags** for type (library, command line tool, server, UI component, agent skill, game, …), category (databases, security, AI, …) and platform, derived from the name, the description and the topics.
- **Tabs** for each type of repository, and **filters** for type, category, GitHub topics, platform, language, license, archived repositories and forks, and sliders for stars, new stars this week and this month, last push, year of creation, forks and open issues.
- **Sort orders** such as trending, commits in the last 12 weeks, stars per day since creation, open and closed issues, forks per star and size. The list opens with this week's trending.
- **Views**: cards, a list with descriptions, or a compact table with one line per repository. Both tables let you choose, drag and reorder their columns, and the browser remembers it.
- **[Top 100 lists](https://t-ai-labs.github.io/awesome-github/lists/)** for every type, category, larger language and 100 topics, as plain pages that search engines can read.
- **[2026 in review](https://t-ai-labs.github.io/awesome-github/2026/)**: the new repositories of the year, and how many of them are about AI.
- Every search has its own address, so it can be bookmarked and shared.

It is a static site: the browser loads the whole list once and does the rest itself. The list is collected again every night, and the numbers of the 10,000 most watched repositories are refreshed several times a day.

## Let your agent search the list

The free `find-repos` skill lets Claude Code, Codex, Cursor and other agents search this list for you. It needs Node.js, but no account, no token and no key:

```sh
npx skills add T-AI-Labs/awesome-github --skill find-repos
```

Then ask for what you need, such as "find me a terminal file manager written in Rust" or "which security tools from 2026 grow fastest?".

## Run it

You need Node.js 22 or newer and a GitHub token, either in `GITHUB_TOKEN` or from a signed-in `gh`.

```sh
npm run collect   # asks GitHub for all repositories, takes 45 to 60 minutes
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
| `scripts/trends.mjs` | Looks up the star history and the weekly commits of the most watched repositories. |
| `scripts/refresh.mjs` | Updates the numbers of the most watched repositories in `results/repos.json`. |
| `scripts/progress.mjs` | Keeps the finished ranges in `results/progress/`, so an interrupted run can continue. |
| `data/tags.json` | The tags and the topics, words and exceptions that lead to them. |
| `scripts/build.mjs` | Adds tags and star gains and writes the compact lists the site loads. |
| `scripts/pages.mjs` | Writes the top 100 lists. `data/topics.json` names the topics that get one, with their other spellings. |
| `scripts/year.mjs` | Writes the look back at 2026. |
| `site/engine.js` | Search, filters, counts and sort orders. |
| `skills/find-repos` | The skill for agents, with a search script of its own. |

The workflow in `.github/workflows/publish.yml` collects every night, commits the day's stars to `data/history/`, looks up the weekly commits and publishes the site. Several times a day it refreshes stars, forks, open issues and last pushes of the 8,000 repositories with the most stars and the 2,000 others that grow fastest. A push builds the site from the last collection.

Star gains compare the daily snapshots in `data/history/`, which began on December 30, 2026. For the same 10,000 repositories, the 30 days before come from GitHub's star history, which costs one request per repository. All others get their gains once the snapshots reach back a week and a month.

A few organizations, such as Shopify and LinkedIn, only allow known IP addresses for requests with a token. Their public repositories are read without one, through GitHub's public search. It has no commits or closed issues, so these repositories come last in those sort orders, and their open issues include pull requests. The log of each run says how many there are.

## Tags

Tags follow fixed rules, so some are wrong or missing. A tag applies when one of its topics or words fits. Its `weak` signs only count when the repository would otherwise have no tag in that group.

To improve them, change `data/tags.json` and run `npm run build`, or [report a wrong tag](https://github.com/T-AI-Labs/awesome-github/issues/new?template=wrong-tag.yml).

## License

The code is under the [MIT license](LICENSE). Names and descriptions of the repositories belong to their authors.

Not affiliated with, endorsed by or sponsored by GitHub.
