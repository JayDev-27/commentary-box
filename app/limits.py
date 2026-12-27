"""A daily cap on calls that spend Sarvam credits, shared by all visitors.

Sarvam has no spending cap per key, so this is what protects the balance.
With REDIS_URL set the count survives restarts; without it, it is in memory.
"""

import os
from collections import Counter
from datetime import datetime, timedelta, timezone

import redis

IST = timezone(timedelta(hours=5, minutes=30))
KEEP_SECONDS = 2 * 24 * 60 * 60
# What each counted action may do per day. A set costs about 65 paise, one in the
# player's own voice up to 4 rupees, and a live call up to 11 rupees.
DEFAULTS = {"sets": 50, "commands": 100, "interviews": 50, "reports": 50, "plans": 30, "notes": 100, "reviews": 50, "voices": 20, "readings": 60, "weeks": 60, "calls": 10}

local = Counter()


def limit_for(kind):
    return int(os.environ.get(f"DAILY_{kind.upper()}", DEFAULTS[kind]))


def take(kind):
    """Use one of today's turns. False when none are left.

    Raises redis.RedisError if the count cannot be checked.
    """
    key = f"{kind}:{datetime.now(IST):%Y-%m-%d}"
    url = os.environ.get("REDIS_URL")
    if url:
        with redis.Redis.from_url(url, socket_timeout=3, socket_connect_timeout=3) as store:
            with store.pipeline() as pipe:
                used = pipe.incr(key).expire(key, KEEP_SECONDS).execute()[0]
    else:
        local[key] += 1
        used = local[key]
    return used <= limit_for(kind)
