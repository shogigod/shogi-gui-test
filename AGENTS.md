# AGENTS.md

- React Native single codebase for Web, iOS, Android, macOS, Windows, GNU/Linux.
- Tests live in root `test/`; expectations come from shogi rules, never implementation output.
- Tasks are Nx targets in `project.json`; package.json scripts only for test variants.
- Dependencies: latest versions, `^` ranges, `pnpm outdated` must be empty.
- Rules adjudication belongs to shogi-js-test; duplicated logic here must say so.
- Undefined platform details stay recorded as undefined; do not invent them.
- `.github/workflows/pages.yml` deploys the web build (board demo and
  DB2016 book viewer demo) to project Pages as a preview of `main`;
  consumers pin shas, so the Pages preview may run ahead of them.
