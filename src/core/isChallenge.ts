export function isChallenge(html: string) {
  return /just a moment|attention required|cf-browser-verification|cf-turnstile|challenge-platform|anubis_challenge|\.within\.website|Защищено Anubis/i.test(html);
}
