// The buttons on the Viewer's toolbar that act on the image.
export type ViewerTool = "zoom-in" | "zoom-out" | "fit" | "rotate";

// A top-level section under the overview bar, as wide as its images.
export interface BarSection {
    id: string;
    label: string;
    imageCount: number;
}

// An image the deep-zoom viewer shows: its IIIF Image API service and its
// size, which places it beside another page.
export interface ViewerPage {
    imageServiceUrl: string;
    width: number;
    height: number;
    // A small image of the whole page, shown until its tiles load.
    placeholderUrl: string;
}
