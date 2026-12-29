import { broadcastMessage } from './broadcast.js';
import { LocalError } from '../../local-adapter.mjs';
import { escapeHtml, isTelegramParseError, markdownToTelegramHtml } from './markdown.js';

const eventIcons = {
  TEST_OPENED: '📝',
  TEST_ATTEMPT_GRANTED: '🔄',
  QUIZ_REVIEWED: '✅',
  COMPETITION_SCHEDULED: '📅',
  COMPETITION_STARTING_SOON: '⏰',
  COMPETITION_OPENED: '🚩',
  COMPETITION_ENDING_SOON: '⏳',
  LAB_UPDATED: '🧪',
  KT_SCORE_UPDATED: '📊',
  CTF_SCORE_UPDATED: '🏆',
  SCORE_ADJUSTMENT: '🏆',
  EXAM_GRADE_UPDATED: '🎓',
  MATERIAL_PUBLISHED: '📚',
  CLASS_SCHEDULED: '🗓️',
  CLASS_UPDATED: '🗓️',
  BINDING_STATUS: '✅',
  WRAPPED_SUMMARY: '✨',
  SYSTEM: '🔔',
};

const eventButtonLabels = {
  TEST_OPENED: 'Перейти к тесту',
  TEST_ATTEMPT_GRANTED: 'Перейти к тесту',
  QUIZ_REVIEWED: 'Посмотреть разбор',
  COMPETITION_SCHEDULED: 'Открыть соревнование',
  COMPETITION_STARTING_SOON: 'Открыть соревнование',
  COMPETITION_OPENED: 'Открыть соревнование',
  COMPETITION_ENDING_SOON: 'Открыть соревнование',
  LAB_UPDATED: 'Открыть лабораторные',
  KT_SCORE_UPDATED: 'Открыть профиль',
  CTF_SCORE_UPDATED: 'Открыть профиль',
  SCORE_ADJUSTMENT: 'Открыть профиль',
  EXAM_GRADE_UPDATED: 'Открыть профиль',
  MATERIAL_PUBLISHED: 'Открыть материалы',
  CLASS_SCHEDULED: 'Открыть расписание',
  CLASS_UPDATED: 'Открыть расписание',
  BINDING_STATUS: 'Открыть профиль',
  WRAPPED_SUMMARY: 'Открыть итоги семестра',
};

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function clampText(text, maxLength = 3800) {
  return text.length <= maxLength ? text : text.slice(0, maxLength - 1) + '…';
}

function stripParseMode(payload, plainFallbackText) {
  const { parse_mode, ...withoutParseMode } = payload;
  if (plainFallbackText !== undefined) {
    withoutParseMode.text = plainFallbackText;
  }
  return withoutParseMode;
}

async function sendWithButtonFallback(api, payload, plainFallbackText) {
  try {
    return await api.sendMessage(payload);
  } catch (err) {
    if (err?.code !== 400 || err.permanentRecipient) {
      throw err;
    }
    const shouldDropParseFirst = Boolean(payload.parse_mode) && (isTelegramParseError(err) || !payload.reply_markup);
    if (shouldDropParseFirst) {
      const plainPayload = stripParseMode(payload, plainFallbackText);
      try {
        return await api.sendMessage(plainPayload);
      } catch (retryErr) {
        if (retryErr?.code === 400 && !retryErr.permanentRecipient && plainPayload.reply_markup) {
          const { reply_markup, ...barePayload } = plainPayload;
          return api.sendMessage(barePayload);
        }
        throw retryErr;
      }
    }
    if (payload.reply_markup) {
      const { reply_markup, ...withoutButtons } = payload;
      try {
        return await api.sendMessage(withoutButtons);
      } catch (retryErr) {
        if (retryErr?.code === 400 && !retryErr.permanentRecipient && withoutButtons.parse_mode) {
          return api.sendMessage(stripParseMode(withoutButtons, plainFallbackText));
        }
        throw retryErr;
      }
    }
    throw err;
  }
}

