const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const owner = Object.fromEntries(['currentDeliveryId', 'sessionId', 'runId', 'conversationUrl'].map(key => [key, query.get(key)]));
const attachmentProbeKey = owner.currentDeliveryId ? 'plain-attachment-probe:' + owner.currentDeliveryId : null;
let attachmentProbeAttempted = Boolean(attachmentProbeKey && sessionStorage.getItem(attachmentProbeKey));
let parkAttempted = false;
$('owner').textContent = JSON.stringify(owner, null, 2);
$('target').textContent = '대상 전송: ' + (owner.currentDeliveryId || '확인 불가');
function showConversationLink(observed = null) {
  const link = $('conversation');
  link.hidden = true;
  try {
    const url = new URL(observed?.conversationUrl ?? owner.conversationUrl);
    if (url.protocol === 'https:' && ['chatgpt.com', 'claude.ai'].includes(url.hostname)) {
      link.href = url.href;
      link.textContent = observed ? '전송 뒤 관측된 대화 확인' : '원래 대화 확인';
      link.hidden = false;
    }
  } catch {}
}
showConversationLink();
let token = '', observation = null, busy = false, assistantCopyProbeAttempted = false;
async function request(url, options = {}) {
  const requestToken = token;
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(30_000), cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...(requestToken ? { Authorization: 'Bearer ' + requestToken } : {}) } });
  if (response.status === 401 && token === requestToken) token = '';
  const result = await response.json();
  const requestId = result?.requestId ?? result?.diagnostic?.requestId ?? response.headers?.get('X-Inspection-Request-Id');
  if (requestId && result && typeof result === 'object' && !result.requestId) result.requestId = requestId;
  if (!response.ok) {
    const error = new Error(result.error || '전송 상태를 확인하지 못했습니다.');
    error.httpStatus = response.status || 409;
    error.code = result.code;
    error.diagnostic = result.diagnostic;
    error.requestId = requestId;
    throw error;
  }
  return result;
}
async function requestWithSession(url, options, renewSession = true) {
  if (!token) token = (await request('/api/dashboard/session', { method: 'POST', body: '{}' })).token;
  try { return await request(url, options); }
  catch (error) {
    if (renewSession && error.httpStatus === 401) return requestWithSession(url, options, false);
    throw error;
  }
}
function readObservation() {
  return requestWithSession('/api/delivery-review?' + new URLSearchParams(owner));
}
const terminalRecord = record => record?.active === false && ['DISCARDED', 'RECOVERY_DISCARDED'].includes(record.state)
  && record.responseStored === false && !['ACK_PENDING', 'ACKNOWLEDGED'].includes(record.processingState);
const responseEvidence = record => record?.responseStored === true
  || ['ACK_PENDING', 'ACKNOWLEDGED'].includes(record?.processingState)
  || ['ACK_PENDING', 'ACKNOWLEDGED'].includes(record?.state);
const pageUnconfirmed = (seen, terminal) => !seen?.pageReachable || (terminal && !seen.pageIdentityConfirmed)
  || seen.pageBusy !== false || seen.generating !== false;
