/** Fired in the browser after an intern hands in work, so a trial that work finishes closes at once (components/TrialBanner). */
export const WORK_SUBMITTED = "intern-work-submitted";

export function announceWorkSubmitted() {
  window.dispatchEvent(new Event(WORK_SUBMITTED));
}
