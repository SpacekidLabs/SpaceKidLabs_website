/**
 * Repositories kept off /dev without archiving them: they are left out of the issue lists, Today's pick, stale
 * issues, momentum, milestones and the project pickers, the same way archived repositories are. Moona is a
 * separate project (its own site, deployed from its repo), so it is hidden here instead of archived on GitHub.
 */
export const HIDDEN_REPOS = ['Moona'];

export const isHiddenRepo = (name: string) => HIDDEN_REPOS.some(r => r.toLowerCase() === name.toLowerCase());

/** Added to an owner-wide GitHub issue search: " -repo:owner/Moona". */
export const notHidden = (owner: string) => HIDDEN_REPOS.map(r => ` -repo:${owner}/${r}`).join('');
