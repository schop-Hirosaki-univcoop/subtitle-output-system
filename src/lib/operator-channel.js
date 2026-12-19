// operator-channel.js: テロップ操作が扱っているイベント・日程（チャンネル）と、ディスプレイの割り当てを決める関数です。
// Vue にも DOM にも Firebase にも依存しない。view は { state: テロップ操作の状態, pageContext: 文脈 }。
import { normalizeScheduleId, buildScheduleKey, extractScheduleKeyParts } from "../../scripts/shared/channel-paths.js";
import { ensureString } from "../../scripts/shared/text.js";
import { derivePresenceScheduleKey } from "../../scripts/shared/presence-keys.js";

/** 在席のラベルを、キーに使える形にする */
export function sanitizePresenceLabel(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  return raw.replace(/\s+/g, " ").replace(/::/g, "／");
}

/** 扱っているイベント・日程（state と文脈から。足りなければ scheduleKey や、確定していればディスプレイの割り当てから） */
export function resolveActiveChannel(view) {
  const context = view.pageContext || {};
  const contextConfirmed = context.selectionConfirmed === true;
  let eventId = ensureString(view.state?.activeEventId || (contextConfirmed ? context.eventId : ""));
  let scheduleId = ensureString(view.state?.activeScheduleId || (contextConfirmed ? context.scheduleId : ""));

  if (!eventId || !scheduleId) {
      const scheduleKey = ensureString(
        view.state?.currentSchedule || (contextConfirmed ? context.scheduleKey : "") || ""
      );
      if (scheduleKey) {
        const parts = extractScheduleKeyParts(scheduleKey);
        if (!eventId && parts.eventId) {
          eventId = ensureString(parts.eventId);
        }
        if (!scheduleId && parts.scheduleId) {
          scheduleId = ensureString(parts.scheduleId);
        }
      if (!scheduleId && parts.label) {
        const normalizedLabel = sanitizePresenceLabel(parts.label);
        const metadataMap = view.state?.scheduleMetadata instanceof Map ? view.state.scheduleMetadata : null;
        if (metadataMap && normalizedLabel) {
          for (const [metaKey, metaValue] of metadataMap.entries()) {
            if (eventId) {
              if (!metaKey.startsWith(`${eventId}::`)) {
                continue;
              }
            }
            const candidateLabel = sanitizePresenceLabel(metaValue?.label);
            if (candidateLabel && candidateLabel === normalizedLabel) {
              const resolved = extractScheduleKeyParts(metaKey);
              if (resolved.scheduleId) {
                scheduleId = ensureString(resolved.scheduleId);
              }
              if (!eventId && resolved.eventId) {
                eventId = ensureString(resolved.eventId);
              }
              if (scheduleId) {
                break;
              }
            }
          }
        }
      }
    }
  }

  // selectionConfirmedがfalseの場合、channelAssignmentから自動取得しない
  // これにより、初期状態で何も選択されていない状態を維持できる
  const selectionConfirmed = view.state?.selectionConfirmed === true || contextConfirmed;
  if (!eventId || !scheduleId) {
    if (selectionConfirmed) {
      const assignment = view.state?.channelAssignment || resolveDisplayAssignment(view);
      if (assignment) {
        const assignmentKey = extractScheduleKeyParts(assignment.canonicalScheduleKey || assignment.scheduleKey);
        if (!eventId) {
          eventId = ensureString(assignment.eventId || assignmentKey.eventId);
        }
        if (!scheduleId) {
          scheduleId = ensureString(assignment.scheduleId || assignmentKey.scheduleId);
        }
      }
    }
  }

  return { eventId, scheduleId };
}

/** 扱っている日程のキー */
export function resolveCurrentScheduleKey(view) {
  const context = view.pageContext || {};
  const contextConfirmed = context.selectionConfirmed === true;
  const directKey = ensureString(view.state?.currentSchedule || (contextConfirmed ? context.scheduleKey : "") || "");
  if (directKey) {
    return directKey;
  }
  const { eventId, scheduleId } = resolveActiveChannel(view);
  const scheduleLabel = ensureString(
    view.state?.activeScheduleLabel || (contextConfirmed ? context.scheduleLabel : "") || ""
  );
  return derivePresenceScheduleKey(eventId, { scheduleId, scheduleLabel }, "");
}

