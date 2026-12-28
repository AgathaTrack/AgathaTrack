#!/bin/bash

# Universal Babysit Script for Agatha Track
# Integrates with existing babysit infrastructure
# Handles: review collection, conflict resolution, CI fixing, merging
# Usage: ./scripts/universal_babysit.sh --pr <number|url> [--merge] [--driver babysit-plus|babysit-uat] [--dry-run] [--model composer-2.5]
#
# --merge (GH-04b): ordinary remediation never rebases and never holds merge-lease. Final merge preparation
# (merge_coordinated) claims merge-lease only once the PR is otherwise eligible, syncs once under the lease,
# waits for required CI and the review gate on that revision, rechecks state, revision and lease ownership,
# then merges synchronously with the validated head SHA and observes MERGED before releasing the lease.
# Without --merge the run never claims the lease and never merges.

REPO_ROOT=$(git rev-parse --show-toplevel)
if [[ -n "${GITHUB_REPOSITORY:-}" ]]; then
  GH_REPO="$GITHUB_REPOSITORY"
elif GH_REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null); then
  :
else
  _origin=$(git remote get-url origin 2>/dev/null || true)
  GH_REPO=$(printf '%s' "$_origin" | sed -n 's#.*github.com[:/]\([^/]*/[^/.]*\)\.git$#\1#p')
  if [[ -z "$GH_REPO" ]]; then
    GH_REPO=$(printf '%s' "$_origin" | sed -n 's#.*github.com[:/]\([^/]*/[^/.]*\)$#\1#p')
  fi
fi
if [[ -z "${GH_REPO:-}" ]]; then
  echo "Could not resolve repository; set GITHUB_REPOSITORY or run from a gh-authenticated clone." >&2
  exit 1
fi
PR_NUMBER=""
PR_URL=""
PR_DATA=""
MERGE_AFTER_FIX=false
DRY_RUN=false
MODEL="composer-2.5"
MAX_ITERATIONS="${MAX_ITERATIONS:-10}"
ITERATION=0
FIXES_APPLIED=0
# Base sync retry budget (GH-04a): only transient sync failures are retried, this many extra times.
SYNC_RETRY_BUDGET="${SYNC_RETRY_BUDGET:-2}"
SYNC_RETRY_SLEEP="${SYNC_RETRY_SLEEP:-20}"
SYNC_FAILURE_CLASS=""
SYNC_FAILURE_RC=0
# Final merge preparation (GH-04b). LEASE_OWNED is true only while this run holds a lease it confirmed itself.
MERGE_PREFLIGHT="$REPO_ROOT/scripts/babysit_merge_preflight.sh"
MERGE_CI_TIMEOUT_MIN="${MERGE_CI_TIMEOUT_MIN:-30}"
MERGE_CI_INTERVAL_SEC="${MERGE_CI_INTERVAL_SEC:-30}"
LEASE_OWNED=false
# merge_coordinated return codes (main() branches on them).
MERGE_RETURN_DONE=0
MERGE_RETURN_WAIT=2
MERGE_RETURN_REMEDIATE=10

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# --driver is passed to the merge preflight (GITHUB-ISSUE-WORKFLOW-D-013).
DRIVER_ARGS=()

# Parse arguments
while [[ $# -gt 0 ]]; do
  case "$1" in
    --pr)
      shift
      if [[ "$1" =~ ^[0-9]+$ ]]; then
        PR_NUMBER="$1"
        PR_URL="https://github.com/${GH_REPO}/pull/$1"
      elif [[ "$1" =~ ^https://github.com/.*/pull/([0-9]+) ]]; then
        PR_NUMBER="${BASH_REMATCH[1]}"
        PR_URL="$1"
      else
        PR_URL="$1"
        PR_NUMBER=$(echo "$1" | grep -oE '[0-9]+' | tail -1)
      fi
      ;;
    --merge)
      MERGE_AFTER_FIX=true
      ;;
    --driver)
      shift
      DRIVER_ARGS=(--driver "${1:?--driver requires babysit-plus or babysit-uat}")
      ;;
    --dry-run)
      DRY_RUN=true
      ;;
    --model)
      shift
      MODEL="$1"
      ;;
    --iterations)
      shift
      MAX_ITERATIONS="$1"
      ;;
    *)
      echo "Unknown argument: $1"
      echo "Usage: $0 --pr <number|url> [--merge] [--driver babysit-plus|babysit-uat] [--dry-run] [--model composer-2.5] [--iterations N]"
      exit 1
      ;;
  esac
  shift
done

