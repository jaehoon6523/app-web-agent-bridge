# H08 고정 소스 시험 결과

TAP에서 시험명·결과와 집계만 발췌했다. 원본 파일 지문은 H08-F02-proof.json에 있다.

## H08-F02-fixed-tests.tap

~~~text
ok 1 - a reviewer question waits for a human answer and re-reviews the same candidate under a new manifest
ok 2 - VAL-08/09: arbitrary commands and escaping code paths return unavailable without execution
ok 3 - VAL-11: disconnected review remains recovery-required and is not resent on restart
ok 4 - VAL-12: evidence exhaustion preserves the request, format exhaustion preserves the error
ok 5 - VAL-14: restart distinguishes base, exact applied candidate, and unrelated target state
ok 6 - VAL-13: moved target base prevents application and preserves unrelated changes
ok 7 - captured source bytes are durable and cannot drift with the mutable workspace
ok 8 - old score-based PASS cannot acquire current application authority
ok 9 - history remains readable without a configured Codex executable
ok 10 - total deadline stops pending worker creation without dispatching an implementation
ok 11 - requirements cannot change contents under a previously used revision
ok 12 - CODE_WORKER_MODEL overrides the fake Codex default on thread/start and turn/start
ok 13 - model_not_found persists one failed Worker turn without redispatch, capture or application
ok 14 - initial snapshot repairs a marker-only exclude file and verifies protected staged paths
ok 15 - captures new, changed, deleted and binary files without changing the worker index; applies stored bytes
not ok 16 - filesystem aliases of the selected Git root preserve its identity
not ok 17 - preflight accepts an existing root when the legacy resolver retains its alias
not ok 18 - a subdirectory reached through a root alias is still refused
not ok 19 - an aliased target can capture, apply and remove only its registered worktree
not ok 20 - a separate repository with the same HEAD is never a registered cleanup target
ok 21 - rejects a dirty target without overwriting user changes
ok 22 - rejects corrupted artifact bytes and unrelated artifact substitution
ok 23 - rejects no-op capture, changed target HEAD and a repository subdirectory
ok 24 - a changed second Git snapshot is distinguishable from stable capture
ok 25 - missing worker executable rejects creation without crashing the controller
ok 26 - worker exit rejects its pending turn and prevents subsequent submissions
ok 27 - worker adapter contract accepts provider-neutral workers
ok 28 - worker adapter contract rejects incomplete workers
ok 29 - completion persists provider model session usage and text
ok 30 - generic worker does not inherit controller secrets
ok 31 - generic worker close waits for process exit
ok 32 - generic worker close is idempotent after external process exit
ok 33 - generic worker fails after repeated malformed protocol output
# tests 33
# pass 28
# fail 5
# cancelled 0
# skipped 0
# todo 0
~~~

## H08-F02-fixed-tests-host.tap

~~~text
ok 1 - a reviewer question waits for a human answer and re-reviews the same candidate under a new manifest
ok 2 - VAL-08/09: arbitrary commands and escaping code paths return unavailable without execution
ok 3 - VAL-11: disconnected review remains recovery-required and is not resent on restart
ok 4 - VAL-12: evidence exhaustion preserves the request, format exhaustion preserves the error
ok 5 - VAL-14: restart distinguishes base, exact applied candidate, and unrelated target state
ok 6 - VAL-13: moved target base prevents application and preserves unrelated changes
ok 7 - captured source bytes are durable and cannot drift with the mutable workspace
ok 8 - old score-based PASS cannot acquire current application authority
ok 9 - history remains readable without a configured Codex executable
ok 10 - total deadline stops pending worker creation without dispatching an implementation
ok 11 - requirements cannot change contents under a previously used revision
ok 12 - CODE_WORKER_MODEL overrides the fake Codex default on thread/start and turn/start
ok 13 - model_not_found persists one failed Worker turn without redispatch, capture or application
ok 14 - initial snapshot repairs a marker-only exclude file and verifies protected staged paths
ok 15 - captures new, changed, deleted and binary files without changing the worker index; applies stored bytes
ok 16 - filesystem aliases of the selected Git root preserve its identity
ok 17 - preflight accepts an existing root when the legacy resolver retains its alias
ok 18 - a subdirectory reached through a root alias is still refused
ok 19 - an aliased target can capture, apply and remove only its registered worktree
ok 20 - a separate repository with the same HEAD is never a registered cleanup target
ok 21 - rejects a dirty target without overwriting user changes
ok 22 - rejects corrupted artifact bytes and unrelated artifact substitution
ok 23 - rejects no-op capture, changed target HEAD and a repository subdirectory
ok 24 - a changed second Git snapshot is distinguishable from stable capture
ok 25 - missing worker executable rejects creation without crashing the controller
ok 26 - worker exit rejects its pending turn and prevents subsequent submissions
ok 27 - worker adapter contract accepts provider-neutral workers
ok 28 - worker adapter contract rejects incomplete workers
ok 29 - completion persists provider model session usage and text
ok 30 - generic worker does not inherit controller secrets
ok 31 - generic worker close waits for process exit
ok 32 - generic worker close is idempotent after external process exit
ok 33 - generic worker fails after repeated malformed protocol output
# tests 33
# pass 33
# fail 0
# cancelled 0
# skipped 0
# todo 0
~~~
