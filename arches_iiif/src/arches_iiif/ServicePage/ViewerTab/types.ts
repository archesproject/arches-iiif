// The buttons on the Viewer's toolbar that act on the image.
export type ViewerTool = "zoom-in" | "zoom-out" | "fit" | "rotate";

// A top-level section under the overview bar, as wide as its images.
export interface BarSection {
    id: string;
    label: string;
    imageCount: number;
}