function clearObservation() {
  observation = null;
  $('recordStatus').textContent = '브리지 기록: 확인 불가';
  $('serverState').textContent = '서버 기록: 확인 불가';
  $('extensionState').textContent = '확장 기록: 확인 불가';
  $('arrivalState').textContent = '요청 도착: 확인 불가';
  $('completionState').textContent = '응답 생성·중단: 확인 불가';
  $('persistenceState').textContent = 'Bridge 저장: 확인 불가';
  $('ackState').textContent = 'ACK: 확인 불가';
  $('chatgptState').textContent = 'ChatGPT 처리 결과: 미확정';
  $('actionState').textContent = '조치 상태: 최종 확인 필요';
  $('details').textContent = '';
}
function renderObservation(value) {
  observation = value;
  const { server, extension: seen } = value;
  const record = server?.status === 'MATCHED' ? server.records?.[0] : null;
  showConversationLink(record?.observedConversation);
  $('inspectPrompt').hidden = !record?.observedConversation;
  $('inspectPrompt').disabled = seen?.available === false;
  const terminal = terminalRecord(record);
  const notDispatched = record?.state === 'NOT_DISPATCHED';
  const stillOwned = seen?.currentDeliveryId === owner.currentDeliveryId
    || seen?.otherActiveDeliveries?.some(slot => slot.deliveryId === owner.currentDeliveryId);
  const completed = seen?.phase === 'RESPONSE_OBSERVED';
  const confirmedPage = seen?.pageIdentityConfirmed === true;
  const aligned = server?.status === 'MATCHED' && ((record?.active && seen?.exact)
    || (!record?.active && terminal && seen?.discardConfirmed)
    || (!record?.active && record?.state === 'ACKNOWLEDGED' && seen?.ackConfirmed));
  const status = !server || !seen || server.status === 'UNAVAILABLE' ? '확인 불가'
    : seen.available === false ? '서버 기록만 확인됨'
    : notDispatched ? '미전송 확인됨' : aligned ? '일치' : '기록 불일치';
  $('recordStatus').textContent = '브리지 기록: ' + status;
  $('serverState').textContent = '서버 기록: ' + (server?.status === 'MATCHED'
    ? notDispatched ? '보내기 전에 종료됐습니다.'
      : record?.active ? '해당 전송이 활성 상태입니다.' : terminal ? '해당 전송은 이미 폐기되었습니다.' : '해당 전송이 종료되어 있습니다.'
    : server?.status === 'MISSING' ? '대응 전송 기록이 없습니다.'
      : server?.status === 'MISMATCH' ? '전송 식별자가 다른 기록이 있습니다.' : '확인 불가');
  $('extensionState').textContent = '확장 기록: ' + (notDispatched && seen?.available !== false
    ? stillOwned ? '미전송 소유권이 남아 있습니다.' : '이 미전송 건의 소유권이 없습니다.'
    : seen?.exact ? '해당 전송의 소유권이 남아 있습니다.'
    : seen?.discardConfirmed ? '해당 전송의 소유권 정리 영수증이 확인됐습니다.'
      : seen?.ackConfirmed ? 'ACK 영수증이 확인됐습니다.' : seen?.recordMissing ? '대응 전송 기록이 없습니다.' : '소유권 확인 불가');
  $('arrivalState').textContent = '요청 도착: ' + (notDispatched ? '보내기를 실행하지 않았습니다.' : completed || record?.responseStored === true
    ? '해당 전송의 응답 기록이 확인됐습니다.'
    : confirmedPage && seen?.activeRequestMatches === true
      ? '확장이 해당 요청을 처리 중입니다. ChatGPT 제출 여부는 미확정입니다.'
    : seen?.exact ? '확장 소유권은 확인됐지만 대화 페이지 도착은 확인되지 않았습니다.'
      : '대화 페이지 도착 여부는 미확정입니다.');
  $('completionState').textContent = '응답 생성·중단: ' + (completed
    ? '확장에서 해당 전송의 완료 응답을 관측했습니다.'
    : confirmedPage && seen?.generating === true ? '대화 탭에서 생성 중입니다. 이 전송의 응답인지는 미확정입니다.'
      : confirmedPage && seen?.generating === false ? '현재 대화 탭은 생성 중이 아닙니다. 중단 여부는 미확정입니다.'
        : '생성 완료·중단 여부는 미확정입니다.');
  $('persistenceState').textContent = 'Bridge 저장: ' + (record?.responseStored === true
    ? '완료 응답이 저장되어 있습니다.'
    : record?.responseStored === false ? '이 Bridge 기록에서 완료 응답 저장을 확인하지 못했습니다.'
      : '저장 여부는 미확정입니다.');
  $('ackState').textContent = 'ACK: 서버 ' + (record?.processingState === 'ACKNOWLEDGED' || record?.state === 'ACKNOWLEDGED'
    ? '완료' : record?.processingState === 'ACK_PENDING' ? '저장 후 대기' : '확인 안 됨')
    + ' · 확장 ' + (seen?.ackConfirmed === true ? '영수증 확인' : '영수증 미확인');
  $('chatgptState').textContent = 'ChatGPT 처리 결과: ' + (notDispatched ? '미전송' : record?.responseStored
    ? '응답 저장 근거가 있습니다. 실제 페이지 상태는 별도 확인이 필요합니다.'
    : responseEvidence(record) ? '서버의 ACK 상태와 응답 저장 근거가 일치하지 않습니다. 기록을 보존하고 다시 확인하세요.'
      : seen?.hasCompletedDelivery === true || seen?.phase === 'RESPONSE_OBSERVED'
        ? '확장에 완료 응답이 남아 있습니다. 다른 전송의 응답일 수도 있으므로 기록을 보존하고 귀속을 확인하세요.'
        : seen?.hasCompletedDelivery !== false ? '확장의 완료 응답 보유 여부를 확인할 수 없습니다. 기록을 보존하세요.'
          : terminal && seen?.discardConfirmed
            ? '완료 응답을 확인하지 못한 상태에서 전송을 닫았습니다. 실제 전송·응답 여부는 미확정이며 원래 페이지 상태도 별도 확인이 필요합니다.'
            : '완료 응답은 확인되지 않았습니다. 전송은 아직 닫혔다고 확인되지 않았으며 처리 결과는 미확정입니다.');
  $('details').textContent = JSON.stringify(value, null, 2);
  $('discardTitle').textContent = terminal ? '확장에 남은 이 전송의 소유권 기록 정리' : '이 전송의 브리지 소유권 기록 정리';
  $('ownershipText').textContent = terminal
    ? '서버에서 이미 폐기된 이 전송의 확장 잔존 소유권만 정리하며, ChatGPT 결과 미확정 및 자동 재전송하지 않음을 확인했습니다.'
    : seen?.recordMissing
      ? '확장에 대응 기록이 없어 이 전송의 서버 기록만 정리하며, ChatGPT 결과 미확정 및 자동 재전송하지 않음을 확인했습니다.'
      : '대상 전송의 브리지 소유권 기록만 정리하며, ChatGPT 결과 미확정 및 자동 재전송하지 않음을 확인했습니다.';
  capabilities();
}
function capabilities() {
  const seen = observation?.extension;
  const record = observation?.server?.status === 'MATCHED' ? observation.server.records?.[0] : null;
  const recoverPlainDiff = $('recoverPlainDiff');
  const attachment = record?.expectedAttachment;
  const observed = record?.observedConversation;
  const exactObservedOwner = record?.kind === 'PLAIN' && record.runId === owner.runId
    && record.sessionId === owner.sessionId && record.deliveryId === owner.currentDeliveryId
    && observed?.conversationId && observed?.userMessageId && Number.isSafeInteger(observed?.tabId);
  $('verifyCopiedPrompt').hidden = !exactObservedOwner;
  $('verifyCopiedPrompt').disabled = busy;
  $('verifyAssistantCopy').hidden = !exactObservedOwner;
  $('verifyAssistantCopy').disabled = busy || assistantCopyProbeAttempted;
  $('inspectOriginalPrompt').hidden = !exactObservedOwner;
  $('inspectOriginalPrompt').disabled = busy;
  $('inspectMessageControls').hidden = !exactObservedOwner;
  $('inspectMessageControls').disabled = busy;
  $('parkObservedDelivery').hidden = !(exactObservedOwner && record.state === 'UNRESOLVED'
    && record.runStatus === 'FAILED' && seen?.exact === true && seen.currentDeliveryId === owner.currentDeliveryId
    && seen.pageReachable === true && seen.pageBusy === false && seen.generating === false && seen.extensionBusy === false);
  $('parkObservedDelivery').disabled = busy || parkAttempted;
  const verifyAttachment = $('verifyAttachment');
  verifyAttachment.hidden = !(record?.kind === 'PLAIN' && record.runId === owner.runId
    && record.sessionId === owner.sessionId && record.deliveryId === owner.currentDeliveryId
    && attachment?.fileName === 'review.diff' && Number.isSafeInteger(attachment.utf8Bytes)
    && /^[a-f0-9]{64}$/u.test(attachment.sha256 ?? '') && observed?.conversationId
    && observed?.userMessageId && observed?.tabId);
  verifyAttachment.disabled = busy || attachmentProbeAttempted;
  recoverPlainDiff.hidden = !(record?.kind === 'PLAIN' && record.state === 'ACK_PENDING'
    && record.attachmentExpected === true && record.attachmentVerified === false && seen?.available !== false);
  recoverPlainDiff.disabled = busy;
  const terminal = terminalRecord(record);
  const canDiscard = observation?.server?.status === 'MATCHED' && !responseEvidence(record)
    && seen?.phase !== 'RESPONSE_OBSERVED' && seen?.hasCompletedDelivery === false
    && !observation.server.otherActive && !seen.otherActive
    && (seen?.exact || seen?.discardConfirmed || seen?.recordMissing) && (record?.active || terminal)
    && ['PREPARATION', 'REVIEW', 'PLAIN'].includes(record.kind) && !seen.extensionBusy && !seen.pageBusy && !seen.generating
    && (record.kind !== 'PLAIN' || (record.runStatus !== 'RUNNING' && (seen.exact || seen.discardConfirmed)))
    && (!terminal || (seen.terminalDiscardProtocol === 1 && !seen.ackConfirmed && (seen.exact || seen.discardConfirmed)));
  $('discardPanel').hidden = !canDiscard;
  const unknown = pageUnconfirmed(seen, terminal);
  $('pageUnknownLabel').hidden = !canDiscard || !unknown;
  const ackPending = observation?.server?.status === 'MATCHED' && ['REVIEW', 'PLAIN'].includes(record?.kind)
    && record.active && seen?.phase === 'ACK_PENDING'
    && (seen.exact || seen.ackConfirmed || (record.kind === 'PLAIN' && observation.canRestoreParkedResponse === true));
  const canAcknowledge = observation?.canAcknowledge === undefined
    ? ackPending && record.kind === 'REVIEW'
      && !observation.server.otherActive && !seen.otherActive && !seen.extensionBusy && !seen.pageBusy && !seen.generating
    : observation.canAcknowledge === true;
  $('ack').hidden = !ackPending;
  $('ack').textContent = record?.kind === 'PLAIN' && record.evidenceVerified !== true
    ? '저장된 응답 증거 복구 후 ACK' : '저장된 응답의 ACK 확인';
  $('ack').disabled = busy || !ackPending || !canAcknowledge;
  $('preparationRecovery').hidden = !(record?.kind === 'PREPARATION' && record?.active);
  const action = !observation ? '확인 불가'
    : seen?.available === false ? '확장 연결 확인 필요 · 조치 불가'
    : record?.state === 'NOT_DISPATCHED' ? seen?.currentDeliveryId === owner.currentDeliveryId
      || seen?.otherActiveDeliveries?.some(slot => slot.deliveryId === owner.currentDeliveryId)
      ? '확장 소유권 확인 대기' : '미전송 종료'
    : seen?.generating || seen?.pageBusy || seen?.extensionBusy ? '대상 탭 작업 또는 생성 상태 확인 필요'
      : observation.server?.otherActive ? '다른 서버 소유 범위 보존 중'
        : seen?.otherActive && canAcknowledge ? `다른 전송 소유 범위 ${seen.otherActiveDeliveries?.length ?? ''}건 보존 중 · 대상 응답 확인 가능`
          : seen?.otherActive ? '다른 전송 소유 범위 보존 중 · 정리 불가'
        : (responseEvidence(record) || seen?.hasCompletedDelivery || seen?.phase === 'RESPONSE_OBSERVED') && record?.active
          ? '응답 상태 확인 또는 ACK 필요 · 기록 정리 불가'
          : seen?.discardConfirmed && terminal ? '브리지 소유권 기록 정리 완료'
            : seen?.ackConfirmed && record?.state === 'ACKNOWLEDGED' ? 'ACK 확인 완료'
            : canDiscard ? '정리 가능 · 명시적 확인 필요'
              : observation.server?.status === 'MISSING' ? '서버 기록 없음 · 확장 팝업에서 확인'
                : '정리 불가 · 상태 또는 대상 확인 필요';
  $('actionState').textContent = '조치 상태: ' + action;
  $('discard').disabled = busy || !canDiscard || !$('ownership').checked || $('reason').value.trim().length < 3
    || (unknown && !$('pageUnknown').checked);
}
async function inspect() {
  if (busy) return;
  busy = true; $('inspect').disabled = true;
  $('ownership').checked = false; $('pageUnknown').checked = false; capabilities();
  try {
    renderObservation(await readObservation());
    $('status').textContent = '상태 확인 완료. 브리지 기록과 ChatGPT 처리 결과는 별개입니다.';
  } catch (error) {
    clearObservation();
    $('status').textContent = error.message + '\n기록은 변경하지 않았습니다.';
  } finally { busy = false; $('inspect').disabled = false; capabilities(); }
}
$('inspect').addEventListener('click', () => void inspect());
async function inspectPrompt(openMissing = false) {
  $('inspectPrompt').disabled = true;
  $('openPromptTab').hidden = true;
  try {
    const result = openMissing
      ? await requestWithSession('/api/message-dom-inspection/open-plain-tab', { method:'POST', body:JSON.stringify(owner) })
      : await requestWithSession('/api/message-dom-inspection?' + new URLSearchParams(owner));
    const summary = result.result === 'OPENED' ? '기록된 대화를 열었습니다. 페이지가 로드된 뒤 제출된 본문을 대조할 수 있습니다.'
      : result.result !== 'FOUND' ? '같은 사용자 메시지를 탭에서 확인하지 못했습니다.'
      : !result.diff ? '메시지는 확인했지만 화면에서 완전한 Diff를 추출할 수 없습니다.'
        : '브라우저 Diff ' + result.diff.utf8Bytes + '바이트 · 원본 ' + (result.diffMatch === true ? '일치' : '미확인 또는 불일치');
    const body = result.bodyMatch === true ? ' · 요청 본문 일치'
      : result.bodyMatch === false ? ' · 요청 본문 불일치' : '';
    if (!openMissing && result.result === 'FOUND' && !result.diff) {
      $('openPromptTab').textContent = '대화에서 전체 본문 펼쳐 대조';
      $('openPromptTab').hidden = false;
    }
    $('promptInspection').textContent = summary + body;
    $('details').textContent = JSON.stringify({ ...observation, promptInspection:result }, null, 2);
  } catch (error) {
    const explanations = {
      TAB_CHANGED: '확장에 연결된 브라우저에서 기록과 일치하는 대화 탭을 확인하지 못했거나 조회 중 탭이 바뀌었습니다.',
      TAB_NOT_FOUND: '확장에 연결된 브라우저에 기록된 대화 탭이 없습니다.',
      AMBIGUOUS: '기록된 대화에 해당하는 탭이 여러 개 있어 본문을 조회하지 않았습니다.',
      PLAIN_OBSERVATION_UNAVAILABLE: '서버 기록에서 제출된 대화와 메시지 ID를 확인하지 못했습니다.',
      INVALID_DOM_INSPECTION_REQUEST: '본문 대조 요청이 거부됐습니다. 서버와 확장이 같은 수정본을 사용하는지 확인해야 합니다.',
    };
    $('openPromptTab').textContent = '연결된 브라우저에서 대화 열기';
    $('openPromptTab').hidden = !['TAB_NOT_FOUND', 'TAB_CHANGED'].includes(error.code) || openMissing;
    $('promptInspection').textContent = explanations[error.code] ?? error.message;
    $('details').textContent = JSON.stringify({ ...observation,
      promptInspection: { code:error.code ?? null, diagnostic:error.diagnostic ?? null } }, null, 2);
  } finally { $('inspectPrompt').disabled = observation?.extension?.available === false; }
}
$('inspectPrompt').addEventListener('click', () => void inspectPrompt());
$('openPromptTab').addEventListener('click', () => void inspectPrompt(true));
$('parkObservedDelivery').addEventListener('click', async () => {
  if (busy || parkAttempted || $('parkObservedDelivery').hidden) return;
  parkAttempted = true;
  busy = true; capabilities();
  try {
    const { runId, sessionId, currentDeliveryId } = owner;
    const result = await requestWithSession('/api/plain-worker-loop/prepare-review-tab', {
      method:'POST', body:JSON.stringify({ role:'CRITIC', parkDelivery:{ runId, sessionId, currentDeliveryId } }),
    }, false);
    const after = await readObservation();
    renderObservation(after);
    const parked = after.extension?.otherActiveDeliveries?.some(slot => slot.runId === runId
      && slot.sessionId === sessionId && slot.deliveryId === currentDeliveryId);
    const preserved = parked && after.extension?.currentDeliveryId === null;
    $('promptInspection').textContent = preserved ? '이 전송의 소유권을 보존했습니다.'
      : '전송 소유권의 보존을 확인하지 못했습니다.';
    $('details').textContent = JSON.stringify({ ...after, parkingDiagnostic:{
      preserved, preparationTab:result.tab?.tabId ?? null,
    } }, null, 2);
  } catch (error) {
    await readObservation().then(renderObservation).catch(() => {});
    const restored = observation?.extension;
    const preserved = restored?.currentDeliveryId === null && restored.otherActiveDeliveries?.some(slot =>
      slot.runId === owner.runId && slot.sessionId === owner.sessionId && slot.deliveryId === owner.currentDeliveryId);
    $('promptInspection').textContent = `${preserved ? '전송 소유권 보존 확인 · 새 탭 검사 실패' : '전송 보존 검사 실패'} · HTTP ${error.httpStatus ?? '미확인'} · ${error.code ?? '미확인'}`;
    $('details').textContent = JSON.stringify({ ...observation, parkingDiagnostic:{
      preserved:Boolean(preserved), code:error.code ?? null, httpStatus:error.httpStatus ?? null,
    } }, null, 2);
  } finally { busy = false; capabilities(); }
});
$('verifyCopiedPrompt').addEventListener('click', async () => {
  if (busy || $('verifyCopiedPrompt').hidden) return;
  busy = true; capabilities();
  try {
    const result = await requestWithSession('/api/message-dom-inspection/copy-plain-prompt', {
      method:'POST', body:JSON.stringify(owner),
    }, false);
    const { requestId, result:status, userMessageId, adjacentAssistantMessageId, assistantObservation,
      copiedBody, copyDelta, copyStatus, copyMatch, assistantCopy } = result;
    const expectedMessageId = observation?.server?.records?.[0]?.observedConversation?.userMessageId;
    const matches = status === 'FOUND' && userMessageId === expectedMessageId
      && copyStatus === 'CAPTURED' && copyMatch === true;
    $('promptInspection').textContent = matches ? '메시지 복사본 지문 일치'
      : `메시지 복사본 일치 미확인 · ${copyStatus ?? 'NOT_OBSERVED'}`;
    $('details').textContent = JSON.stringify({ ...observation, copiedPromptInspection:{
      requestId, userMessageId, adjacentAssistantMessageId, assistantObservation, copyStatus, matches, copiedBody, copyDelta, assistantCopy,
    } }, null, 2);
  } catch (error) {
    $('promptInspection').textContent = `복사본 검사 실패 · HTTP ${error.httpStatus ?? '미확인'} · ${error.code ?? '미확인'}`;
    $('details').textContent = JSON.stringify({ ...observation, copiedPromptInspection:{
      requestId:error.requestId ?? null, code:error.code ?? null, httpStatus:error.httpStatus ?? null,
    } }, null, 2);
  } finally { busy = false; capabilities(); }
});
$('verifyAssistantCopy').addEventListener('click', async () => {
  if (busy || assistantCopyProbeAttempted || $('verifyAssistantCopy').hidden) return;
  assistantCopyProbeAttempted = true;
  busy = true; capabilities();
  try {
    const result = await requestWithSession('/api/message-dom-inspection/copy-plain-prompt', {
      method:'POST', body:JSON.stringify({ ...owner, assistantOnly:true }),
    }, false);
    const diagnostic = result.assistantCopyDiagnostic ?? { status:'NOT_OBSERVED', stage:'not_attempted', code:'NOT_OBSERVED' };
    $('promptInspection').textContent = `응답 복사 진단 · ${diagnostic.stage} · ${diagnostic.code} · 생성 ${diagnostic.completionStatus ?? 'UNCONFIRMED'} · 요청 ID ${result.requestId ?? '미확인'}`;
    $('details').textContent = JSON.stringify({ ...observation, assistantCopyInspection:{
      requestId:result.requestId ?? null, userMessageId:result.userMessageId ?? null,
      adjacentAssistantMessageId:result.adjacentAssistantMessageId ?? null,
      diagnostic, assistantCopy:result.assistantCopy ?? null,
    } }, null, 2);
  } catch (error) {
    $('promptInspection').textContent = `응답 복사 진단 실패 · HTTP ${error.httpStatus ?? '미확인'} · ${error.code ?? '미확인'} · 요청 ID ${error.requestId ?? '미확인'}`;
    $('details').textContent = JSON.stringify({ ...observation, assistantCopyInspection:{
      requestId:error.requestId ?? null, code:error.code ?? null, httpStatus:error.httpStatus ?? null,
      diagnostic:error.diagnostic ?? null,
    } }, null, 2);
  } finally { busy = false; capabilities(); }
});
$('inspectOriginalPrompt').addEventListener('click', async () => {
  if (busy || $('inspectOriginalPrompt').hidden) return;
  busy = true; capabilities();
  try {
    const result = await requestWithSession('/api/message-dom-inspection/edit-plain-prompt-probe', {
      method:'POST', body:JSON.stringify(owner),
    }, false);
    const {requestId, userMessageId, editedBody, editStatus, editCode, editMatch, bodyMatch, bodySource} = result;
    $('promptInspection').textContent = `원문 검사 · ${editCode ?? editStatus ?? 'NOT_OBSERVED'} · ${editMatch === true ? '지문 일치' : '지문 일치 미확인'}`;
    $('details').textContent = JSON.stringify({ ...observation, originalPromptInspection:{
      requestId, userMessageId, editedBody, editStatus, editCode, editMatch, observedBodyMatch:bodyMatch,
      observedBodySource:bodySource ?? null,
    } }, null, 2);
  } catch (error) {
    $('promptInspection').textContent = `원문 검사 실패 · HTTP ${error.httpStatus ?? '미확인'} · ${error.code ?? '미확인'}`;
    $('details').textContent = JSON.stringify({ ...observation, originalPromptInspection:{
      requestId:error.requestId ?? null, code:error.code ?? null, httpStatus:error.httpStatus ?? null,
      diagnostic:error.diagnostic ?? null,
    } }, null, 2);
  } finally { busy = false; capabilities(); }
});
$('inspectMessageControls').addEventListener('click', async () => {
  if (busy || $('inspectMessageControls').hidden) return;
  busy = true; capabilities();
  try {
    const result = await requestWithSession('/api/message-dom-inspection?' +
      new URLSearchParams({ ...owner, inspectControls:'1' }), {}, false);
    const {requestId, tabId, chromeDocumentId, userMessageId, adjacentAssistantMessageId, messageControls} = result;
    $('promptInspection').textContent = '버튼 위치 진단 완료 · 요청 ID ' + (requestId ?? '미확인');
    $('details').textContent = JSON.stringify({ ...observation, messageControlInspection:{
      requestId, tabId, chromeDocumentId, userMessageId, adjacentAssistantMessageId, messageControls,
    } }, null, 2);
  } catch (error) {
    $('promptInspection').textContent = '버튼 위치 진단 실패 · ' + (error.code ?? '미확인');
    $('details').textContent = JSON.stringify({ ...observation, messageControlInspection:{
      requestId:error.requestId ?? null, code:error.code ?? null, httpStatus:error.httpStatus ?? null,
    } }, null, 2);
  } finally { busy = false; capabilities(); }
});
$('verifyAttachment').addEventListener('click', async () => {
  if (busy || $('verifyAttachment').hidden || attachmentProbeAttempted) return;
  const record = observation?.server?.records?.[0];
  if (!record?.observedConversation?.userMessageId || !record.expectedAttachment) return;
  attachmentProbeAttempted = true;
  if (attachmentProbeKey) sessionStorage.setItem(attachmentProbeKey, '1');
  busy = true; capabilities();
  try {
    const result = await requestWithSession('/api/message-dom-inspection/download-plain-attachment', {
      method:'POST', body:JSON.stringify({ ...owner, fileName:'review.diff' }),
    }, false);
    const actual = result.download;
    const expected = record.expectedAttachment;
    const matches = result.downloadMatch === true && actual?.utf8Bytes === expected.utf8Bytes
      && actual?.sha256 === expected.sha256;
    $('promptInspection').textContent = `첨부 다운로드 ${actual?.utf8Bytes ?? '미확인'}바이트 · SHA-256 ${actual?.sha256 ?? '미확인'} · ${matches ? '기준 일치' : '기준 불일치 또는 미확인'}${result.requestId ? ' · 요청 ID ' + result.requestId : ''}`;
    $('details').textContent = JSON.stringify({ ...observation, attachmentInspection:{
      result:matches ? 'MATCHED' : 'NOT_MATCHED', requestId:result.requestId ?? null,
      fileName:'review.diff', expected:{ utf8Bytes:expected.utf8Bytes, sha256:expected.sha256 },
      observed:actual ? { utf8Bytes:actual.utf8Bytes, sha256:actual.sha256 } : null,
    } }, null, 2);
  } catch (error) {
    const diagnostic = error.diagnostic;
    $('promptInspection').textContent = `첨부 검증 실패 · HTTP ${error.httpStatus ?? '미확인'} · ${error.code ?? '요청 결과 불명확'}${diagnostic?.stage ? ' · 단계 ' + diagnostic.stage : ''}${error.requestId ? ' · 요청 ID ' + error.requestId : ''} · 재시도하지 않았습니다.`;
    $('details').textContent = JSON.stringify({ ...observation, attachmentInspection:{
      result:'FAILED_OR_UNCONFIRMED', httpStatus:error.httpStatus ?? null, code:error.code ?? null,
      stage:diagnostic?.stage ?? null, requestId:error.requestId ?? null,
    } }, null, 2);
  } finally { busy = false; capabilities(); }
});
$('recoverPlainDiff').addEventListener('click', async () => {
  if ($('recoverPlainDiff').hidden || busy) return;
  busy = true; capabilities();
  try {
    const result = await requestWithSession('/api/message-dom-inspection/recover-plain-diff', {
      method:'POST', body:JSON.stringify(owner),
    });
    renderObservation(await readObservation());
    $('promptInspection').textContent = result.downloadMatch === true
      ? '원본과 같은 첨부를 확인했습니다. ACK 복구 상태를 확인하세요.'
      : '첨부가 원본과 일치하는지 확인하지 못했습니다.';
  } catch (error) {
    $('promptInspection').textContent = error.code ?? error.message;
  } finally { busy = false; capabilities(); }
});
for (const id of ['ownership', 'pageUnknown', 'reason']) $(id).addEventListener('input', capabilities);
$('ack').addEventListener('click', async () => {
  if ($('ack').disabled) return;
  busy = true; capabilities();
  let accepted = false;
  try {
    await request('/api/delivery-review/ack', { method: 'POST', body: JSON.stringify(owner) });
    accepted = true;
    const latest = await readObservation();
    renderObservation(latest);
    const record = latest.server?.records?.[0];
    $('status').textContent = latest.server?.status === 'MATCHED' && record?.active === false
      && record.state === 'ACKNOWLEDGED' && latest.extension?.ackConfirmed
      ? '저장된 응답 ACK 확인 완료. ChatGPT 페이지 상태는 별도로 확인하세요.'
      : 'ACK 요청은 접수됐지만 최종 영수증을 확인하지 못했습니다. 상태를 다시 확인하세요.';
  } catch (error) {
    clearObservation();
    $('status').textContent = (accepted ? 'ACK 요청 후 최종 재확인 실패: '
      : error.httpStatus ? 'ACK 실행 거절: ' : 'ACK 요청 결과 확인 불가: ') + error.message;
  } finally { busy = false; capabilities(); }
});
$('discard').addEventListener('click', async () => {
  if ($('discard').disabled) return;
  busy = true; capabilities();
  let accepted = false;
  try {
    const seen = observation.extension, record = observation.server.records[0];
    const confirmation = $('ownership').checked;
    const result = await request('/api/delivery-review/discard', { method: 'POST', body: JSON.stringify({ ...owner,
      unresolvedResultConfirmed: confirmation, noAutomaticResendConfirmed: confirmation,
      terminalDiscardConfirmed: terminalRecord(record) && confirmation,
      extensionRecordMissingConfirmed: seen.recordMissing && confirmation,
      pageStateUnconfirmedConfirmed: $('pageUnknown').checked, reason: $('reason').value.trim() }) });
    accepted = true;
    const latest = await readObservation();
    renderObservation(latest);
    const finalRecord = latest.server?.records?.[0];
    $('status').textContent = result.discarded === true && latest.server?.status === 'MATCHED'
      && terminalRecord(finalRecord) && latest.extension?.discardConfirmed
      ? '브리지 소유권 기록 정리 완료. ChatGPT 처리 결과는 미확정이며 원래 요청을 재전송하지 않았습니다.'
      : '정리 요청에 응답이 있었으나 최종 폐기 영수증을 확인하지 못했습니다. 상태를 다시 확인하세요.';
  } catch (error) {
    clearObservation();
    $('status').textContent = (accepted ? '정리 요청 후 최종 재확인 실패: '
      : error.httpStatus ? '기록 정리 실행 거절: ' : '기록 정리 요청 결과 확인 불가: ')
      + error.message + '\nChatGPT 결과는 미확정입니다. 자동 재전송하지 않습니다. 상태를 다시 확인하세요.';
  } finally { busy = false; capabilities(); }
});
void inspect();