/** ディスプレイの日程の割り当て（GAS が固定のときに書いたもの。選んでいるイベントのものだけ）。無ければ null */
export function resolveDisplayAssignment(view) {
  const session = view.state?.displaySession || null;
  const rawAssignment = session && typeof session === "object" ? session.assignment || null : null;
  const candidate = rawAssignment && typeof rawAssignment === "object" ? rawAssignment : null;
  // 割り当ては GAS が固定（承認）のときに書いた assignment だけ。ディスプレイ自身の URL の日程（session.eventId など）は
  // 割り当てではない（それを使うと、承認されていないのに「固定済み」と出た。B18）
  if (!candidate) {
    return null;
  }
  let eventId = String(candidate.eventId || "").trim();
  if (!eventId) {
    eventId = extractScheduleKeyParts(candidate.scheduleKey).eventId || "";
  }
  
  // デバッグログ: getDisplayAssignmentの処理状況
  
  if (!eventId) {
    return null;
  }
  // 現在選択中のイベントと一致しない場合はnullを返す
  // これにより、イベントを選んでいない場合や別のイベントの情報が表示されることを防ぐ
  const activeEventId = (view.state?.activeEventId || "");
  if (activeEventId && eventId !== activeEventId) {
    return null;
  }
  // デバッグ: sessionから直接scheduleIdを取得することを優先
  let scheduleId = String(candidate.scheduleId || "").trim();
  const rawScheduleKey = String(candidate.scheduleKey || "").trim();
  if (!scheduleId && rawScheduleKey) {
    const parsedFromKey = extractScheduleKeyParts(rawScheduleKey);
    if (parsedFromKey.scheduleId) {
      scheduleId = parsedFromKey.scheduleId;
    }
    if (!eventId && parsedFromKey.eventId) {
      eventId = parsedFromKey.eventId;
    }
  }
  const normalizedScheduleId = scheduleId ? normalizeScheduleId(scheduleId) : "";
  // 完全正規化: scheduleLabelは参照先から取得（既存データとの互換性のため、candidate/sessionから直接取得をフォールバックとして使用）
  const fallbackScheduleLabel = String((candidate && candidate.scheduleLabel) || (session && session.scheduleLabel) || "").trim();
  const scheduleKeyForLabel = eventId && normalizedScheduleId ? buildScheduleKey(eventId, normalizedScheduleId) : "";
  const scheduleLabel = scheduleKeyForLabel
    ? resolveScheduleLabel(view, scheduleKeyForLabel, fallbackScheduleLabel, normalizedScheduleId) || fallbackScheduleLabel || normalizedScheduleId
    : fallbackScheduleLabel || normalizedScheduleId;
  const canonicalScheduleId = String(
    (candidate && candidate.canonicalScheduleId) ||
      (session && session.canonicalScheduleId) ||
      normalizedScheduleId ||
      ""
  ).trim();
  const canonicalScheduleKey = String(
    (candidate && candidate.canonicalScheduleKey) ||
      (session && session.canonicalScheduleKey) ||
      (eventId && normalizedScheduleId ? buildScheduleKey(eventId, normalizedScheduleId) : "") ||
      ""
  ).trim();
  const scheduleKey = rawScheduleKey || canonicalScheduleKey || (normalizedScheduleId || "");
  const lockedByUid = String((candidate && candidate.lockedByUid) || (session && session.lockedByUid) || "").trim();
  const lockedByName = String((candidate && candidate.lockedByName) || (session && session.lockedByName) || "").trim();
  const lockedAt = Number((candidate && candidate.lockedAt) || (session && session.lockedAt) || 0);
  return {
    eventId,
    scheduleId,
    scheduleLabel,
    scheduleKey,
    canonicalScheduleId,
    canonicalScheduleKey,
    lockedByUid,
    lockedByName,
    lockedAt
  };
}

/** 日程のキーから、日程の名前（無ければ渡した名前・日程の ID・「未選択」） */
export function resolveScheduleLabel(view, scheduleKey, fallbackLabel = "", fallbackScheduleId = "") {
  const metadataMap = view.state?.scheduleMetadata instanceof Map ? view.state.scheduleMetadata : null;
  if (metadataMap && scheduleKey && metadataMap.has(scheduleKey)) {
    const meta = metadataMap.get(scheduleKey);
    const label = String(meta?.label || "").trim();
    if (label) {
      return label;
    }
  }
  const directLabel = String(fallbackLabel || "").trim();
  if (directLabel) {
    return directLabel;
  }
  const scheduleId = String(fallbackScheduleId || "").trim();
  if (scheduleId && scheduleId !== "__default_schedule__") {
    return scheduleId;
  }
  return "未選択";
}

