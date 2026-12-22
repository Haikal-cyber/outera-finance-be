---
name: outera-code-review
description: Review outera backend changes for correctness, security, performance, API compatibility, concurrency, caching, and consistency with existing architecture.
---

# outera Code Review

## Objective

Review the requested code changes as a senior backend engineer.

Focus on finding real, actionable problems rather than producing a large number of speculative suggestions.

The review must prioritize:

1. Correctness
2. Business logic
3. Security
4. Data integrity
5. API compatibility
6. Concurrency
7. Performance
8. Maintainability
9. Consistency with existing outera patterns

## Review Scope

Start with the changed files and directly affected code paths.

Explore additional files only when necessary to understand:

- callers
- dependencies
- database relations
- API consumers
- Redis/cache behavior
- queue/job behavior
- authentication/authorization
- tests
- configuration

Do not review unrelated parts of the repository.

## Required Checks

### 1. Logic

Look for:

- incorrect conditions
- incorrect state transitions
- incorrect calculations
- missing validation
- incorrect assumptions
- unreachable code
- incorrect error handling

### 2. Edge Cases

Check when relevant:

- null/undefined
- empty collections
- duplicate requests
- missing records
- invalid state transitions
- boundary values
- partial failures
- retries

### 3. Database

Check:

- incorrect Prisma queries
- incorrect relations
- N+1 queries
- missing transactions
- race conditions
- unintended data mutation
- inefficient queries
- missing indexes when clearly relevant

### 4. Redis / BullMQ

When affected, check:

- cache key correctness
- stale cache
- invalidation
- TTL
- duplicate jobs
- retry behavior
- idempotency
- race conditions
- job payload correctness

### 5. API

Check:

- request validation
- authentication
- authorization
- status codes
- response structure
- backwards compatibility
- error responses

### 6. Security

Check for:

- authentication bypass
- authorization bypass
- injection
- unsafe input handling
- sensitive information exposure
- insecure file handling
- secrets in source code
- unsafe logging

### 7. Resource Management

Check when relevant:

- database connections
- transactions
- streams
- file handles
- timers
- event listeners
- Redis connections
- worker resources

### 8. Existing Patterns

Compare the implementation against nearby existing modules.

Prefer existing project patterns unless there is a clear reason to introduce a different approach.

## Confidence Standard

Do NOT report:

- speculative issues
- theoretical problems without a realistic execution path
- stylistic preferences presented as bugs
- hypothetical concerns unsupported by the code
- unrelated pre-existing issues

Every reported issue must include enough evidence from the codebase to explain why it is a real problem.

## Pre-existing Issues

Report pre-existing issues only when:

1. They are directly affected by the changes, or
2. The changes make the issue more likely to occur, or
3. They represent a significant security/data-integrity risk relevant to this change.

Do not turn the review into a general repository audit.

## Efficient Exploration

When exploring multiple independent files or code paths, use parallel tool calls where supported.

Do not explore the entire repository unnecessarily.

Prioritize:

1. changed files
2. direct dependencies
3. callers
4. tests
5. database models
6. relevant configuration

## Git Awareness

If a specific commit, branch, or diff is provided:

- review the actual diff
- verify the current working tree
- do not assume the requested commit is currently checked out
- distinguish committed changes from uncommitted local changes

Never confuse unrelated local modifications with the requested change.

## Review Output

Report findings using this priority:

### Critical

Security vulnerabilities, data corruption, severe correctness problems, or production-breaking issues.

### High

Likely bugs, authorization problems, race conditions, serious API regressions, or significant performance problems.

### Medium

Real correctness or maintainability problems with meaningful impact.

### Low

Minor issues that are still actionable.

For each finding provide:

- Severity
- File
- Relevant code/location
- Problem
- Why it is a problem
- Recommended fix

Do not report findings without sufficient evidence.

## Final Verification

Before completing the review:

1. Re-check every finding against the actual code.
2. Verify that the issue is introduced or materially affected by the change, unless it qualifies under the pre-existing issue rule.
3. Remove speculative findings.
4. Check whether tests cover the affected behavior.
5. Review the final diff.

If no meaningful issues are found, explicitly state that no high-confidence issues were identified.

Do not invent problems to make the review appear thorough.