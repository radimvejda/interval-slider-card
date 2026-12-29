#!/usr/bin/env bash
# Prints the description of a release from CHANGELOG.md: the section of its version and of all older versions not released
# yet. A full release lists everything since the last full release, a pre-release everything since the last release of any
# kind. A pre-release tag such as v1.2.1-beta.1 uses the section of 1.2.1, and the next beta of 1.2.1 uses only that
# section again.
#
# The subsection "### Since the last full release" of the version is a summary for a full release: it comes first and the
# sections of the versions are collapsed below it. A pre-release leaves it out.
#
# Usage: release-notes.sh <tag> <pre-release: true or false>. Needs GH_TOKEN and GITHUB_REPOSITORY.
set -euo pipefail

export TAG="$1"
prerelease="$2"
version="${TAG#v}"
version="${version%%-*}"
if [[ "$prerelease" == true || "$TAG" == *-* ]]; then
  full=0
  counted='.draft or .tag_name == env.TAG | not'
else
  full=1
  counted='.draft or .prerelease or (.tag_name | contains("-")) or .tag_name == env.TAG | not'
fi
released=$(gh api "repos/$GITHUB_REPOSITORY/releases?per_page=100" \
  --jq "[.[] | select($counted) | .tag_name | ltrimstr(\"v\") | split(\"-\")[0]] | join(\" \")")
# Wrapped lines are joined, because release notes show every line break.
if ! awk -v version="$version" -v full="$full" -v released="$released" '
  BEGIN { count = split(released, tags, " "); for (i = 1; i <= count; i++) last[tags[i]] = 1 }
  # the summary is printed at once, the sections at the end, because the summary decides whether they are collapsed
  function out(line) { if (!summary) rest = rest line "\n"; else if (full) print line }
  function flush() { if (text != "") out(text); text = "" }
  /^## / {
    flush()
    if ($2 == version) found = 1
    else if (found && ($2 in last || version in last)) exit
    current = ($2 == version)
    summary = 0
    if (found) out($0)
    next
  }
  !found { next }
  /^### / {
    flush()
    summary = (current && $0 == "### Since the last full release")
    if (summary) { summarized = 1; next }
  }
  current && /[^ ]/ { filled = 1 }
  /^ *```/ { flush(); out($0); code = !code; next }
  code { out($0); next }
  /^ *$/ { flush(); out(""); next }
  /^ *([-*+] |[>|#]|[0-9]+\. )/ { flush(); text = $0; next }
  text != "" { sub(/^ +/, ""); text = text " " $0; next }
  { text = $0 }
  END {
    flush()
    collapsed = full && summarized
    if (collapsed) print "<details>\n<summary>All changes by version</summary>\n"
    printf "%s", rest
    if (collapsed) print "\n</details>"
    exit !filled
  }
' CHANGELOG.md; then
  echo "::error file=CHANGELOG.md::No changes found for version $version (tag $TAG)." >&2
  exit 1
fi
