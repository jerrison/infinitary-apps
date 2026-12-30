/**
 * What git started by the app says, through the shipped helper
 * (`resources/git-credential-infinitary`), when it would ask for a password
 * at a host the app signs in to: no window opens (`hostEnv`), so these words
 * name the way that passes. Printed in crew shells and git's own output, and
 * read back by `forgeAuthRequired`.
 */

// i18n-exempt: printed by git in a crewmate's shell and in git's own errors, in English
const ADDRESS_REFUSED = "Infinitary does not sign in at this address.";

/** The host is signed in to, and git's address for it is one the route does not take. */
export function addressRefusal(host: string): string {
  // i18n-exempt: printed by git in a crewmate's shell and in git's own errors, in English
  return `${ADDRESS_REFUSED} Use https://${host}/OWNER/REPO, in lower case and with no user name, and remove any insteadOf rule in the git settings that changes it.`;
}

/** The host has no sign-in in the app on this computer. */
export function signedOutRefusal(host: string): string {
  // i18n-exempt: printed by git in a crewmate's shell and in git's own errors, in English
  return `Infinitary has no sign-in for ${host} on this computer. Sign in to it in Infinitary, under Settings, Integrations.`;
}

/** Whether a failed git command was refused for its address, which no sign-in would mend. */
export function refusedForAddress(words: string): boolean {
  return words.includes(ADDRESS_REFUSED);
}
