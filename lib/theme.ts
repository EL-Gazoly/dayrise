/** The top of the sky: the browser's and the status bar's colour. */
export const SKY = { light: "#aec6fa", dark: "#070a22" };

/* iOS shows a launch picture only when one matches the screen exactly: width, height (in points) and pixel ratio. */
const IPHONES = [[375, 667, 2], [375, 812, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 2], [414, 896, 3], [420, 912, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3]];
export const SPLASH = IPHONES.flatMap(([w, h, r]) => (["light", "dark"] as const).map((mode) => ({
  url: `/splash/${w}x${h}@${r}-${mode}.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait) and (prefers-color-scheme: ${mode})`,
})));
