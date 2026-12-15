"use client";

// Office notifications in the browser: a short chime, a sound on/off switch,
// and which notices this browser has already shown (so each one pops up
// once, whether the desk or the office-wide notifier shows it).

const SOUND_KEY = "sabirole.notify.sound";
const SEEN_KEY = "sabirole.notify.seen.v1";
const SEEN_LIMIT = 300;
export const OFFICE_ACTIVITY_EVENT = "sabirole:office-activity";

export function soundOn() {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

let audio: AudioContext | null = null;

/** Two soft rising notes, like a work chat app. Silent if sound is off or the browser won't play yet. */
export function playChime() {
  if (!soundOn() || typeof window === "undefined") return;
  try {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    audio ??= new Context();
    if (audio.state === "suspended") void audio.resume().catch(() => undefined);
    const start = audio.currentTime + 0.02;
    [
      [880, 0],
      [1318.5, 0.14],
    ].forEach(([frequency, offset]) => {
      const oscillator = audio!.createOscillator();
      const gain = audio!.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.09, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.32);
      oscillator.connect(gain).connect(audio!.destination);
      oscillator.start(start + offset);
      oscillator.stop(start + offset + 0.34);
    });
    navigator.vibrate?.(60);
  } catch {
    // No audio: the pop-up still shows.
  }
}

function readSeen(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function wasShown(id: string) {
  return readSeen().includes(id);
}

export function markShown(...ids: string[]) {
  try {
    const seen = readSeen().filter((id) => !ids.includes(id));
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, ...ids].slice(-SEEN_LIMIT)));
  } catch {
    // Without storage a notice may show again on the next page; harmless.
  }
}

/** Tell the office-wide notifier (and Sabi) that something just happened in the office. */
export function officeActivity() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OFFICE_ACTIVITY_EVENT));
}