if [[ ${#DRIVER_ARGS[@]} -gt 0 && "$MERGE_AFTER_FIX" != true ]]; then
  echo "--driver requires --merge: it only authorises a merge" >&2
  exit 1
fi

# Validate PR number
if [[ -z "$PR_NUMBER" ]]; then
  echo "${RED}Error: --pr argument is required${NC}"
  exit 1
fi

# Refuse composer-2.5-fast (higher credit burn than composer-2.5)
if ! (cd "$REPO_ROOT" && node -e "const { assertLaunchModelAllowed } = require('./scripts/lib/cursor_fast_model_ban_lib'); assertLaunchModelAllowed(process.argv[1]);" "$MODEL"); then
  echo "${RED}Error: --model must not be a fast-variant id (ids ending in -fast); use composer-2.5 (see pr-review-cost-efficiency.md)${NC}" >&2
  exit 1
fi

echo -e "${GREEN}=== Universal Babysit for PR #$PR_NUMBER ===${NC}"
echo "Model: $MODEL"
echo "Merge after fix: $MERGE_AFTER_FIX"
echo "Dry run: $DRY_RUN"
echo "Max iterations: $MAX_ITERATIONS"
echo ""

# Get PR data using gh CLI
get_pr_data() {
  PR_DATA=$(gh pr view "$PR_NUMBER" --repo "$GH_REPO" --json number,title,state,isDraft,baseRefName,headRefName,headRefOid,mergeable,mergeStateStatus,labels,statusCheckRollup 2>/dev/null || echo "{}")
  
  if [[ -z "$PR_DATA" || "$PR_DATA" == "{}" ]]; then
    echo "${RED}Error: Could not fetch PR data${NC}"
    return 1
  fi
  
  echo "$PR_DATA" > /tmp/pr_data_$PR_NUMBER.json
  return 0
}

# Check if we should halt
should_halt() {
  local pr_data="$1"
  
  # Check for do-not-merge label - this is a true halt condition
  if echo "$pr_data" | jq -e '.labels[]?.name == "do-not-merge"' >/dev/null 2>&1; then
    echo "${RED}Halt: do-not-merge label present${NC}"
    return 0
  fi
  
  # Check for autonomous-revoked label
  if echo "$pr_data" | jq -e '.labels[]?.name == "autonomous-revoked"' >/dev/null 2>&1; then
    echo "${RED}Halt: autonomous-revoked label present${NC}"
    return 0
  fi
  
  # BLOCKED merge state due to CI failures should NOT halt - babysit should fix them!
  
  # Check if draft and merge intended - don't halt, just note
  if echo "$pr_data" | jq -e '.isDraft == true' >/dev/null 2>&1 && [[ "$MERGE_AFTER_FIX" == true ]]; then
    echo "${YELLOW}Note: PR is draft, will mark ready for review after fixes${NC}"
    return 1
  fi
  
  # Check mergeable status - CONFLICTING can be resolved by babysit
  local mergeable=$(echo "$pr_data" | jq -r '.mergeable // "UNKNOWN"')
  local merge_state=$(echo "$pr_data" | jq -r '.mergeStateStatus // "UNKNOWN"')
  
  if [[ "$mergeable" == "CONFLICTING" ]]; then
    echo "${YELLOW}Note: PR has merge conflicts - babysit will resolve${NC}"
    return 1
  fi
  
  # BLOCKED due to CI is expected - babysit will fix and retry
  if [[ "$merge_state" == "BLOCKED" ]]; then
    echo "${YELLOW}Note: Merge blocked by CI - babysit will fix and retry${NC}"
    return 1
  fi
  
  return 1
}

# Machine-readable outcome line for the caller (.github/scripts/auto_babysit_run.js reads BABYSIT_OUTCOME).
outcome_line() {
  local sha
  sha=$(echo "$PR_DATA" | jq -r '.headRefOid // ""')
  echo "BABYSIT_OUTCOME {\"outcome\":\"$1\",\"pr\":$PR_NUMBER,\"sha\":\"$sha\",\"class\":\"$2\",\"attempts\":$3}"
}

# Merge slot (autonomous-pr-policy §Merge coordination): while another PR holds merge-lease, wait without rebasing.
# babysit_merge_preflight.sh with no flags only evaluates (read-only). Documented results: 0 and 1 allow
# sync; 2 means another PR holds the slot (wait). Anything else (3 halt or evaluation error, 4 integration
# conflict, unknown) fails closed: no sync, and the run stops with the preflight exit code.
# Returns 0 = sync allowed, 2 = wait, 3 = stop.
MERGE_PREFLIGHT_RC=0
merge_preflight_decision() {
  [[ -f "$REPO_ROOT/scripts/babysit_merge_preflight.sh" ]] || return 0
  local rc=0 preflight_json=""
  preflight_json=$("$REPO_ROOT/scripts/babysit_merge_preflight.sh" --pr "$PR_NUMBER" --json "${DRIVER_ARGS[@]}" 2>/dev/null) || rc=$?
  MERGE_PREFLIGHT_RC=$rc
  MERGE_LEASE_HOLDER=$(echo "$preflight_json" | jq -r '.lease_holder.number // empty' 2>/dev/null | head -1)
  case "$rc" in
    0|1) return 0 ;;
    2) return 2 ;;
    *) return 3 ;;
  esac
}

# Terminal stop for a sync failure: one diagnostic comment per revision and class, then exit.
stop_for_sync_failure() {
  local attempts="$1" class="$SYNC_FAILURE_CLASS" outcome action sha marker
  sha=$(echo "$PR_DATA" | jq -r '.headRefOid // ""')
  if [[ "$class" == transient ]]; then
    outcome=transient_failure
    action="Base sync hit infrastructure errors on $attempts attempt(s). Re-run later; this run will not retry again."
  else
    outcome=permanent_sync_failure
    case "$class" in
      dirty_tree) action="The PR branch checkout has uncommitted changes. Commit or stash them, then re-run. Nothing was discarded." ;;
      rebase_conflict) action='Rebasing onto the base hit a conflict and was left in progress. Resolve it locally, run `git rebase --continue`, and push. Automation does not retry this.' ;;
      wrong_branch) action="The PR head branch is missing on origin or has local commits origin lacks. Push or reconcile it, then re-run." ;;
      merge_preflight_stop) action="Merge preflight returned exit $SYNC_FAILURE_RC, so the base was not synced. Resolve the merge-coordination state (see the preflight output), then re-run." ;;
      *) action="Unexpected Git failure (exit $SYNC_FAILURE_RC). Not retried; see the Actions log." ;;
    esac
  fi
  echo -e "${RED}Sync stopped ($class): $action${NC}"
  outcome_line "$outcome" "$class" "$attempts"
  marker="<!-- universal-babysit:stop class=$class sha=$sha -->"
  if [[ "$DRY_RUN" == false ]]; then
    if gh pr view "$PR_NUMBER" --repo "$GH_REPO" --json comments --jq '.comments[].body' 2>/dev/null | grep -qF "$marker"; then
      echo "  Stop already reported for this revision; not posting again"
    else
      printf '%s\n' "## Babysit stopped: base sync failed" "" "PR: #$PR_NUMBER  " "Failure: \`$class\`" "" "$action" "" "$marker" \
        | gh pr comment "$PR_NUMBER" --repo "$GH_REPO" --body-file -
    fi
  fi
  exit 1
}

# Sync once. Transient failures retry within SYNC_RETRY_BUDGET; anything else stops the run at once (GH-04a).
sync_with_retry() {
  local attempt=0 rc
  while :; do
    attempt=$((attempt + 1))
    rc=0
    sync_base || rc=$?
    if [[ $rc -eq 0 ]]; then
      return 0
    fi
    if [[ "$SYNC_FAILURE_CLASS" == merge_lease_wait ]]; then
      merge_outcome merge_lease_wait merge_lease_held "" ",\"holder\":${MERGE_LEASE_HOLDER:-null}"
      exit 0
    fi
    [[ -n "$SYNC_FAILURE_CLASS" ]] || SYNC_FAILURE_CLASS=unexpected
    if [[ "$SYNC_FAILURE_CLASS" != transient ]] || (( attempt > SYNC_RETRY_BUDGET )); then
      stop_for_sync_failure "$attempt"
    fi
    echo -e "${YELLOW}  Transient sync failure; retry $attempt/$SYNC_RETRY_BUDGET in ${SYNC_RETRY_SLEEP}s${NC}"
    sleep "$SYNC_RETRY_SLEEP"
  done
}

