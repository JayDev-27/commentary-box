// Sound that phones do not swallow.
// An iPhone treats web audio like a ringtone and mutes it with the silent switch, unless the page says it
// plays media, like a video does. While the microphone is open it has to say it does both.
export function listening(on) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = on ? 'play-and-record' : 'playback';
  } catch { /* this browser decides by itself */ }
}

// Phones hold sound back until a tap, and stop it for a call or a locked screen. Wake it whenever we can.
// blocked(true) says that only a tap will help; blocked(false) that sound is back.
export function keepAwake(speaker, blocked) {
  listening(false);
  const wake = () => { if (speaker.state !== 'running') speaker.resume().catch(() => {}); };
  for (const event of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(event, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  const check = () => { wake(); setTimeout(() => blocked(speaker.state !== 'running'), 700); };
  speaker.addEventListener('statechange', () => { if (speaker.state === 'running') blocked(false); else check(); });
  return check; // call it when sound is about to matter
}
