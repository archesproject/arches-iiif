// How complete a bar of metadata coverage looks: green when every image has
// it, the primary colour above this share, amber below.
const MOSTLY_FILLED = 0.8;

export type CoverageLevel = "complete" | "mostly" | "low";

// The level for the share (0 to 1) of images that have what is counted.
export function coverageLevel(share: number): CoverageLevel {
    if (share === 1) {
        return "complete";
    }
    return share > MOSTLY_FILLED ? "mostly" : "low";
}