# Sync with base branch. Returns 0 when synced, 2 when waiting on merge-lease, 1 on failure (class in SYNC_FAILURE_CLASS).
sync_base() {
  SYNC_FAILURE_CLASS=""
  if [[ "$DRY_RUN" == false ]]; then
    local gate_rc=0
    merge_preflight_decision || gate_rc=$?
    if [[ $gate_rc -eq 2 ]]; then
      SYNC_FAILURE_CLASS=merge_lease_wait
      echo -e "${YELLOW}Another PR holds merge-lease; waiting without rebase${NC}"
      return 2
    fi
    if [[ $gate_rc -eq 3 ]]; then
      SYNC_FAILURE_CLASS=merge_preflight_stop
      SYNC_FAILURE_RC=$MERGE_PREFLIGHT_RC
      echo -e "${RED}Merge preflight returned exit $MERGE_PREFLIGHT_RC; not syncing${NC}"
      return 1
    fi
    if [[ "$MERGE_AFTER_FIX" == true ]]; then
      # GH-04b: a merge run rebases once, under merge-lease, in merge_coordinated. Ordinary remediation
      # on a behind branch does not rebase, push or hold the lease.
      echo -e "${YELLOW}  Merge run: base sync deferred to final merge preparation (rebase once, under merge-lease)${NC}"
      return 0
    fi
  fi
  echo -e "${YELLOW}Syncing with base branch...${NC}"

  local base_branch=$(echo "$PR_DATA" | jq -r '.baseRefName')
  local head_branch=$(echo "$PR_DATA" | jq -r '.headRefName')
  
  # Use existing babysit sync script (babysit_sync_base skips --push on cursor/*-integration-*)
  if [[ -f "$REPO_ROOT/scripts/babysit_sync_base.sh" ]]; then
    local sync_out rc=0
    sync_out=$("$REPO_ROOT/scripts/babysit_sync_base.sh" --pr "$PR_NUMBER" --push 2>&1) || rc=$?
    echo "$sync_out"
    if [[ $rc -eq 0 ]]; then
      echo -e "${GREEN}  Synced successfully${NC}"
      return 0
    fi
    SYNC_FAILURE_RC=$rc
    SYNC_FAILURE_CLASS=$(echo "$sync_out" | sed -n 's/.*failure_class=\([a-z_]*\).*/\1/p' | tail -1)
    echo -e "${RED}  Sync failed (exit $rc)${NC}"
    return 1
  else
    echo -e "${YELLOW}  babysit_sync_base.sh not found, manual sync${NC}"
    if [[ "$head_branch" =~ ^cursor/.+-integration- ]]; then
      echo -e "${YELLOW}  integration head $head_branch — skip rebase onto $base_branch${NC}"
      return 0
    fi
    git fetch origin "$base_branch"
    if git rebase "origin/$base_branch" 2>/dev/null; then
      if [[ "$DRY_RUN" == false ]]; then
        git push origin HEAD --force-with-lease
      fi
      return 0
    else
      return 1
    fi
  fi
}

# Poll collect until Copilot publication quiescence ends (no unresolved threads).
wait_copilot_quiescence_window() {
  local polls=0
  local max_polls="${QUIESCENCE_POLL_MAX:-16}"
  local sleep_sec="${QUIESCENCE_POLL_SEC:-15}"
  while (( polls < max_polls )); do
    local snap status=0
    snap=$(node "$REPO_ROOT/scripts/babysit_pr_reviews.js" collect --pr "$PR_NUMBER") || status=$?
    if [[ $status -ne 0 ]]; then
      echo -e "  ${RED}Review collect failed during quiescence wait${NC}"
      return 1
    fi
    local unresolved
    unresolved=$(echo "$snap" | jq -r '.summary.unresolvedCount // 0')
    if [[ "$unresolved" -gt 0 ]]; then
      QUIESCENCE_COLLECT_SNAP="$snap"
      return 2
    fi
    if [[ "$(echo "$snap" | jq -r '.copilotQuiescence.active // false')" != "true" ]]; then
      return 0
    fi
    polls=$(( polls + 1 ))
    echo -e "  ${YELLOW}Copilot quiescence — waiting for publication window (${polls}/${max_polls})${NC}"
    sleep "$sleep_sec"
  done
  echo -e "  ${RED}Copilot quiescence did not clear within the poll budget${NC}"
  return 1
}

# Collect and triage review threads
collect_and_triage() {
  local phase="${1:-after-ci}"
  echo -e "${YELLOW}Collecting review threads...${NC}"
  
  # gate waits for an in-progress Copilot review. Exit 0 = nothing unresolved + secondary ok; 2 = threads to triage;
  # 3 = Copilot still pending at the timeout with nothing unresolved (Copilot unavailable);
  # 4 = secondary review does not cover head; 5 = secondary blocked; 6 = Copilot quiescence (merge blocked);
  # 7 = primary review lifecycle missing or configuration-blocked on an eligible agent PR;
  # 1 = error
  local collect_output gate_status=0
  collect_output=$(node "$REPO_ROOT/scripts/babysit_pr_reviews.js" gate --pr "$PR_NUMBER") || gate_status=$?
  
  case $gate_status in
    0)
      echo "  No unresolved review threads"
      return 0
      ;;
    3)
      echo -e "  ${YELLOW}Copilot review did not finish before the timeout; no unresolved threads — proceeding (Copilot unavailable)${NC}"
      return 0
      ;;
    4)
      # Let the initial pass reach CI and push fixes while secondary coverage is pending.
      if [[ "$phase" == "before-ci" ]]; then return 0; fi
      echo -e "  ${YELLOW}Secondary review does not cover PR head (exit 4) — recovery dispatched; waiting${NC}"
      return "$MERGE_RETURN_REMEDIATE"
      ;;
    5)
      echo -e "  ${RED}Secondary review blocked (exit 5)${NC}"
      return 1
      ;;
    6)
      local unresolved
      unresolved=$(echo "$collect_output" | jq -r '.summary.unresolvedCount // 0')
      if [[ "$unresolved" -eq 0 ]]; then
        local wait_rc=0
        wait_copilot_quiescence_window || wait_rc=$?
        if [[ $wait_rc -eq 0 ]]; then
          gate_status=0
          collect_output=$(node "$REPO_ROOT/scripts/babysit_pr_reviews.js" gate --pr "$PR_NUMBER") || gate_status=$?
          case $gate_status in
            0)
              echo "  No unresolved review threads"
              return 0
              ;;
            3)
              echo -e "  ${YELLOW}Copilot review did not finish before the timeout; no unresolved threads — proceeding (Copilot unavailable)${NC}"
              return 0
              ;;
            2) ;;
            4|7)
              if [[ "$gate_status" -eq 4 && "$phase" == "before-ci" ]]; then
                echo "  Secondary review pending after quiescence — proceeding to validation and CI"
                return 0
              fi
              echo -e "  ${YELLOW}Review gate after quiescence wait returned exit $gate_status — recovery dispatched; waiting${NC}"
              return "$MERGE_RETURN_REMEDIATE"
              ;;
            6)
              unresolved=$(echo "$collect_output" | jq -r '.summary.unresolvedCount // 0')
              if [[ "$unresolved" -eq 0 ]]; then
                echo -e "  ${YELLOW}Copilot quiescence still active after wait; will retry on next iteration${NC}"
                return 0
              fi
              ;;
            *)
              echo -e "  ${RED}Review gate failed after quiescence wait (exit $gate_status)${NC}"
              return 1
              ;;
          esac
        elif [[ $wait_rc -eq 2 ]]; then
          collect_output="$QUIESCENCE_COLLECT_SNAP"
        else
          return 1
        fi
      fi
      ;;
    2) ;;
    7)
      echo -e "  ${YELLOW}Primary review lifecycle not satisfied (exit 7) — recovery dispatched; waiting${NC}"
      return "$MERGE_RETURN_REMEDIATE"
      ;;
    *)
      echo -e "  ${RED}Review collection failed — not merge-ready${NC}"
      rm -f "/tmp/review_threads_$PR_NUMBER.json"
      return 1
      ;;
  esac
  
  # Save to file for processing
  echo "$collect_output" > /tmp/review_threads_$PR_NUMBER.json
  
  # Check for Copilot threads
  local copilot_count=$(echo "$collect_output" | jq '.summary.copilotCount // 0')
  local total_threads=$(echo "$collect_output" | jq '.threads | length // 0')
  
  echo "  Found $total_threads total threads ($copilot_count from Copilot)"
  
  echo "  Triage required — this script never replies to or resolves threads; an agent or human must (babysit+ §3)"
  
  # Post triage comment
  local triage_comment="## Babysit Triage Summary

