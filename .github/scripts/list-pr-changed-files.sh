#!/bin/bash

set -euo pipefail

files="${RUNNER_TEMP:-/tmp}/changed-files.txt"

if ! gh api "repos/$REPO/pulls/$PR_NUMBER/files" --paginate --jq '.[].filename' > "$files"; then
  echo "::warning::Couldn't list the files changed in $REPO#$PR_NUMBER — running the full suite"
  exit 0
fi

listed=$(wc -l < "$files" | tr -d ' ')

if [ "$listed" != "$PR_CHANGED_FILES" ]; then
  echo "::warning::Listed $listed of $PR_CHANGED_FILES changed files in $REPO#$PR_NUMBER — running the full suite"
  exit 0
fi

echo "Changed files in $REPO#$PR_NUMBER ($listed):"
cat "$files"
echo "path=$files" >> "$GITHUB_OUTPUT"
