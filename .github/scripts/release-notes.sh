#!/usr/bin/env bash
# Prints the description of a release from CHANGELOG.md: the section of its version and of all older versions not released
# yet. A full release lists everything since the last full release, a pre-release everything since the last release of any
# kind. A pre-release tag such as v1.2.1-beta.1 uses the section of 1.2.1, and the next beta of 1.2.1 uses only that
# section again.
#
# Usage: release-notes.sh <tag> <pre-release: true or false>. Needs GH_TOKEN and GITHUB_REPOSITORY.
set -euo pipefail

export TAG="$1"
prerelease="$2"
version="${TAG#v}"
version="${version%%-*}"
if [[ "$prerelease" == true || "$TAG" == *-* ]]; then
  counted='.draft or .tag_name == env.TAG | not'
else
  counted='.draft or .prerelease or (.tag_name | contains("-")) or .tag_name == env.TAG | not'
fi
released=$(gh api "repos/$GITHUB_REPOSITORY/releases?per_page=100" \
  --jq "[.[] | select($counted) | .tag_name | ltrimstr(\"v\") | split(\"-\")[0]] | join(\" \")")
# Wrapped lines are joined, because release notes show every line break.
if ! awk -v version="$version" -v released="$released" '
  BEGIN { count = split(released, tags, " "); for (i = 1; i <= count; i++) last[tags[i]] = 1 }
  function flush() { if (text != "") print text; text = "" }
  /^## / {
    flush()
    if ($2 == version) found = 1
    else if (found && ($2 in last || version in last)) exit
    current = ($2 == version)
    if (found) print
    next
  }
  !found { next }
  current && /[^ ]/ { filled = 1 }
  /^ *```/ { flush(); print; code = !code; next }
  code { print; next }
  /^ *$/ { flush(); print ""; next }
  /^ *([-*+] |[>|#]|[0-9]+\. )/ { flush(); text = $0; next }
  text != "" { sub(/^ +/, ""); text = text " " $0; next }
  { text = $0 }
  END { flush(); exit !filled }
' CHANGELOG.md; then
  echo "::error file=CHANGELOG.md::No changes found for version $version (tag $TAG)." >&2
  exit 1
fi