PR: #$PR_NUMBER  
Timestamp: $(date -u +'%Y-%m-%dT%H:%M:%SZ')  
Status: Triage in progress

Review Threads Found: $total_threads
- Copilot: $copilot_count threads
- Human: $((total_threads - copilot_count)) threads

Next Steps
- Triaging all unresolved threads
- Applying fixes for must-fix issues
- Creating debt issues for deferred concerns
- Pushing fixes and re-running CI
- Replying on and resolving every thread (merge stays blocked until then)"
  
  if [[ "$DRY_RUN" == false ]]; then
    echo "$triage_comment" | gh pr comment "$PR_NUMBER" --repo "$GH_REPO" --body-file -
  else
    echo "  [DRY RUN] Would post triage comment"
  fi
  
  return 1
}

# Apply fixes based on review threads
apply_fixes() {
  local threads_file="/tmp/review_threads_$PR_NUMBER.json"
  
  if [[ ! -f "$threads_file" ]]; then
    echo "  No review threads file"
    return 0
  fi
  
  echo -e "${YELLOW}Applying fixes...${NC}"
  
  local threads=$(cat "$threads_file")
  local fixes_applied=0
  
  # Process each thread
  echo "$threads" | jq -c '.threads[] | select(.isResolved == false)' | while read -r thread; do
    local path=$(echo "$thread" | jq -r '.path // empty')
    local line=$(echo "$thread" | jq -r '.line // empty')
    local body=$(echo "$thread" | jq -r '.body // empty')
    local author=$(echo "$thread" | jq -r '.author.login // "unknown"')
    
    if [[ -z "$path" || -z "$body" ]]; then
      continue
    fi
    
    echo "  Processing: $path:$line ($author)"
    
    # Skip if file doesn't exist
    if [[ ! -f "$REPO_ROOT/$path" ]]; then
      echo "    -> File not found, skipping"
      continue
    fi
    
    # Fix 1: Broken links
    if echo "$body" | grep -qi "broken.*link\|invalid.*link\|does not exist\|file not found"; then
      echo "    -> Fixing broken link"
      local bad_link=$(echo "$body" | grep -oE '\[[^\]]*\]\([^)]*\)' | head -1)
      if [[ -n "$bad_link" ]]; then
        local link_path=$(echo "$bad_link" | grep -oE '\([^)]*\)' | tr -d '()' | sed 's/#.*//')
        if [[ "$link_path" == "API.md" ]]; then
          sed -i "s|${bad_link}|[API Reference](/docs/architecture/api-reference.md)|g" "$REPO_ROOT/$path"
          fixes_applied=$((fixes_applied + 1))
        elif [[ "$link_path" == "./API.md" ]]; then
          sed -i "s|${bad_link}|[API Reference](/docs/architecture/api-reference.md)|g" "$REPO_ROOT/$path"
          fixes_applied=$((fixes_applied + 1))
        fi
      fi
    fi
    
    # Fix 2: Missing metadata/frontmatter
    if echo "$body" | grep -qi "missing.*metadata\|frontmatter\|header\|yaml"; then
      echo "    -> Adding metadata header"
      if ! head -1 "$REPO_ROOT/$path" | grep -q '^---$'; then
        local title=$(grep -m1 '^# ' "$REPO_ROOT/$path" | sed 's/^# //' | head -c 60 || echo "Untitled")
        local date=$(date +%Y-%m-%d)
        
        cat > /tmp/frontmatter.txt << EOF
---
title: $title
owner: Documentation Team
audience: both
status: active
last_updated: $date
tags: [documentation]
---

EOF
        (cat /tmp/frontmatter.txt && cat "$REPO_ROOT/$path") > /tmp/new_file
        mv /tmp/new_file "$REPO_ROOT/$path"
        fixes_applied=$((fixes_applied + 1))
      fi
    fi
    
    # Fix 3: Outdated references
    if echo "$body" | grep -qi "outdated\|old.*path\|moved\|renamed"; then
      echo "    -> Updating outdated references"
      if echo "$body" | grep -qi "API\.md"; then
        sed -i 's|API\.md|docs/architecture/api-reference.md|g' "$REPO_ROOT/$path"
        fixes_applied=$((fixes_applied + 1))
      fi
    fi
    
    # Fix 4: Relative to absolute paths
    if echo "$body" | grep -qi "relative.*path\|use.*absolute"; then
      echo "    -> Converting relative to absolute paths"
      sed -i 's|\./|/|g' "$REPO_ROOT/$path"
      fixes_applied=$((fixes_applied + 1))
    fi
    
  done
  
  FIXES_APPLIED=$((FIXES_APPLIED + fixes_applied))
  echo -e "  ${GREEN}Applied $fixes_applied fixes in this iteration${NC}"
  return $((fixes_applied > 0 ? 0 : 1))
}

