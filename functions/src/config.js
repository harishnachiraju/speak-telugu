// Deployment settings in one place.
// REGION must match the region used by the web/mobile client (VITE_FUNCTIONS_REGION).
export const REGION = process.env.FUNCTIONS_REGION || "australia-southeast1";
export const MAX_LEARNERS_PER_FAMILY = 5;