function formatStatusMessage(status) {
  if (!status?.linked) {
    return 'Telegram пока не привязан к аккаунту на платформе.\nОткройте «Профиль» или «Настройки уведомлений» и получите ссылку для привязки.';
  }
  const roleLabel = status.role === 'STUDENT' ? 'Студент' : 'Преподаватель / Администратор';
  const stateLabel = status.deliveryError === 'blocked'
    ? 'приостановлено (бот был заблокирован)'
    : status.deliveryError === 'chat_not_found'
      ? 'приостановлено (чат недоступен)'
      : status.enabled
        ? 'активны'
        : 'приостановлены в настройках';
  return [
    '✅ Telegram подключён к платформе',
    status.displayName ? 'Аккаунт: ' + status.displayName : null,
    'Роль: ' + roleLabel,
    'Уведомления: ' + stateLabel,
    'Доступные команды: /help, /status' + (status.role === 'STUDENT' ? '' : ', /broadcast'),
  ].filter(Boolean).join('\n');
}

export async function receive(message, post) {
  const { chat, from, text, reply_to_message: reply } = message;
  if (chat?.type !== 'private' || from?.is_bot || from?.id !== chat.id) return;
  const chatId = chat.id;
  const trimmed = (text ?? '').trim();
  const broadcast = await broadcastMessage(message, post);
  if (broadcast) return broadcast;
  const start = /^\/start ([0-9a-f-]{36})$/i.exec(trimmed);
  if (start) {
    try {
      await post('start', { chatId, token: start[1] });
      return 'Подтвердите привязку на платформе. Введите там номер вашего чата — ' + chatId;
    } catch (err) {
      if (err instanceof LocalError) return err.message;
      return 'Не удалось привязать Telegram. Проверьте подключение и запросите новую ссылку на платформе.';
    }
  }
  if (/^\/help(?:@\w+)?$/i.test(trimmed)) {
    return [
      'ℹ️ Справка по боту CTF-платформы',
      '• /status — проверить статус привязки и уведомлений',
      '• /broadcast — создать рассылку студентам (для преподавателей)',
      '• Чтобы ответить в чат на платформе, используйте «Ответить» (Reply) на уведомлении бота.',
    ].join('\n');
  }
  if (/^\/status(?:@\w+)?$/i.test(trimmed)) {
    try {
      return formatStatusMessage(await post('status', { chatId }));
    } catch {
      return 'Не удалось проверить статус привязки. Попробуйте позже.';
    }
  }
  if (/^\/start(?:@\w+)?$/i.test(trimmed)) {
    try {
      const status = await post('status', { chatId });
      if (status?.linked) return formatStatusMessage(status);
    } catch {
      // Fall through to generic onboarding hint.
    }
  }
  if (!reply?.from?.is_bot || reply.chat?.id !== chatId || !text?.trim()) {
    return 'Подключите Telegram в настройках уведомлений или в разделе «Сообщения» на платформе. Чтобы ответить, выберите «Ответить» на уведомлении. Справка: /help';
  }
  if (text.length > 3000) return 'Сократите ответ до 3000 символов.';
  try {
    await post('reply', { chatId, telegramMessage: message.message_id, replyTo: reply.message_id, body: text });
    return 'Ответ сохранён в чате ✓';
  } catch (err) {
    if (err instanceof LocalError) return err.message;
    return 'Нет подтверждения отправки. Проверьте диалог на платформе и привязку Telegram.';
  }
}

function notificationParts(item) {
  if (item.fromTeacher) {
    const header = item.broadcast ? '📣 Объявление от преподавателя' : '💬 Ответ преподавателя';
    return { header, meta: item.authorName || null, body: item.body || null };
  }
  const profile = item.fullName && [
    item.fullName, item.studyYear ? item.studyYear + ' курс' : 'Курс не указан',
    item.groupName, item.pairNumber && 'Пара ' + item.pairNumber,
  ].filter(Boolean).join(' · ');
  return { header: '💬 Новое сообщение от студента', meta: profile || null, body: item.body || null };
}

function plainNotificationText(item) {
  const { header, meta, body } = notificationParts(item);
  return clampText([header, meta, body].filter(Boolean).join('\n\n'));
}