# Resolve merge conflicts
resolve_conflicts() {
  echo -e "${YELLOW}Checking for merge conflicts...${NC}"
  
  if git ls-files --unmerged | grep -q .; then
    echo "  Merge conflicts detected"
    
    local conflicts=$(git ls-files --unmerged)
    local resolved=0
    
    for file in $conflicts; do
      echo "    Processing: $file"
      
      if git checkout --ours "$file" 2>/dev/null; then
        echo "      -> Kept our version"
        resolved=$((resolved + 1))
      elif git checkout --theirs "$file" 2>/dev/null; then
        echo "      -> Kept their version"
        resolved=$((resolved + 1))
      else
        echo "      -> Manual resolution required"
      fi
    done
    
    if [[ $resolved -gt 0 ]]; then
      echo -e "  ${GREEN}Auto-resolved $resolved conflicts${NC}"
      git add -A
      if [[ "$DRY_RUN" == false ]]; then
        git commit -m "chore: auto-resolve merge conflicts" || true
      fi
    fi
    
    if git ls-files --unmerged | grep -q .; then
      echo -e "  ${RED}Conflicts remain, manual resolution needed${NC}"
      return 1
    fi
    
    echo -e "  ${GREEN}All conflicts resolved${NC}"
    return 0
  fi
  
  echo "  No conflicts"
  return 0
}

# Commit and push iteration fixes; stop on failure (no-op when nothing staged)
push_iteration_changes() {
  local message="$1"
  if [[ "$DRY_RUN" == true ]]; then
    echo "  [DRY RUN] Would push changes"
    return 0
  fi
  git add -A
  if git diff --cached --quiet; then
    # A commit made earlier (for example by conflict resolution) may be ahead of its upstream and unpushed.
    local ahead
    ahead=$(git rev-list --count '@{upstream}..HEAD' 2>/dev/null || echo 0)
    if [[ "$ahead" -eq 0 ]]; then
      echo "  No changes to push"
      return 0
    fi
    echo "  Pushing ${ahead} existing local commit(s)"
  else
    if ! git commit -m "$message"; then
      echo -e "  ${RED}Commit failed; stopping (will not trust CI on stale PR head)${NC}" >&2
      exit 1
    fi
  fi
  if ! git push origin HEAD --force-with-lease; then
    echo -e "  ${RED}Push failed; stopping (will not continue to CI on stale head)${NC}" >&2
    exit 1
  fi
  return 0
}

# Run pre-push validation
run_prepush() {
  echo -e "${YELLOW}Running pre-push validation (advisory — merge gate is CI on PR head)...${NC}"

  # Same clean head SHA already passed: the gate input is unchanged, so do not run it twice.
  if [[ -f "$REPO_ROOT/scripts/lib/prepush-pass-stamp.sh" ]]; then
    # shellcheck source=scripts/lib/prepush-pass-stamp.sh
    source "$REPO_ROOT/scripts/lib/prepush-pass-stamp.sh"
    if prepush_pass_valid; then
      echo -e "  ${GREEN}pre-push-changed.sh already passed on $(git rev-parse --short HEAD) (clean tree); skipping${NC}"
      return 0
    fi
  fi

  if [[ -f "$REPO_ROOT/scripts/pre-push-changed.sh" ]]; then
    if ./scripts/pre-push-changed.sh; then
      echo -e "  ${GREEN}pre-push-changed.sh passed${NC}"
      return 0
    fi
    if [[ "${PREPUSH_MERGE_REQUIRED:-}" == 1 ]]; then
      echo -e "  ${RED}pre-push-changed.sh failed (PREPUSH_MERGE_REQUIRED=1)${NC}"
      return 1
    fi
    echo -e "  ${YELLOW}pre-push-changed.sh failed (advisory only; merge uses CI on PR head)${NC}"
    return 0
  fi

  echo "  pre-push-changed.sh not found, skipping"
  return 0
}

# Run documentation validation
run_docs_validation() {
  echo -e "${YELLOW}Running documentation validation...${NC}"
  
  if [[ -f "$REPO_ROOT/scripts/validate_docs.sh" ]]; then
    if ./scripts/validate_docs.sh --strict 2>&1; then
      echo -e "  ${GREEN}Documentation validation passed${NC}"
      return 0
    else
      echo -e "  ${RED}Documentation validation failed${NC}"
      return 1
    fi
  fi
  
  echo "  validate_docs.sh not found, skipping"
  return 0
}

# Required CI rollup (same rules as merge --ci-state; needs ci-gate / CI passed on the head).
ci_rollup_summary_json() {
  node -e "
    const { summarizeCiRollup } = require('$REPO_ROOT/scripts/lib/babysit_merge_recheck_lib.js');
    const pr = JSON.parse(process.argv[1]);
    let rollup = pr.statusCheckRollup;
    if (rollup && !Array.isArray(rollup)) rollup = rollup.nodes || [];
    console.log(JSON.stringify(summarizeCiRollup(rollup || [])));
  " "$PR_DATA" 2>/dev/null
}

# Check CI status
check_ci() {
  echo -e "${YELLOW}Checking CI status...${NC}"

  local ci_json state
  ci_json=$(ci_rollup_summary_json) || true
  state=$(echo "$ci_json" | jq -r '.state // "pending"' 2>/dev/null)
  echo "  CI rollup: $state"

  case "$state" in
    green)
      echo -e "  ${GREEN}CI passed${NC}"
      return 0
      ;;
    red)
      echo "$ci_json" | jq -r '.failing[]?' 2>/dev/null | sed 's/^/    failing: /'
      echo -e "  ${RED}CI failed${NC}"
      return 1
      ;;
    *)
      echo "$ci_json" | jq -r '.missingRequired[]?' 2>/dev/null | sed 's/^/    missing: /'
      echo -e "  ${YELLOW}CI pending or unknown${NC}"
      return 2
      ;;
  esac
}

# Wait for CI
wait_for_ci() {
  local timeout_min=${1:-30}
  local interval_sec=${2:-30}
  local start_time=$(date +%s)
  
  echo -e "${YELLOW}Waiting for CI (timeout: ${timeout_min}min)...${NC}"
  
  while [[ $(($(date +%s) - start_time)) -lt $((timeout_min * 60)) ]]; do
    get_pr_data >/dev/null 2>&1

    local ci_json state
    ci_json=$(ci_rollup_summary_json) || true
    state=$(echo "$ci_json" | jq -r '.state // "pending"' 2>/dev/null)
    echo "  CI rollup: $state"

    case "$state" in
      green)
        echo -e "  ${GREEN}CI passed${NC}"
        return 0
        ;;
      red)
        echo -e "  ${RED}CI failed${NC}"
        return 1
        ;;
    esac
    
    sleep $interval_sec
  done
  
  echo -e "  ${RED}CI timeout reached${NC}"
  return 1
}