/** ディスプレイの割り当ての説明（「イベント / 日程」）。無ければ "" */
export function describeChannelAssignment(view) {
  // activeEventIdが空の場合は、getDisplayAssignment()を呼ばずに空文字列を返す
  // これにより、イベントを選んでいない状態で古いassignmentが表示されることを防ぐ
  const activeEventId = (view.state?.activeEventId || "");
  if (!activeEventId) {
    return "";
  }
  const assignment = view.state?.channelAssignment || resolveDisplayAssignment(view);
  if (!assignment || !assignment.eventId) {
    return "";
  }
  // 現在選択中のイベントと一致しない場合は空文字列を返す
  const assignmentEventId = String(assignment.eventId || "").trim();
  if (assignmentEventId !== activeEventId) {
    return "";
  }
  const eventId = assignmentEventId;
  const scheduleId = String(assignment.scheduleId || "").trim();
  const canonicalScheduleKey = String(assignment.canonicalScheduleKey || "").trim();
  const scheduleKey = canonicalScheduleKey || buildScheduleKey(eventId, scheduleId);
  const metadataMap = view.state?.scheduleMetadata instanceof Map ? view.state.scheduleMetadata : null;
  const eventsMap = view.state?.eventsById instanceof Map ? view.state.eventsById : null;
  let eventName = "";
  if (metadataMap && metadataMap.has(scheduleKey)) {
    eventName = String(metadataMap.get(scheduleKey)?.eventName || "").trim();
  }
  if (!eventName && eventsMap && eventsMap.has(eventId)) {
    eventName = String(eventsMap.get(eventId)?.name || "").trim();
  }
  const label = resolveScheduleLabel(view, scheduleKey, assignment.scheduleLabel, scheduleId);
  if (eventName && label) {
    return `「${eventName} / ${label}」`;
  }
  if (label) {
    return `「${label}」`;
  }
  if (eventName) {
    return `「${eventName}」`;
  }
  return "「指定された日程」";
}

