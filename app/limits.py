"""A daily cap on calls that spend Sarvam credits, shared by all visitors.

Sarvam has no spending cap per key, so this is what protects the balance.
With REDIS_URL set the count survives restarts; without it, it is in memory.
"""

import hmac
import os
from collections import Counter
from datetime import datetime, timedelta, timezone

import redis

IST = timezone(timedelta(hours=5, minutes=30))
KEEP_SECONDS = 2 * 24 * 60 * 60
# What each counted action may do per day. A set costs about 65 paise, one in the
# player's own voice up to 4 rupees, and a live call up to 11 rupees.
DEFAULTS = {"sets": 200, "commands": 100, "interviews": 50, "reports": 50, "plans": 30, "notes": 100, "reviews": 50, "voices": 20, "readings": 60, "weeks": 60, "calls": 10}

# How many of those one visitor may use, so that nobody empties the day for the rest.
# After that, or when Sarvam fails, a set still runs with the calls recorded in static/calls.
EACH = {"sets": 40}

local = Counter()


def limit_for(kind):
    return int(os.environ.get(f"DAILY_{kind.upper()}", DEFAULTS[kind]))


def add(key, amount=1):
    """Change today's count and return it. Raises redis.RedisError if that cannot be done."""
    key = f"{key}:{datetime.now(IST):%Y-%m-%d}"
    url = os.environ.get("REDIS_URL")
    if url:
        with redis.Redis.from_url(url, socket_timeout=3, socket_connect_timeout=3) as store:
            with store.pipeline() as pipe:
                return pipe.incrby(key, amount).expire(key, KEEP_SECONDS).execute()[0]
    local[key] += amount
    return local[key]


def nickname(visitor):
    """Enough to tell visitors apart for a day. Their address itself is never stored."""
    secret = os.environ.get("SARVAM_API_KEY", "").encode()
    return hmac.new(secret, visitor.encode(), "sha256").hexdigest()[:16]


def take(kind, visitor=""):
    """Use one of today's turns. False when none are left, for everybody or for this visitor.

    Raises redis.RedisError if the count cannot be checked.
    """
    if visitor and kind in EACH and add(f"{kind}:{nickname(visitor)}") > EACH[kind]:
        return False
    return add(kind) <= limit_for(kind)


def give_back(kind):
    """Sarvam failed, so everybody else can have this turn. It still counts for the visitor,
    who could otherwise keep asking all day."""
    add(kind, -1)