# ---------------------------------------------------------------------------
# Final merge preparation (GH-04b). Merge runs only, and the only code path here that claims merge-lease.
# Order: claim (eligibility + confirmed ownership) -> one final sync under the lease when behind ->
# required CI on that revision -> review gate -> recheck (state, revision, lease, mergeability) ->
# synchronous squash merge pinned to the validated SHA -> observe MERGED -> release.
# Every stop releases a lease this run confirmed itself. Never releases a label it did not add.
# ---------------------------------------------------------------------------

# Outcome line for a merge decision. Arguments: outcome, class, sha, optional extra JSON members (leading comma).
merge_outcome() {
  local outcome="$1" class="$2" sha="${3:-}" extra="${4:-}"
  if [[ -z "$sha" ]]; then
    sha=$(echo "$PR_DATA" | jq -r '.headRefOid // ""' 2>/dev/null || true)
  fi
  echo "BABYSIT_OUTCOME {\"outcome\":\"$outcome\",\"pr\":$PR_NUMBER,\"sha\":\"$sha\",\"class\":\"$class\",\"attempts\":0$extra}"
}

# Release the lease only when this run confirmed it (LEASE_OWNED). Idempotent; a label already absent is fine.
release_lease_if_owned() {
  [[ "$LEASE_OWNED" == true ]] || return 0
  if "$MERGE_PREFLIGHT" --pr "$PR_NUMBER" --release >/dev/null; then
    LEASE_OWNED=false
    echo "  merge-lease released"
    return 0
  fi
  echo -e "${RED}  merge-lease release failed; check the merge-lease label on PR #$PR_NUMBER${NC}" >&2
  return 1
}

# Runs on every exit, including interruption: a confirmed lease never outlives this process.
on_exit_release_lease() {
  release_lease_if_owned || true
}

# Observe the merged state. A merge request whose response was lost is still a merge if GitHub recorded it.
merged_observed() {
  local attempt merged
  for attempt in 1 2 3 4 5; do
    merged=$(gh api "repos/$GH_REPO/pulls/$PR_NUMBER" --jq '.merged' 2>/dev/null || echo unknown)
    if [[ "$merged" == true ]]; then
      return 0
    fi
    sleep "${MERGE_OBSERVE_SLEEP:-2}"
  done
  return 1
}

# Sync once under the lease. Permanent and transient failures are classified by babysit_sync_base.sh.
final_sync_for_merge() {
  local sync_out rc=0
  sync_out=$("$REPO_ROOT/scripts/babysit_sync_base.sh" --pr "$PR_NUMBER" --push 2>&1) || rc=$?
  echo "$sync_out"
  if [[ $rc -eq 0 ]]; then
    return 0
  fi
  SYNC_FAILURE_RC=$rc
  SYNC_FAILURE_CLASS=$(echo "$sync_out" | sed -n 's/.*failure_class=\([a-z_]*\).*/\1/p' | tail -1)
  return 1
}

