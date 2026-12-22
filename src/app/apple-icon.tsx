import { renderAppIcon } from "@/lib/app-icon";

// Image metadata
export const size = {
  width: 180,
  height: 180,
};
export const contentType = "image/png";

// Apple Touch Image generation
export default function AppleIcon() {
  return renderAppIcon({
    size: size.width,
    borderRadius: 40,
    borderWidth: 4,
    iconScale: 110 / 180,
    idPrefix: "apple-gradient",
  });
}
