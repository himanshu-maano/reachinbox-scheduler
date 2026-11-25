import { redis } from './connection.js';

const claimScript = `
local countKey = KEYS[1]
local limitKey = KEYS[2]
local requestedLimit = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local storedLimit = tonumber(redis.call('GET', limitKey) or '0')

-- A sender's cap may become stricter during the hour, but never looser.
-- This prevents a later batch with a larger limit from bypassing an earlier cap.
local effectiveLimit = requestedLimit
if storedLimit > 0 and storedLimit < effectiveLimit then
  effectiveLimit = storedLimit
end
if storedLimit == 0 or effectiveLimit < storedLimit then
  redis.call('SET', limitKey, effectiveLimit, 'PX', windowMs)
end

local count = tonumber(redis.call('GET', countKey) or '0')
if count >= effectiveLimit then
  return {0, count, effectiveLimit, redis.call('PTTL', countKey)}
end
count = redis.call('INCR', countKey)
if count == 1 then redis.call('PEXPIRE', countKey, windowMs) end
return {1, count, effectiveLimit, redis.call('PTTL', countKey)}
`;

export async function claimHourlySend(senderId: string, limit: number) {
  // A rolling one-hour window is easier to explain in the UI: a sender who uses
  // their quota at 05:26 can resume at approximately 06:26, rather than only at
  // the next clock-hour boundary.
  const windowMs = 60 * 60 * 1_000;
  const countKey = `email-rate:${senderId}:rolling`;
  const limitKey = `email-rate-limit:${senderId}:rolling`;
  const [allowed, count, effectiveLimit, remainingMs] = (await redis.eval(
    claimScript,
    2,
    countKey,
    limitKey,
    limit,
    windowMs,
  )) as [number, number, number, number];
  const retryAfterMs = Math.max(1_000, Number(remainingMs) || windowMs);
  return {
    allowed: allowed === 1,
    count,
    effectiveLimit,
    nextWindowAt: new Date(Date.now() + retryAfterMs),
    retryAfterMs,
  };
}

export async function shouldNotifyRateLimit(senderId: string, retryAfterMs: number) {
  const key = `rate-alert:${senderId}:rolling`;
  const result = await redis.set(key, '1', 'PX', Math.max(1_000, retryAfterMs), 'NX');
  return result === 'OK';
}