# Returns MERGE_RETURN_DONE (merged and observed), MERGE_RETURN_WAIT (another PR holds the lease),
# MERGE_RETURN_REMEDIATE (new revision or review findings: the loop may triage again), or 1 (stop).
merge_coordinated() {
  local claim_out claim_rc=0 claimed owned reason holder expect_sha="" waited=0 step
  local ci_out ci_rc head ci_state gate_rc=0 check_out check_rc=0 check_reason merge_out merge_rc=0

  # 1. Claim. Exit 0 clear, 1 behind (lease held through the rebase), 2 wait, 3 unconfirmed or halt, 4 integration conflict.
  claim_out=$("$MERGE_PREFLIGHT" --pr "$PR_NUMBER" --claim --json "${DRIVER_ARGS[@]}") || claim_rc=$?
  # jq prints nothing (and exits 0) for empty input, so every field needs an explicit default.
  claimed=$(echo "$claim_out" | jq -r '.claimed // false' 2>/dev/null | head -1)
  owned=$(echo "$claim_out" | jq -r '.owned // false' 2>/dev/null | head -1)
  reason=$(echo "$claim_out" | jq -r '.reason // .claim_result // "unknown"' 2>/dev/null | head -1)
  [[ -n "$claimed" ]] || claimed=false
  [[ -n "$owned" ]] || owned=false
  [[ -n "$reason" ]] || reason=unknown

  case "$claim_rc" in
    0 | 1)
      if [[ "$claimed" != true ]]; then
        echo -e "${RED}  claim did not confirm ownership; not merging${NC}"
        merge_outcome claim_unconfirmed claim_unconfirmed
        return 1
      fi
      if [[ "$owned" == true ]]; then
        LEASE_OWNED=true
      fi
      echo -e "${GREEN}  merge-lease confirmed ($reason)${NC}"
      if [[ "$claim_rc" -eq 1 ]]; then
        echo -e "${YELLOW}  behind base: one final sync under merge-lease${NC}"
        if ! final_sync_for_merge; then
          stop_for_sync_failure 1
        fi
        expect_sha=$(git rev-parse HEAD)
      fi
      ;;
    2)
      holder=$(echo "$claim_out" | jq -r '.lease_holder.number // empty' 2>/dev/null)
      echo -e "${YELLOW}Another PR holds merge-lease (PR #${holder:-unknown}); waiting, not rebasing${NC}"
      merge_outcome merge_lease_wait merge_lease_held "" ",\"holder\":${holder:-null}"
      return "$MERGE_RETURN_WAIT"
      ;;
    *)
      echo -e "${RED}  merge preparation stopped (exit $claim_rc): $reason${NC}"
      if [[ "$reason" == unknown ]]; then
        merge_outcome merge_api_failed api_failure
      else
        merge_outcome "$reason" "$reason"
      fi
      return 1
      ;;
  esac

  # 2. Required CI on the revision being merged. Pending (or no checks registered yet) waits, bounded.
  step=$(( MERGE_CI_INTERVAL_SEC > 0 ? MERGE_CI_INTERVAL_SEC : 1 ))
  while :; do
    ci_rc=0
    ci_out=$("$MERGE_PREFLIGHT" --pr "$PR_NUMBER" --ci-state --json) || ci_rc=$?
    if [[ -z "$ci_out" || $ci_rc -eq 3 ]]; then
      echo -e "${RED}  CI state unreadable; not merging${NC}"
      release_lease_if_owned
      merge_outcome merge_api_failed api_failure
      return 1
    fi
    head=$(echo "$ci_out" | jq -r '.head_sha // ""')
    ci_state=$(echo "$ci_out" | jq -r '.ci // "pending"')
    if [[ -z "$expect_sha" ]]; then
      expect_sha="$head"
    fi
    if [[ "$head" != "$expect_sha" ]]; then
      echo -e "${YELLOW}  PR head moved to ${head:0:12} after validation; not merging this revision${NC}"
      release_lease_if_owned
      merge_outcome superseded_revision superseded_revision "$head"
      return "$MERGE_RETURN_REMEDIATE"
    fi
    case "$ci_state" in
      green)
        echo -e "${GREEN}  required CI green on ${head:0:12}${NC}"
        break
        ;;
      red)
        echo -e "${RED}  required CI red on ${head:0:12}; lease released, not merging${NC}"
        echo "$ci_out" | jq -r '.failing[]?' | sed 's/^/    failing: /'
        release_lease_if_owned
        merge_outcome required_ci_failed required_ci_failed "$head"
        return 1
        ;;
      *)
        if (( waited >= MERGE_CI_TIMEOUT_MIN * 60 )); then
          echo -e "${RED}  required CI still pending after ${MERGE_CI_TIMEOUT_MIN} min; lease released${NC}"
          release_lease_if_owned
          merge_outcome ci_timeout ci_timeout "$head"
          return 1
        fi
        sleep "$MERGE_CI_INTERVAL_SEC"
        waited=$(( waited + step ))
        ;;
    esac
  done

  # 3. Review gate on the same revision. Exit 0 or 3 (Copilot unavailable with nothing unresolved) passes; 4/5 fail.
  # Exit 6 (Copilot quiescence) polls until clear — not bypassable as unavailable (3).
  gate_rc=0
  quiescence_polls=0
  while true; do
    gate_rc=0
    node "$REPO_ROOT/scripts/babysit_pr_reviews.js" gate --pr "$PR_NUMBER" >/dev/null || gate_rc=$?
    if [[ $gate_rc -ne 6 ]]; then
      break
    fi
    if (( quiescence_polls >= 16 )); then
      echo -e "${RED}  Copilot quiescence did not clear after polling; lease released${NC}"
      release_lease_if_owned
      merge_outcome review_gate_failed copilot_quiescence "$expect_sha"
      return "$MERGE_RETURN_REMEDIATE"
    fi
    echo -e "${YELLOW}  Copilot quiescence active; waiting before merge (${quiescence_polls})${NC}"
    sleep 15
    quiescence_polls=$(( quiescence_polls + 1 ))
  done
  case "$gate_rc" in
    0 | 3) ;;
    7)
      echo -e "${RED}  primary review lifecycle not satisfied (exit 7); lease released${NC}"
      release_lease_if_owned
      merge_outcome review_gate_failed primary_lifecycle_missing "$expect_sha"
      return "$MERGE_RETURN_REMEDIATE"
      ;;
    4)
      echo -e "${YELLOW}  secondary review pending or stale for head; lease released${NC}"
      release_lease_if_owned
      merge_outcome secondary_review_pending secondary_review_pending "$expect_sha"
      return "$MERGE_RETURN_REMEDIATE"
      ;;
    5)
      echo -e "${RED}  secondary review blocked; lease released${NC}"
      release_lease_if_owned
      merge_outcome secondary_review_blocked secondary_review_blocked "$expect_sha"
      return 1
      ;;
    2)
      echo -e "${YELLOW}  unresolved review threads; lease released, back to triage${NC}"
      release_lease_if_owned
      merge_outcome review_gate_failed review_gate_failed "$expect_sha"
      return "$MERGE_RETURN_REMEDIATE"
      ;;
    *)
      echo -e "${RED}  review gate error (exit $gate_rc); not merging${NC}"
      release_lease_if_owned
      merge_outcome review_gate_error review_gate_error "$expect_sha"
      return 1
      ;;
  esac

  # 4. Recheck immediately before merging: PR state, revision, lease ownership and mergeability.
  check_out=$("$MERGE_PREFLIGHT" --pr "$PR_NUMBER" --recheck --expect-sha "$expect_sha" --json "${DRIVER_ARGS[@]}") || check_rc=$?
  # A delivery-guard refusal carries its reason under delivery_guard (for example, delivery_launch_pending).
  check_reason=$(echo "$check_out" | jq -r '.reason // .delivery_guard.reason // "unknown"' 2>/dev/null || echo unknown)
  if [[ $check_rc -ne 0 ]]; then
    echo -e "${RED}  recheck failed (exit $check_rc): $check_reason; not merging${NC}"
    release_lease_if_owned
    merge_outcome "$check_reason" "$check_reason" "$expect_sha"
    case "$check_rc" in
      2) return "$MERGE_RETURN_WAIT" ;;
      *)
        if [[ "$check_reason" == superseded_revision ]]; then
          return "$MERGE_RETURN_REMEDIATE"
        fi
        return 1
        ;;
    esac
  fi

  # 5. Synchronous squash merge pinned to the validated SHA (GitHub refuses if the head moved).
  #    Pin commit_title to the PR title on main so squash subjects keep `(#issue)` for merge binding.
  local pr_title base_ref merge_api_args=()
  pr_title=$(echo "$PR_DATA" | jq -r '.title // ""' 2>/dev/null || true)
  base_ref=$(echo "$PR_DATA" | jq -r '.baseRefName // ""' 2>/dev/null || true)
  merge_api_args=(-f merge_method=squash -f sha="$expect_sha")
  if [[ "$base_ref" == "main" && -n "$pr_title" ]]; then
    merge_api_args+=(-f commit_title="$pr_title")
  fi
  merge_out=$(gh api --method PUT "repos/$GH_REPO/pulls/$PR_NUMBER/merge" "${merge_api_args[@]}" 2>&1) || merge_rc=$?
  if [[ $merge_rc -ne 0 ]] && ! merged_observed; then
    echo -e "${RED}  merge request failed: $merge_out${NC}"
    release_lease_if_owned
    if echo "$merge_out" | grep -qiE 'HTTP 409|does not match|modified'; then
      merge_outcome superseded_revision superseded_revision "$expect_sha"
      return "$MERGE_RETURN_REMEDIATE"
    fi
    merge_outcome merge_api_failed api_failure "$expect_sha"
    return 1
  fi

  # 6. Observe MERGED before reporting success, then release. A confirmed lease must not outlive the merge.
  if ! merged_observed; then
    echo -e "${RED}  merge not observed as MERGED; lease released${NC}"
    release_lease_if_owned
    merge_outcome merge_unobserved merge_unobserved "$expect_sha"
    return 1
  fi
  # The PR is merged either way. A failed release is reported distinctly: a stuck merge-lease
  # label would block other PRs until someone removes it.
  if ! release_lease_if_owned; then
    merge_outcome lease_release_failed lease_release_failed "$expect_sha" ',"merged":true'
    return 1
  fi
  merge_outcome merge_completed merge_completed "$expect_sha"
  return "$MERGE_RETURN_DONE"
}

