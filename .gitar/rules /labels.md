---
title: "Label PRs for security, feature, bugfixes"
description: "Auto-label PRs that modify storage, request-handling, or auth code so security reviewers see them as security, if its full feature label as feature or otherwise bugfix."
when: "A pull request adds, modifies, or deletes any files which can cause security issue like app.js, package.json etc. or if new files added which contributes to new feature or if something changed to fix a defect"
actions: "Add the 'security-review' label to the PR if it can cause security issue, 'new-feature' if its a new feature or 'bugfix'."
---

# Details

The labels `security-review`, 'new-feature' and 'bugfix' must exist on the repo. If missing, create `security-review` with color `#d73a4a` and description "Potential security issues", `new-feature` with color `#28A745` and description "New Feature" and `bugfix` with color `#FFC107`.

Do not duplicate the comment or re-request review if the label is already present (the rule has already run on a prior revision).
