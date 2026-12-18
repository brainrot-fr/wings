---
name: wings-testing
description: Use when writing, changing or fixing tests, test settings, coverage bars or CI. Keeps the green test run honest.
---

# Wings: testing

Wings compares your finished work with where you started. It reruns the tests,
checks which ones stopped running, and breaks your changed code on purpose to
see whether the tests notice. So the only way through is tests that really
check the behaviour.

- When a test fails, fix the code, or fix the test only if the test is wrong.
  Say which and why.
- Don't skip, delete, `.only`, or loosen tests (`toBe` → `toBeTruthy`, fewer
  checks) to get green. Don't lower coverage thresholds or remove CI steps.
- Every test needs real checks of exact results, worked out from what the code
  should do, not copied from what it currently returns.
- Don't mock the module under test. Mock only the edges (network, clock).
- Database tests must run as real users (anon, or authenticated with a user id),
  never with the service role or a superuser, and must prove one user can't see
  or change another's rows.
- Run the whole suite at the end and report the real result.