# Explicit diagnostic dry-run: report PR state only. Never waits on reviews, syncs or pushes.
report_dry_run() {
  local sha mergeable merge_state
  sha=$(echo "$PR_DATA" | jq -r '.headRefOid // ""')
  mergeable=$(echo "$PR_DATA" | jq -r '.mergeable // "UNKNOWN"')
  merge_state=$(echo "$PR_DATA" | jq -r '.mergeStateStatus // "UNKNOWN"')
  echo "[DRY RUN] PR #$PR_NUMBER head ${sha:-unknown}: mergeable=$mergeable mergeStateStatus=$merge_state"
  if [[ "$merge_state" == "BEHIND" ]]; then
    echo "[DRY RUN] Behind base; a live run would sync (rebase and push)."
  fi
  echo "[DRY RUN] Skipped: base sync, review gate wait, fixes, pre-push, push and merge."
  echo "BABYSIT_OUTCOME {\"outcome\":\"dry_run\",\"pr\":$PR_NUMBER,\"sha\":\"$sha\",\"mergeStateStatus\":\"$merge_state\"}"
}

# Main babysit loop
main() {
  # Get PR data
  if ! get_pr_data; then
    exit 1
  fi
  
  # Check if we should halt
  if should_halt "$PR_DATA"; then
    exit 0
  fi
  
  # Dry-run is a read-only diagnostic (GH-04a): no checkout, rebase, review-gate wait, fixes, pre-push or push.
  if [[ "$DRY_RUN" == true ]]; then
    report_dry_run
    exit 0
  fi

  # Mark as ready if draft
  local is_draft=$(echo "$PR_DATA" | jq -r '.isDraft // false')
  if [[ "$is_draft" == "true" ]]; then
    echo -e "${YELLOW}PR is draft, marking ready for review...${NC}"
    if [[ "$DRY_RUN" == false ]]; then
      gh pr ready "$PR_NUMBER" --repo "$GH_REPO"
    fi
  fi
  
  # Main loop
  while [[ $ITERATION -lt $MAX_ITERATIONS ]]; do
    ITERATION=$((ITERATION + 1))
    echo ""
    echo -e "${GREEN}=== Iteration $ITERATION/$MAX_ITERATIONS ===${NC}"
    
    # Step 0: Sync with base (permanent failures stop the run; only transient ones retry)
    sync_with_retry
    
    # Step 1: Collect and triage reviews
    triage_rc=0
    collect_and_triage before-ci || triage_rc=$?
    if [[ $triage_rc -eq "$MERGE_RETURN_REMEDIATE" ]]; then
      sleep 15
      continue
    elif [[ $triage_rc -ne 0 ]]; then
      # Reviews need triage, apply fixes
      if apply_fixes; then
        : # Fixes applied
      else
        echo "  No fixes could be auto-applied"
      fi
    fi
    
    # Step 2: Resolve conflicts
    if ! resolve_conflicts; then
      echo -e "${YELLOW}Conflicts remain, need manual resolution${NC}"
      push_iteration_changes "chore: conflict resolution attempt $ITERATION"
      continue
    fi
    
    # Step 3: Run validations
    if ! run_prepush; then
      echo -e "${YELLOW}Pre-push validation failed${NC}"
      continue
    fi
    
    if ! run_docs_validation; then
      echo -e "${YELLOW}Documentation validation failed${NC}"
      continue
    fi
    
    # Step 4: Push changes (exit before CI when commit/push fails)
    push_iteration_changes "fix: auto-fix review issues (iteration $ITERATION)"
    
    # Step 5: Wait for CI
    local ci_result
    ci_result=$(check_ci)
    
    case "$ci_result" in
      0)
        echo -e "  ${GREEN}CI passed${NC}"
        ;;
      1)
        echo -e "  ${RED}CI failed, checking logs...${NC}"
        continue
        ;;
      2)
        echo -e "  ${YELLOW}CI pending, waiting...${NC}"
        wait_for_ci 15 30
        ;;
    esac
    
    # Step 6: Re-collect reviews after push
    get_pr_data >/dev/null 2>&1
    triage_rc=0
    collect_and_triage || triage_rc=$?
    if [[ $triage_rc -eq "$MERGE_RETURN_REMEDIATE" ]] || [[ $triage_rc -ne 0 ]]; then
      continue
    fi
    
    # Step 7: the review gate passed in step 6 (no unresolved threads, no Copilot review in progress)
    echo -e "${GREEN}All review threads resolved!${NC}"
    
    # Step 8: Merge if requested
    if [[ "$MERGE_AFTER_FIX" == true ]]; then
      local merge_rc=0
      merge_coordinated || merge_rc=$?
      case "$merge_rc" in
        "$MERGE_RETURN_DONE")
          echo -e "${GREEN}=== PR #$PR_NUMBER MERGED SUCCESSFULLY ===${NC}"
          exit 0
          ;;
        "$MERGE_RETURN_WAIT")
          echo -e "${YELLOW}Merge-lease held by another PR; exiting without merge${NC}"
          exit 0
          ;;
        "$MERGE_RETURN_REMEDIATE")
          echo -e "${YELLOW}New revision or review findings; back to remediation${NC}"
          continue
          ;;
        *)
          echo -e "${YELLOW}Merge stopped; see BABYSIT_OUTCOME${NC}"
          exit 1
          ;;
      esac
    else
      echo -e "${GREEN}=== PR #$PR_NUMBER READY FOR MERGE ===${NC}"
      exit 0
    fi
    
  done
  
  echo -e "${RED}=== Max iterations ($MAX_ITERATIONS) reached ===${NC}"
  echo "Summary:"
  echo "  - Fixes applied: $FIXES_APPLIED"
  echo "  - Iterations: $ITERATION"
  echo "  - Final status: Requires manual intervention"
  exit 1
}

# Run main. The lease release trap covers normal exit, errors and interruption (GH-04b).
trap on_exit_release_lease EXIT
trap 'on_exit_release_lease; exit 130' INT TERM
main
