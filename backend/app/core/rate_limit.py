"""Fixed-window counters in Redis, falling back to process memory if Redis is down."""

import time

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.core.exceptions import TooManyRequestsError

_REDIS_RETRY_SECONDS = 30
_MEMORY_MAX_KEYS = 10_000


class RateLimiter:
    def __init__(self) -> None:
        self._redis: Redis | None = None
        self._redis_down_until = 0.0
        self._memory: dict[str, tuple[int, float]] = {}

    def _client(self) -> Redis | None:
        if time.monotonic() < self._redis_down_until:
            return None
        if self._redis is None:
            self._redis = Redis.from_url(
                get_settings().redis_url, socket_connect_timeout=0.5, socket_timeout=0.5
            )
        return self._redis

    def _mark_down(self) -> None:
        self._redis_down_until = time.monotonic() + _REDIS_RETRY_SECONDS

    def _memory_count(self, key: str) -> int:
        count, expires = self._memory.get(key, (0, 0.0))
        return count if expires > time.monotonic() else 0

    async def count(self, key: str) -> int:
        if client := self._client():
            try:
                return int(await client.get(f"rl:{key}") or 0)
            except (RedisError, OSError):
                self._mark_down()
        return self._memory_count(key)

    async def hit(self, key: str, window_seconds: int) -> int:
        if client := self._client():
            try:
                async with client.pipeline(transaction=True) as pipe:
                    pipe.incr(f"rl:{key}")
                    pipe.expire(f"rl:{key}", window_seconds, nx=True)
                    count, _ = await pipe.execute()
                return int(count)
            except (RedisError, OSError):
                self._mark_down()

        now = time.monotonic()
        if len(self._memory) >= _MEMORY_MAX_KEYS:
            self._memory = {k: v for k, v in self._memory.items() if v[1] > now}
        count, expires = self._memory.get(key, (0, 0.0))
        if expires <= now:
            count, expires = 0, now + window_seconds
        self._memory[key] = (count + 1, expires)
        return count + 1

    async def clear(self, key: str) -> None:
        self._memory.pop(key, None)
        if client := self._client():
            try:
                await client.delete(f"rl:{key}")
            except (RedisError, OSError):
                self._mark_down()

    async def enforce(self, key: str, limit: int, window_seconds: int) -> None:
        if await self.hit(key, window_seconds) > limit:
            raise TooManyRequestsError()


rate_limiter = RateLimiter()
