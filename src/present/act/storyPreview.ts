import type { Profile } from './profile';

// Story Director rehearses real gameplay, including writes to seen, bonds and
// checkpoints. Keep the entire rehearsal in memory until normal play resumes.
export let previewProfile: Profile | null = null;

export function beginStoryPreview(source: Profile) {
  previewProfile = JSON.parse(JSON.stringify(source)) as Profile;
  // The directory can deliberately replay an entrance that the campaign saw.
  for (const key of Object.keys(previewProfile.seen)) {
    if (/^boss_(room|intro|shift|descent|finale)_/.test(key) || key === 'temple_shift') {
      delete previewProfile.seen[key];
    }
  }
}

export function endStoryPreview() { previewProfile = null; }