export function notification(item, origin) {
  const { header, meta, body } = notificationParts(item);
  const htmlParts = [escapeHtml(header)];
  if (meta) htmlParts.push(escapeHtml(meta));
  if (body) htmlParts.push(markdownToTelegramHtml(clampText(String(body), 3000)));
  const htmlText = htmlParts.join('\n\n');
  const useHtml = htmlText.length <= 4096;

  const payload = {
    chat_id: item.chatId,
    text: useHtml ? htmlText : plainNotificationText(item),
    ...(useHtml ? { parse_mode: 'HTML' } : {}),
    protect_content: true,
    link_preview_options: { is_disabled: true },
  };
  if (origin) {
    if (item.fromTeacher) {
      payload.reply_markup = {
        inline_keyboard: [[{ text: 'Открыть чат', url: origin + '/participant/messages' }]],
      };
    } else {
      const url = origin + '/admin/messages?student=' + item.studentId;
      payload.reply_markup = { inline_keyboard: [[{ text: 'Открыть диалог', url }, { text: 'Профиль', url: url + '&profile=1' }]] };
    }
  }
  return payload;
}

export function eventNotification(item, origin) {
  const icon = eventIcons[item.type] ?? '🔔';
  const safeTitle = escapeHtml(clampText(String(item.title ?? ''), 400));
  const rawBody = typeof item.body === 'string' && item.body.trim() ? item.body.trim() : '';
  const safeBody = rawBody ? escapeHtml(clampText(rawBody, 3000)) : '';
  const text = ['<b>' + icon + ' ' + safeTitle + '</b>', safeBody].filter(Boolean).join('\n\n');
  const payload = {
    chat_id: item.chatId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
  };
  if (origin && typeof item.link === 'string' && item.link.startsWith('/')) {
    const buttonText = eventButtonLabels[item.type] ?? 'Открыть на платформе';
    payload.reply_markup = {
      inline_keyboard: [[{ text: buttonText, url: origin + item.link }]],
    };
  }
  return payload;
}

export async function deliver(post, api, kv, origin) {
  const batch = await post('claim');
  let failed = 0;
  for (let i = 0; i < batch.length; i++) {
    const item = batch[i];
    const { messageId, chatId } = item;
    const receipt = 'sent:' + chatId + ':' + messageId;
    try {
      let telegramMessage = await kv.get(receipt);
      if (!telegramMessage) {
        const sent = await sendWithButtonFallback(api, notification(item, origin), plainNotificationText(item));
        telegramMessage = sent.message_id;
        // Reuse the receipt if the platform was unavailable after sendMessage.
        await kv.set(receipt, telegramMessage, { ttl: 90000 });
      }
      await post('ack', { messageId, chatId, telegramMessage });
    } catch (err) {
      if (err?.code === 429) {
        throw err;
      }
      if (err?.code === 403 || err?.permanentRecipient === true) {
        await post('drop', {
          messageId,
          chatId,
          reason: err.code === 403 ? 'blocked' : 'chat_not_found',
        }).catch(() => {});
        continue;
      }
      failed++;
    }
    if (batch.length > 1 && i < batch.length - 1) {
      await pause(50);
    }
  }
  if (failed) throw new Error('Не подтверждено уведомлений: ' + failed);
  return batch.length;
}

export async function deliverEvents(post, api, kv, origin) {
  const batch = await post('claim-events');
  let failed = 0;
  for (let i = 0; i < batch.length; i++) {
    const item = batch[i];
    const { id, chatId } = item;
    const receipt = 'evt:' + chatId + ':' + id;
    try {
      let sentFlag = await kv.get(receipt);
      if (!sentFlag) {
        await sendWithButtonFallback(api, eventNotification(item, origin));
        await kv.set(receipt, 1, { ttl: 90000 });
      }
      await post('ack-event', { id, chatId });
    } catch (err) {
      if (err?.code === 429) {
        throw err;
      }
      if (err?.code === 403 || err?.permanentRecipient === true) {
        await post('drop-event', {
          id,
          chatId,
          reason: err.code === 403 ? 'blocked' : 'chat_not_found',
        }).catch(() => {});
        continue;
      }
      failed++;
    }
    if (batch.length > 1 && i < batch.length - 1) {
      await pause(50);
    }
  }
  if (failed) throw new Error('Не подтверждено событий: ' + failed);
  return batch.length;
}
