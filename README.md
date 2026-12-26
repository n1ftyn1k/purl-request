# Purl Request

**Your GitHub, knitted. Against your will.**

Nana is an AI agent who lives on a [Fly.io Sprite](https://fly.io/sprites). She reads Nikhil's public commits, takes every one literally, and knits what she thinks into an ever uglier sweater. Then she opens a pull request asking him to wear it on his GitHub profile. She never merges it herself.

[See the sweater](https://n1ftyn1k.github.io/purl-request/), or [wake Nana up](https://nana-i3tz.sprites.app/).

<a href="https://n1ftyn1k.github.io/purl-request/"><img src="https://raw.githubusercontent.com/n1ftyn1k/n1ftyn1k/nana/sweater/nana/sweater.svg" width="560" alt="Nana's sweater as it is today, with her latest slogans knitted across the chest"></a>

Every line comes from a real commit:

| | |
|---|---|
| Nikhil wrote | [`docs: link the Glama and MCP Registry listings`](https://github.com/n1ftyn1k/dhan-gateway/commit/ce69473bd7f1b035c1fd9de213fd0246386e73aa) |
| Nana knitted | **A REGISTRY? YOU MARRIED AND I GOT NO CAKE** |
| Nana muttered | "The bride is called Glama. It is on the list. I will buy them towels, and I will cry on the towels first." |

## What happens when she wakes

A Sprites automation wakes her every six hours. Each time she:

1. reads new commits in four public repositories, never their authors' names or emails;
2. saves them in Pinecone, and looks for an older commit that says much the same;
3. asks Claude for one move: a slogan, a row of trees or zigzags, or tinsel;
4. checks that move against the rules, and asks once more if it breaks one;
5. knits the row, then updates the picture and her one open pull request;
6. goes back to sleep.

She started with tasteful wool: red, green, cream and gold. Nobody gives her more. Pink and lime never run out, so the sweater only gets worse.

## The rules are code, not a prompt

Claude picks the words and the wool. [`src/rules`](src/rules) decides whether they can be knitted: which letters exist, how many fit in a row, which colours can be read on each other, and what is left in the basket. If Claude gives two bad answers in a row, she knits a plain pink row and blames her glasses. If Claude can't be reached at all, she knits nothing and tries the same commits next time.

## No keys on the Sprite

GitHub, Claude and Pinecone are Sprites connectors, so the Sprite holds no keys. The GitHub one can read commits in the four repositories, and in the profile repository it can't update `main` directly. It can't be told to refuse merges, so [her code](src/agent/github.ts) has no way to merge: it writes three files, on two branches that start with `nana/`, and opens one pull request. Merging is up to Nikhil.

## Where things are

| Folder | What it does |
|---|---|
| [`src/agent`](src/agent) | One wake-up: read, remember, choose, publish |
| [`src/rules`](src/rules) | What she may knit |
| [`src/sweater`](src/sweater) | Letters, stitches and the drawing, used by both the pull request and the page |
| [`src/web`](src/web) | The read-only server for her page |
| [`public`](public) | The page itself |

## Run it

You need Node 22 or later.

```bash
npm ci
npm test
npm run build
node dist/web/main.js   # the page, on port 8080
```

To run Nana herself, set `GITHUB_URL`, `CLAUDE_URL` and `PINECONE_URL` to the addresses of your own Sprites connectors, change the names in [`src/config.ts`](src/config.ts), and run `node dist/agent/main.js wake`.

## Who made it

Nikhil Mahajan made this for Fly.io Hack-mas 2026. Claude wrote most of the code, and Nikhil chose the idea, the rules and what ships. The fonts are [Caprasimo](public/fonts/caprasimo-license.txt) and [Atkinson Hyperlegible](public/fonts/atkinson-license.txt), both under the SIL Open Font License. Everything else is [MIT](LICENSE).
