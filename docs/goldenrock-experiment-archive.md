# Goldenrock experimental archive

Archived 70 retired experiment branch heads. Their original Git objects are reachable through this archive branch's parent history. It is not a gameplay branch or a release candidate.

Look up the old name and exact commit in [the archive index](goldenrock-experiment-archive.json). To restore an experiment locally, fetch `archive/goldenrock-experiments` and create a branch at its indexed commit:

```sh
git fetch origin archive/goldenrock-experiments
git switch -c recovered-experiment <indexed-sha>
```

The first-parent file tree is release-preparation documentation, not a combined experiment build. The extra parents are retained historical heads, not merged production code.
