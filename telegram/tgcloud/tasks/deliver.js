import { api, kv } from 'sdk';
import { post } from '../lib/bridge.js';
import { origin } from '../lib/config.js';
import { deliver, deliverEvents } from '../lib/chat.js';

export default async function () {
  await deliver(post, api, kv, origin);
  await deliverEvents(post, api, kv, origin);
}
