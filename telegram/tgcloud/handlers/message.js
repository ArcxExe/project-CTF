import { api } from 'sdk';
import { receive } from '../lib/chat.js';
import { sendResponse } from '../lib/broadcast.js';
import { post } from '../lib/bridge.js';

export default async function (message) {
  await sendResponse(api, message.chat.id, await receive(message, post));
}
