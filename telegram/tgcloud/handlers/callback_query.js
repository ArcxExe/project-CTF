import { api } from 'sdk';
import { broadcastCallback } from '../lib/broadcast.js';
import { post } from '../lib/bridge.js';

export default async function (query) {
  await broadcastCallback(query, post, api);
}
