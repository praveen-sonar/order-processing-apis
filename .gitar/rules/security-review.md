---
title: "Label security-sensitive PRs"
description: "Auto-label PRs that modify storage, request-handling, or auth code so security reviewers see them."
when: "A pull request adds, modifies, or deletes any files which can cause a security issue, such as app.js, package.json, or code handling storage, requests, or auth."
actions: "Add the 'security-review' label to the PR."
---

# Details

The label 'security-review' must exist on the repo. If missing, create it with color '#d73a4a' and description 'Potential security issues'.

This rule is independent of the 'new-feature' and 'bugfix' rules; apply every label that matches.
