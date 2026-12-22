import { renderAppIcon } from "@/lib/app-icon";

// Image metadata
export const size = {
  width: 32,
  height: 32,
};
export const contentType = "image/png";

// Image generation
export default function Icon() {
  return renderAppIcon({
    size: size.width,
    borderRadius: 8,
    borderWidth: 1,
    iconScale: 20 / 32,
    idPrefix: "icon-gradient",
  });
}
