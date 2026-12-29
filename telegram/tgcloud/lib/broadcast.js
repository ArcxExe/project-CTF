const categories = { g: 'По группе', y: 'По курсу', f: 'По потоку', p: 'По паре' };
const button = (text, data) => ({ text, callback_data: 'bc:' + data });
const keyboard = (text, rows) => ({ text, reply_markup: { inline_keyboard: rows } });
const choice = row => [button(row.label + ' · ' + row.count, 'select:' + row.key)];
const unavailable = 'Проверьте подключение Telegram и доступ к группе. Для новой рассылки нажмите /broadcast.';
const expired = 'Черновик недоступен. Возможно, он уже отправлен, отменён или истёк. Проверьте диалоги на платформе.';
const prompt = '📣 Рассылка · ';
const pageSize = 8;

async function menu(post, chatId, category, page = 0) {
  const options = await post('broadcast', { chatId, action: 'menu' });
  if (!options.length) return 'Пока нет доступных студентов.';
  if (!category) {
    const rows = [choice(options.find(row => row.key === 'all'))];
    for (const [key, name] of Object.entries(categories)) {
      if (options.some(row => row.key.startsWith(key + ':'))) rows.push([button(name, 'menu:' + key + ':0')]);
    }
    return keyboard('📣 Новая рассылка\nКаждый студент получит сообщение в своём чате на платформе. Выберите получателей.', rows);
  }
  const items = options.filter(row => row.key.startsWith(category + ':'));
  const start = page * pageSize;
  const rows = items.slice(start, start + pageSize).map(choice);
  const navigation = [];
  if (start > 0) navigation.push(button('← Назад', 'menu:' + category + ':' + (page - 1)));
  if (items.length > start + pageSize) navigation.push(button('Далее →', 'menu:' + category + ':' + (page + 1)));
  if (navigation.length) rows.push(navigation);
  rows.push([button('К выбору аудитории', 'menu')]);
  return keyboard(categories[category] + ' · число справа показывает количество студентов', rows);
}

export async function broadcastMessage(message, post) {
  const { chat, text, reply_to_message: reply } = message;
  if (!reply && /^(?:\/broadcast(?:@\w+)?|рассылка)$/iu.test(text?.trim() ?? '')) {
    try { return await menu(post, chat.id); } catch { return unavailable; }
  }
  if (!reply?.from?.is_bot || reply.chat?.id !== chat.id || !reply.text?.startsWith(prompt)) return;
  const id = /#([\da-f-]{36})$/.exec(reply.text)?.[1];
  if (!id) return;
  const body = text?.trim();
  if (!body || body.length > 3000) return 'Ответьте на запрос бота текстом от 1 до 3000 символов.';
  try {
    const result = await post('broadcast', { action: 'preview', chatId: chat.id, id, body });
    return keyboard('Проверьте рассылку\n' + result.label + ' · получателей: ' + result.count + '\n\n' + body, [
      [button('Отправить · ' + result.count, 'send:' + id), button('Отменить', 'cancel:' + id)],
      [button('Изменить текст', 'edit:' + id)],
    ]);
  } catch { return expired + ' Для новой рассылки нажмите /broadcast.'; }
}

export async function broadcastCallback(query, post, api) {
  const { message, from, data } = query;
  const chat = message?.chat;
  if (!data?.startsWith('bc:') || chat?.type !== 'private' || from?.is_bot || from?.id !== chat.id) return;
  try { await api.answerCallbackQuery({ callback_query_id: query.id }); } catch { /* Already acknowledged. */ }
  const chatId = chat.id;
  const [, action, arg, page] = data.split(':');
  let result;
  try {
    if (action === 'menu') {
      result = await menu(post, chatId, arg, Number(page || 0));
    } else if (action === 'select') {
      const draft = await post('broadcast', { chatId, action, target: data.slice('bc:select:'.length) });
      result = {
        text: prompt + draft.label + ' · получателей: ' + draft.count +
          '\nОтветьте на это сообщение текстом рассылки. Перед отправкой вы увидите предпросмотр. Черновик действует 15 минут.\n#' + draft.id,
        reply_markup: { force_reply: true, input_field_placeholder: 'Текст рассылки' },
      };
    } else if (action === 'edit') {
      const draft = await post('broadcast', { chatId, action: 'edit', id: arg });
      result = {
        text: prompt + draft.label + ' · получателей: ' + draft.count +
          '\nОтветьте на это сообщение новым текстом рассылки. Черновик действует 15 минут.\n#' + draft.id,
        reply_markup: { force_reply: true, input_field_placeholder: 'Новый текст рассылки' },
      };
      try {
        await api.editMessageReplyMarkup({ chat_id: chatId, message_id: message.message_id, reply_markup: { inline_keyboard: [] } });
      } catch { /* Old preview buttons are safe to ignore. */ }
    } else if (action === 'send' || action === 'cancel') {
      const receipt = await post('broadcast', { chatId, action, id: arg });
      result = action === 'send' ? 'Рассылка отправлена ✓ Получателей: ' + receipt.delivered : 'Рассылка отменена.';
      try {
        await api.editMessageReplyMarkup({ chat_id: chatId, message_id: message.message_id, reply_markup: { inline_keyboard: [] } });
      } catch { /* A retry cannot resend the consumed draft. */ }
    } else return;
  } catch {
    result = action === 'send' || action === 'cancel' ? expired + ' Если состав группы изменился, создайте новую рассылку /broadcast.' : unavailable;
  }
  await sendResponse(api, chatId, result);
}

export async function sendResponse(api, chatId, result) {
  if (result) await api.sendMessage({ chat_id: chatId, ...(typeof result === 'string' ? { text: result } : result),
    link_preview_options: { is_disabled: true } });
}
