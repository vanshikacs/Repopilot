# Contributing to RepoPilot

Start with Node 22, npm 10 and `npm ci`. Run `npx playwright install chromium` once and `npm run verify` before proposing a change. For a checker change include the smallest synthetic fixture showing the intended caller values, declared read budget and observed discrepancy. For an evaluation change include the seed, concrete input and comparison baseline. Use fabricated records in publicly shared reports.

Report reproducible non-sensitive bugs in [GitHub Issues](https://github.com/vanshikacs/Repopilot/issues). Security-sensitive reports should use GitHub's private vulnerability reporting option where available. Keep credentials, private datasets and raw customer projections out of public reports. [Trust boundaries](docs/SECURITY.md)