/** ディスプレイの割り当てが、扱っている日程と違うか（割り当てが無いときも true） */
export function hasChannelMismatch(view) {
  // activeEventIdが空の場合は、getDisplayAssignment()を呼ばずにnullにする
  // これにより、イベントを選んでいない状態で古いassignmentが評価されることを防ぐ
  const activeEventId = (view.state?.activeEventId || "");
  const assignment = activeEventId
    ? (view.state?.channelAssignment || resolveDisplayAssignment(view))
    : null;
  const debugAssignment = assignment
    ? {
        eventId: String(assignment.eventId || "").trim(),
        scheduleId: String(assignment.scheduleId || "").trim(),
        scheduleKey: String(assignment.scheduleKey || "").trim(),
        canonicalScheduleKey: String(assignment.canonicalScheduleKey || "").trim(),
        canonicalScheduleId: String(assignment.canonicalScheduleId || "").trim(),
        scheduleLabel: String(assignment.scheduleLabel || "").trim()
      }
    : null;
  const activeChannel = resolveActiveChannel(view);
  if (!assignment || (!assignment.eventId && !assignment.scheduleKey && !assignment.canonicalScheduleKey)) {
    return true;
  }

  const rawScheduleKey = String(assignment.scheduleKey || "").trim();
  const canonicalScheduleKey = String(assignment.canonicalScheduleKey || "").trim();
  const parsedKey = extractScheduleKeyParts(rawScheduleKey || canonicalScheduleKey);
  const assignmentScheduleId = String(
    assignment.scheduleId || assignment.canonicalScheduleId || parsedKey.scheduleId || ""
  ).trim();
  const assignedEvent = String(assignment.eventId || parsedKey.eventId || "").trim();
  const normalizedAssignedSchedule = assignmentScheduleId ? normalizeScheduleId(assignmentScheduleId) : "";
  const normalizedCanonicalKey =
    assignedEvent && normalizedAssignedSchedule ? buildScheduleKey(assignedEvent, normalizedAssignedSchedule) : "";

  const candidateKeys = new Set();
  if (rawScheduleKey) {
    candidateKeys.add(rawScheduleKey);
  }
  if (canonicalScheduleKey) {
    candidateKeys.add(canonicalScheduleKey);
  }
  if (normalizedCanonicalKey) {
    candidateKeys.add(normalizedCanonicalKey);
  }
  const derivedFromAssignment = derivePresenceScheduleKey(
    assignedEvent,
    {
      scheduleKey: rawScheduleKey || canonicalScheduleKey,
      scheduleId: assignmentScheduleId,
      scheduleLabel: assignment.scheduleLabel
    },
    ""
  );
  if (derivedFromAssignment) {
    candidateKeys.add(derivedFromAssignment);
  }

  const currentKey = String(resolveCurrentScheduleKey(view) || "").trim();
  const details = {
    assignment: debugAssignment,
    assignedEvent,
    assignmentScheduleId,
    normalizedAssignedSchedule,
    normalizedCanonicalKey,
    candidateKeys: Array.from(candidateKeys),
    currentKey,
    metadataMatch: null,
    labelMatch: null
  };

  let mismatch = true;
  let reason = "no-match";

  if (currentKey) {
    if (candidateKeys.has(currentKey)) {
      mismatch = false;
      reason = "current-key";
    } else {
      const assignmentLabelKey = derivePresenceScheduleKey(
        assignedEvent,
        { scheduleLabel: assignment.scheduleLabel },
        ""
      );
      details.assignmentLabelKey = assignmentLabelKey || "";
      if (assignmentLabelKey && assignmentLabelKey === currentKey) {
        mismatch = false;
        reason = "assignment-label-key";
      } else {
        const labelMatch = currentKey.match(/^(.*)::label::(.+)$/);
        details.labelMatch = labelMatch ? { eventPart: labelMatch[1] || "", labelPart: labelMatch[2] || "" } : null;
        if (labelMatch) {
          const [, currentEventPart = "", labelPart = ""] = labelMatch;
          const currentEvent = String(currentEventPart || "").trim();
          if (!currentEvent || currentEvent === assignedEvent) {
            const labelValue = String(labelPart || "").trim();
            if (labelValue) {
              // 完全正規化: scheduleLabelは参照先から取得（既存データとの互換性のため、assignmentから直接取得をフォールバックとして使用）
              const assignmentScheduleId = String(assignment.scheduleId || "").trim();
              const assignmentScheduleKey = String(assignment.scheduleKey || (assignedEvent && assignmentScheduleId ? buildScheduleKey(assignedEvent, assignmentScheduleId) : "") || "").trim();
              const fallbackAssignmentLabel = String(assignment.scheduleLabel || "").trim();
              const resolvedAssignmentLabel = assignmentScheduleKey
                ? resolveScheduleLabel(view, assignmentScheduleKey, fallbackAssignmentLabel, assignmentScheduleId) || fallbackAssignmentLabel || assignmentScheduleId
                : fallbackAssignmentLabel || assignmentScheduleId;
              const normalizedAssignmentLabel = sanitizePresenceLabel(resolvedAssignmentLabel);
              details.assignmentLabelNormalized = normalizedAssignmentLabel;
              if (normalizedAssignmentLabel && normalizedAssignmentLabel === labelValue) {
                mismatch = false;
                reason = "normalized-label";
              } else {
                const metadataMap =
                  view.state?.scheduleMetadata instanceof Map ? view.state.scheduleMetadata : null;
                if (metadataMap) {
                  const acceptableMetaKeys = new Set();
                  if (normalizedCanonicalKey) {
                    acceptableMetaKeys.add(normalizedCanonicalKey);
                  }
                  if (
                    canonicalScheduleKey &&
                    !canonicalScheduleKey.includes("::label::") &&
                    !canonicalScheduleKey.includes("::session::")
                  ) {
                    acceptableMetaKeys.add(canonicalScheduleKey);
                  }
                  for (const [metaKey, metaValue] of metadataMap.entries()) {
                    if (!assignedEvent || !metaKey.startsWith(`${assignedEvent}::`)) {
                      continue;
                    }
                    const candidateLabel = sanitizePresenceLabel(metaValue?.label);
                    if (candidateLabel && candidateLabel === labelValue) {
                      details.metadataMatch = { key: metaKey, label: candidateLabel };
                      if (!acceptableMetaKeys.size || acceptableMetaKeys.has(metaKey)) {
                        mismatch = false;
                        reason = "metadata-label";
                      }
                      break;
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  details.activeChannel = activeChannel;

  if (mismatch) {
    const normalizedEvent = String(activeChannel?.eventId || "").trim();
    const currentSchedule = normalizeScheduleId(activeChannel?.scheduleId);
    const activeKey = normalizedEvent ? buildScheduleKey(normalizedEvent, currentSchedule) : "";
    details.activeKey = activeKey;
    if (!normalizedEvent) {
      reason = "missing-active-event";
      mismatch = true;
    } else if (activeKey && candidateKeys.has(activeKey)) {
      mismatch = false;
      reason = "active-key";
    } else if (assignedEvent && normalizedAssignedSchedule) {
      mismatch = assignedEvent !== normalizedEvent || normalizedAssignedSchedule !== currentSchedule;
      reason = mismatch ? "active-mismatch" : "active-match";
    } else {
      reason = "incomplete-assignment";
      mismatch = true;
    }
  }

  details.reason = reason;
  details.result = mismatch;

  return mismatch;
}
