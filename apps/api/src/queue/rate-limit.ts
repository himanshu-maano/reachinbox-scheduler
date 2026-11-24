import { redis } from './connection.js';

const claimScript = `
local countKey = KEYS[1]
local limitKey = KEYS[2]
local requestedLimit = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
local storedLimit = tonumber(redis.call('GET', limitKey) or '0')

-- A sender's cap may become stricter during the hour, but never looser.
-- This prevents a later batch with a larger limit from bypassing an earlier cap.
local effectiveLimit = requestedLimit
if storedLimit > 0 and storedLimit < effectiveLimit then
  effectiveLimit = storedLimit
end
if storedLimit == 0 or effectiveLimit < storedLimit then
  redis.call('SET', limitKey, effectiveLimit, 'PX', ttl)
end

local count = tonumber(redis.call('GET', countKey) or '0')
if count >= effectiveLimit then return {0, count, effectiveLimit} end
count = redis.call('INCR', countKey)
if count == 1 then redis.call('PEXPIRE', countKey, ttl) end
return {1, count, effectiveLimit}
`;

export async function claimHourlySend(senderId: string, limit: number) {
  const now = new Date();
  const nextHour = new Date(now);
  nextHour.setUTCMinutes(60, 0, 0);
  const hourWindow = now.toISOString().slice(0, 13);
  const countKey = `email-rate:${senderId}:${hourWindow}`;
  const limitKey = `email-rate-limit:${senderId}:${hourWindow}`;
  const ttl = Math.max(60_000, nextHour.getTime() - now.getTime() + 60_000);
  const [allowed, count, effectiveLimit] = (await redis.eval(
    claimScript,
    2,
    countKey,
    limitKey,
    limit,
    ttl,
  )) as [number, number, number];
  return { allowed: allowed === 1, count, effectiveLimit, nextWindowAt: nextHour };
}

export async function shouldNotifyRateLimit(senderId: string) {
  const hour = new Date().toISOString().slice(0, 13);
  const key = `rate-alert:${senderId}:${hour}`;
  const result = await redis.set(key, '1', 'PX', 3_700_000, 'NX');
  return result === 'OK';
}
