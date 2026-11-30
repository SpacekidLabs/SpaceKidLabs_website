/**
 * What kind of post an archive entry is. Shared by the site, the dashboard and the Worker.
 *   lab      something to play with on the page
 *   tool     a calculator or utility
 *   writing  notes, ideas, references
 *   release  something came out
 *   project  a larger piece of work and what came of it
 */
export const POST_TYPES = ['lab', 'tool', 'writing', 'release', 'project'] as const;
export const DEFAULT_POST_TYPE = 'writing';
