import { api, kv } from 'sdk';
import { post } from '../lib/bridge.js';
import { origin } from '../lib/config.js';
import { deliver } from '../lib/chat.js';

export default async function () {
  await deliver(post, api, kv, origin);
}
