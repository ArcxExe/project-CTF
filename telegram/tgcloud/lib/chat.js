import { broadcastMessage } from './broadcast.js';

export async function receive(message, post) {
  const { chat, from, text, reply_to_message: reply } = message;
  if (chat?.type !== 'private' || from?.is_bot || from?.id !== chat.id) return;
  const chatId = chat.id;
  const broadcast = await broadcastMessage(message, post);
  if (broadcast) return broadcast;
  const start = /^\/start ([0-9a-f-]{36})$/i.exec(text ?? '');
  if (start) {
    try {
      await post('start', { chatId, token: start[1] });
      return 'Подтвердите привязку на платформе. Введите там номер вашего чата — ' + chatId;
    } catch {
      return 'Не удалось привязать Telegram. Проверьте подключение и запросите новую ссылку на платформе.';
    }
  }
  if (!reply?.from?.is_bot || reply.chat?.id !== chatId || !text?.trim()) {
    return 'Подключите Telegram в разделе «Сообщения» на платформе. Чтобы ответить студенту, выберите «Ответить» на уведомлении. Для рассылки студентам нажмите /broadcast.';
  }
  if (text.length > 3000) return 'Сократите ответ до 3000 символов.';
  try {
    await post('reply', { chatId, telegramMessage: message.message_id, replyTo: reply.message_id, body: text });
    return 'Ответ сохранён в чате студента ✓';
  } catch {
    return 'Нет подтверждения отправки. Проверьте диалог на платформе и привязку Telegram.';
  }
}

export function notification(item, origin) {
  const profile = item.fullName && [
    item.fullName, item.studyYear ? item.studyYear + ' курс' : 'Курс не указан',
    item.groupName, item.pairNumber && 'Пара ' + item.pairNumber,
  ].filter(Boolean).join(' · ');
  const url = origin + '/admin/messages?student=' + item.studentId;
  return {
    chat_id: item.chatId,
    text: ['💬 Новое сообщение от студента', profile, item.body].filter(Boolean).join('\n\n'),
    protect_content: true,
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [[{ text: 'Открыть диалог', url }, { text: 'Профиль', url: url + '&profile=1' }]] },
  };
}

export async function deliver(post, api, kv, origin) {
  const batch = await post('claim');
  let failed = 0;
  for (const item of batch) {
    const { messageId, chatId } = item;
    const receipt = 'sent:' + chatId + ':' + messageId;
    try {
      let telegramMessage = await kv.get(receipt);
      if (!telegramMessage) {
        const sent = await api.sendMessage(notification(item, origin));
        telegramMessage = sent.message_id;
        // Reuse the receipt if the platform was unavailable after sendMessage.
        await kv.set(receipt, telegramMessage, { ttl: 90000 });
      }
      await post('ack', { messageId, chatId, telegramMessage });
    } catch (err) {
      if (err?.code === 429) {
        throw err;
      }
      if (err?.code === 403 || err?.code === 400) {
        await post('drop', {
          messageId,
          chatId,
          reason: err.code === 403 ? 'blocked' : 'chat_not_found',
        }).catch(() => {});
        continue;
      }
      failed++;
    }
  }
  if (failed) throw new Error('Не подтверждено уведомлений: ' + failed);
}
