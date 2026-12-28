"""Render's free server falls asleep after 15 quiet minutes and takes about a minute to wake.

So ours opens its own page every 10 minutes. Delete this after the hackathon. Anywhere but on
Render there is no RENDER_EXTERNAL_URL, and this does nothing.
"""

import asyncio
import logging
import os
from contextlib import asynccontextmanager

import httpx

EVERY_SECONDS = 10 * 60
log = logging.getLogger("commentary_box")


async def visit(address):
    async with httpx.AsyncClient(timeout=30) as web:
        while True:
            await asyncio.sleep(EVERY_SECONDS)
            try:
                await web.get(f"{address}/api/config")
            except httpx.HTTPError as error:
                log.warning("Could not visit our own page: %r", error)


@asynccontextmanager
async def stay_awake(app):
    address = os.environ.get("RENDER_EXTERNAL_URL")
    visits = asyncio.create_task(visit(address)) if address else None
    yield
    if visits:
        visits.cancel()
